// Stock Codex CLI driver for Workload T (and Workload W).
// Runs real @openai/codex native binary via 'codex app-server --stdio' JSON-RPC against a local mock
// OpenAI Responses SSE HTTP server with isolated HOME and CODEX_HOME under --work.
import http from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CALLS_PER_ROUND,
  CALLS_PER_TURN,
  ROUNDS_PER_TURN,
  answerTextT,
  evaluateCrashParity,
  promptTextT,
  rawToolBytesT,
  semanticPayloadBytesT,
  toolSpecT,
  verifyRetentionT,
} from "../workload-t/workload_t.mjs";
import { COMPACT_SUMMARY, CONTEXT_LENGTH_EXCEEDED, CONTEXT_WINDOW_TOKENS } from "./w.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WT_EMIT_BIN = resolve(__dirname, "wt_emit");
const PKG_VERSION = JSON.parse(
  readFileSync(resolve(__dirname, "node_modules/@openai/codex/package.json"), "utf8"),
).version;

function resolveCodexBin() {
  const archMap = {
    x64: ["@openai/codex-linux-x64", "x86_64-unknown-linux-musl"],
    arm64: ["@openai/codex-linux-arm64", "aarch64-unknown-linux-musl"],
  };
  const entry = archMap[process.arch];
  if (entry) {
    const p = resolve(__dirname, "node_modules", entry[0], "vendor", entry[1], "bin/codex");
    if (existsSync(p)) return p;
  }
  return resolve(__dirname, "node_modules/.bin/codex");
}
const CODEX_BIN = resolveCodexBin();

function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) continue;
    const next = argv[i + 1];
    out[argv[i].slice(2)] = next === undefined || next.startsWith("--") ? "1" : argv[++i];
  }
  return out;
}

const r3 = (x) => Math.round(x * 1000) / 1000;
function timing(times) {
  if (!times.length) return {};
  const sorted = [...times].sort((a, b) => a - b);
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];
  return {
    turn_ms_mean: times.reduce((a, b) => a + b, 0) / times.length,
    turn_ms_p50: pct(0.5),
    turn_ms_p99: pct(0.99),
  };
}
function emit(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null || (typeof v === "number" && !Number.isFinite(v))) continue;
    out[k] = typeof v === "number" && !Number.isInteger(v) ? r3(v) : v;
  }
  process.stdout.write(JSON.stringify(out) + "\n");
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const W_WORDS = ["ledger","settlement","payout","invoice","batch","transfer","account","routing","currency","balance","receipt","merchant","network","fee","window","report"];
function fillerW(seed, bytes) {
  let text = seed;
  let at = Buffer.byteLength(seed) % 16;
  while (text.length < bytes) {
    text += " " + W_WORDS[at];
    at = (at * 31 + 7) % 16;
  }
  return text.slice(0, bytes);
}
const promptW = (turn) => fillerW("Turn " + turn + ": please read the settlement notes for batch " + turn + " and summarize", 200);
const TOOL_OUTPUT_W = fillerW("Settlement notes v1.", 1200);
const ANSWER_W = fillerW("Summary: the batch settled on time.", 300);

function readProcIo(pid) {
  try {
    const out = {};
    for (const line of readFileSync("/proc/" + pid + "/io", "utf8").split("\n")) {
      const [k, v] = line.split(": ");
      if (k) out[k] = Number(v);
    }
    return out;
  } catch {
    return null;
  }
}

function readVmHwmKb(pid) {
  try {
    const m = readFileSync("/proc/" + pid + "/status", "utf8").match(/VmHWM:\s+(\d+) kB/);
    return m ? Number(m[1]) : 0;
  } catch {
    return 0;
  }
}

function startChildMonitor(child) {
  let peakHwmKb = 0;
  let lastIo = { rchar: 0, wchar: 0, read_bytes: 0, write_bytes: 0, cancelled_write_bytes: 0 };
  const sample = () => {
    if (!child || !child.pid) return;
    const hwm = readVmHwmKb(child.pid);
    if (hwm > peakHwmKb) peakHwmKb = hwm;
    const io = readProcIo(child.pid);
    if (io) lastIo = io;
  };
  sample();
  const timer = setInterval(sample, 20);
  timer.unref?.();
  return {
    sample,
    stop: () => {
      sample();
      clearInterval(timer);
      return { peakHwmMb: peakHwmKb / 1024, io: { ...lastIo } };
    },
    current: () => {
      sample();
      return { peakHwmMb: peakHwmKb / 1024, io: { ...lastIo } };
    },
  };
}

function scanCodexDisk(codexHome) {
  let totalBytes = 0;
  let rolloutJsonlBytes = 0;
  let sqliteBytes = 0;
  if (!existsSync(codexHome)) return { totalBytes, rolloutJsonlBytes, sqliteBytes };
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        walk(p);
      } else if (e.isFile()) {
        const sz = statSync(p).size;
        totalBytes += sz;
        if (e.name.endsWith(".jsonl")) rolloutJsonlBytes += sz;
        if (e.name.includes(".sqlite")) sqliteBytes += sz;
      }
    }
  };
  walk(codexHome);
  return { totalBytes, rolloutJsonlBytes, sqliteBytes };
}

function writeCodexConfig(codexHome, port) {
  mkdirSync(codexHome, { recursive: true });
  writeFileSync(
    join(codexHome, "config.toml"),
    [
      'model = "gpt-5.4"',
      'model_provider = "mock"',
      'model_context_window = ' + CONTEXT_WINDOW_TOKENS,
      'approval_policy = "never"',
      'sandbox_mode = "danger-full-access"',
      "",
      "[analytics]",
      "enabled = false",
      "",
      "[model_providers.mock]",
      'name = "mock"',
      'base_url = "http://127.0.0.1:' + port + '/v1"',
      'env_key = "OPENAI_API_KEY"',
      'wire_api = "responses"',
      "",
    ].join("\n"),
  );
}

function extractTurnAndRound(input, callsPerRound) {
  let turn = -1;
  let lastUserIdx = -1;
  for (let i = input.length - 1; i >= 0; i--) {
    const it = input[i];
    if (it && it.type === "message" && it.role === "user") {
      const text = typeof it.content === "string"
        ? it.content
        : Array.isArray(it.content)
          ? it.content.map((c) => (c && typeof c.text === "string" ? c.text : "")).join("\n")
          : "";
      const m = /Turn (\d+):/.exec(text);
      if (m) {
        turn = Number(m[1]);
        lastUserIdx = i;
        break;
      }
    }
  }
  const callOutputs = input.slice(lastUserIdx + 1).filter((it) => it && it.type === "function_call_output").length;
  const roundsCompleted = Math.floor(callOutputs / callsPerRound);
  return { turn, roundsCompleted, callOutputs };
}

function createMockServer({ workload, wFile, onMainRequest }) {
  let modelRequests = 0;
  let activeTurn = -1;
  let completedRounds = 0;
  const callsPerRound = workload === "T" ? CALLS_PER_ROUND : 1;

  const writeTextSse = (send, respId, model, text, inputTokens) => {
    const item = {
      id: "msg_" + modelRequests,
      type: "message",
      status: "completed",
      role: "assistant",
      content: [{ type: "output_text", text }],
    };
    send("response.output_item.added", {
      type: "response.output_item.added",
      output_index: 0,
      item: { id: item.id, type: "message", status: "in_progress", role: "assistant", content: [] },
    });
    send("response.content_part.added", {
      type: "response.content_part.added",
      item_id: item.id,
      output_index: 0,
      content_index: 0,
      part: { type: "output_text", text: "" },
    });
    send("response.output_text.delta", {
      type: "response.output_text.delta",
      item_id: item.id,
      output_index: 0,
      content_index: 0,
      delta: text,
    });
    send("response.output_text.done", {
      type: "response.output_text.done",
      item_id: item.id,
      output_index: 0,
      content_index: 0,
      text,
    });
    send("response.output_item.done", {
      type: "response.output_item.done",
      output_index: 0,
      item,
    });
    send("response.completed", {
      type: "response.completed",
      response: {
        id: respId,
        object: "response",
        status: "completed",
        model,
        output: [item],
        usage: { input_tokens: inputTokens, output_tokens: 32, total_tokens: inputTokens + 32 },
      },
    });
  };

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const buf = Buffer.concat(chunks);
      const bodyStr = buf.toString("utf8");
      if (!req.url || !req.url.includes("/responses")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
        return;
      }
      const inputTokens = Math.ceil(buf.length / 4);
      if (inputTokens > CONTEXT_WINDOW_TOKENS) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(CONTEXT_LENGTH_EXCEEDED);
        return;
      }
      let body = {};
      try { body = JSON.parse(bodyStr); } catch {}
      modelRequests++;

      const isRemoteCompact = req.url.includes("/responses/compact");
      const isCompact = isRemoteCompact || !Array.isArray(body.tools) || body.tools.length === 0;
      const parsed = extractTurnAndRound(body.input || [], callsPerRound);
      const turn = parsed.turn >= 0 ? parsed.turn : activeTurn;
      let roundsCompleted = parsed.roundsCompleted;
      if (!isCompact) {
        if (turn !== activeTurn) {
          activeTurn = turn;
          completedRounds = parsed.roundsCompleted;
        } else {
          completedRounds = Math.max(completedRounds, parsed.roundsCompleted);
        }
        roundsCompleted = completedRounds;
      }
      if (onMainRequest) {
        const action = onMainRequest({ reqNum: modelRequests, turn, roundsCompleted, callOutputs: parsed.callOutputs, isCompact, bodyStr, body, req, res });
        if (action === "abort") {
          try { res.destroy(); } catch {}
          return;
        }
      }

      const model = body.model || "gpt-5.4";
      if (isRemoteCompact) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          id: "cmp_mock_" + modelRequests,
          object: "response.compaction",
          output: [{ type: "compaction", encrypted_content: COMPACT_SUMMARY }],
          usage: { input_tokens: inputTokens, output_tokens: 32, total_tokens: inputTokens + 32 },
        }));
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      const send = (ev, obj) => res.write("event: " + ev + "\ndata: " + JSON.stringify(obj) + "\n\n");
      const respId = "resp_mock_" + modelRequests;
      send("response.created", {
        type: "response.created",
        response: { id: respId, object: "response", status: "in_progress", model, output: [] },
      });

      if (isCompact) {
        writeTextSse(send, respId, model, COMPACT_SUMMARY, inputTokens);
        res.end();
        return;
      }

      const targetRounds = workload === "T" ? ROUNDS_PER_TURN : 1;
      if (roundsCompleted < targetRounds) {
        const r = roundsCompleted;
        completedRounds = r + 1;
        const items = [];
        for (let c = 0; c < callsPerRound; c++) {
          const callId = workload === "T"
            ? ("call_t" + turn + "_r" + r + "_c" + c)
            : ("call_w_t" + turn);
          const cmd = workload === "T"
            ? (WT_EMIT_BIN + " " + turn + " " + r + " " + c + " " + callId)
            : ("cat " + wFile);
          const argsJson = JSON.stringify({ cmd });
          const item = {
            id: "fc_" + modelRequests + "_" + c,
            type: "function_call",
            status: "completed",
            call_id: callId,
            name: "exec_command",
            arguments: argsJson,
          };
          items.push(item);
          send("response.output_item.added", {
            type: "response.output_item.added",
            output_index: c,
            item: { ...item, status: "in_progress", arguments: "" },
          });
          send("response.function_call_arguments.delta", {
            type: "response.function_call_arguments.delta",
            item_id: item.id,
            output_index: c,
            delta: argsJson,
          });
          send("response.function_call_arguments.done", {
            type: "response.function_call_arguments.done",
            item_id: item.id,
            output_index: c,
            arguments: argsJson,
          });
          send("response.output_item.done", {
            type: "response.output_item.done",
            output_index: c,
            item,
          });
        }
        send("response.completed", {
          type: "response.completed",
          response: {
            id: respId,
            object: "response",
            status: "completed",
            model,
            output: items,
            usage: { input_tokens: inputTokens, output_tokens: 64, total_tokens: inputTokens + 64 },
          },
        });
      } else {
        const answer = workload === "T" ? answerTextT(Math.max(0, turn)) : ANSWER_W;
        writeTextSse(send, respId, model, answer, inputTokens);
      }
      res.end();
    });
  });

  return {
    server,
    getModelRequests: () => modelRequests,
    listen: () => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port))),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}


function parseToolTimingLog(logPath, turnsCount) {
  if (!existsSync(logPath)) return null;
  const lines = readFileSync(logPath, "utf8").trim().split("\n").filter(Boolean);
  const byRound = new Map();
  for (const ln of lines) {
    const parts = ln.trim().split(/\s+/);
    if (parts.length < 5) continue;
    const key = parts[0] + ":" + parts[1];
    let s, e;
    try { s = BigInt(parts[3]); e = BigInt(parts[4]); } catch { continue; }
    if (e < s) e = s;
    let arr = byRound.get(key);
    if (!arr) { arr = []; byRound.set(key, arr); }
    arr.push([s, e]);
  }
  let totalNs = 0n;
  let maxPar = 0;
  for (const spans of byRound.values()) {
    if (!spans.length) continue;
    spans.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)));
    let [curS, curE] = spans[0];
    const events = [];
    for (let i = 0; i < spans.length; i++) {
      const [s, e] = spans[i];
      events.push([s, 1], [e, -1]);
      if (i === 0) continue;
      if (s <= curE) {
        if (e > curE) curE = e;
      } else {
        totalNs += curE - curS;
        curS = s;
        curE = e;
      }
    }
    totalNs += curE - curS;
    events.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (a[1] - b[1])));
    let cur = 0;
    for (const [, d] of events) {
      cur += d;
      if (cur > maxPar) maxPar = cur;
    }
  }
  return {
    tool_exec_ms_per_turn: turnsCount > 0 ? (Number(totalNs) / 1e6) / turnsCount : 0,
    tool_parallelism_max: maxPar,
    tool_timing_records: lines.length,
  };
}

async function benchWtSpawnControl(wtBin) {
  const runOne = (t, r, c) => new Promise((resolve, reject) => {
    const p = spawn("bash", ["-c", wtBin + " " + t + " " + r + " " + c + " bench_" + r + "_" + c], { stdio: ["ignore", "pipe", "ignore"] });
    p.stdout.resume();
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error("wt_emit exit=" + code))));
  });
  const tPar0 = performance.now();
  for (let r = 0; r < ROUNDS_PER_TURN; r++) {
    await Promise.all(Array.from({ length: CALLS_PER_ROUND }, (_, c) => runOne(0, r, c)));
  }
  const wt_spawn_parallel_ms = performance.now() - tPar0;
  const tSeq0 = performance.now();
  for (let r = 0; r < ROUNDS_PER_TURN; r++) {
    for (let c = 0; c < CALLS_PER_ROUND; c++) await runOne(0, r, c);
  }
  const wt_spawn_sequential_ms = performance.now() - tSeq0;
  return { wt_spawn_parallel_ms, wt_spawn_sequential_ms };
}

function spawnCodexAppServer({ homeDir, codexHome, cwdDir, execLogPath, timingLogPath }) {
  const env = {
    PATH: process.env.PATH,
    HOME: homeDir,
    CODEX_HOME: codexHome,
    OPENAI_API_KEY: "sk-mock",
  };
  if (execLogPath) env.WT_EXEC_LOG = execLogPath;
  if (timingLogPath) env.WT_TIMING_LOG = timingLogPath;

  const child = spawn(CODEX_BIN, ["app-server", "--stdio"], {
    cwd: cwdDir,
    env,
    stdio: ["pipe", "pipe", "pipe"],
  });

  const monitor = startChildMonitor(child);
  let nextId = 1;
  const pending = new Map();
  let turnWaiter = null;
  let stderrTail = "";
  let buf = "";

  const closePromise = new Promise((resolve) => {
    child.on("close", (code, signal) => {
      const stats = monitor.stop();
      for (const { reject } of pending.values()) {
        reject(new Error("codex exited: code=" + code + " signal=" + signal));
      }
      pending.clear();
      if (turnWaiter) {
        const w = turnWaiter;
        turnWaiter = null;
        w({ closed: true, code, signal });
      }
      resolve({ code, signal, stats, stderrTail });
    });
  });

  child.stdout.on("data", (d) => {
    buf += d.toString("utf8");
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx);
      buf = buf.slice(idx + 1);
      if (!line.trim()) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === "turn/completed") {
        if (turnWaiter) {
          const w = turnWaiter;
          turnWaiter = null;
          w(msg);
        }
      }
    }
  });

  child.stderr.on("data", (d) => {
    stderrTail = (stderrTail + d.toString("utf8")).slice(-2000);
  });

  const call = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
  const notify = (method, params) => {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  };

  return {
    child,
    monitor,
    closePromise,
    init: async () => {
      await call("initialize", { clientInfo: { name: "ndb-codex-driver", version: "1.0.0" }, capabilities: {} });
      notify("initialized", {});
    },
    startThread: async () => {
      const res = await call("thread/start", { cwd: cwdDir, approvalPolicy: "never", sandbox: "danger-full-access" });
      return res.thread?.id || res.threadId;
    },
    resumeThread: async (threadId) => {
      return await call("thread/resume", { threadId, cwd: cwdDir, approvalPolicy: "never", sandbox: "danger-full-access" });
    },
    runTurn: async (threadId, promptText) => {
      const done = new Promise((resolve) => { turnWaiter = resolve; });
      await call("turn/start", { threadId, input: [{ type: "text", text: promptText }] });
      return await done;
    },
    gracefulClose: async () => {
      await sleep(25);
      const preExitStats = monitor.current();
      try { child.stdin.end(); } catch {}
      const closed = await closePromise;
      return {
        ...closed,
        peakHwmMb: Math.max(preExitStats.peakHwmMb, closed.stats.peakHwmMb),
        io: {
          rchar: Math.max(preExitStats.io.rchar || 0, closed.stats.io.rchar || 0),
          wchar: Math.max(preExitStats.io.wchar || 0, closed.stats.io.wchar || 0),
          read_bytes: Math.max(preExitStats.io.read_bytes || 0, closed.stats.io.read_bytes || 0),
          write_bytes: Math.max(preExitStats.io.write_bytes || 0, closed.stats.io.write_bytes || 0),
          cancelled_write_bytes: Math.max(preExitStats.io.cancelled_write_bytes || 0, closed.stats.io.cancelled_write_bytes || 0),
        },
      };
    },
  };
}

function normalizeWorkload(raw) {
  const w = String(raw ?? "T").trim().toLowerCase();
  if (w === "w" || w === "default" || w === "uncompacted") return "W";
  if (w === "t" || w === "workload-t" || w === "heavy") return "T";
  throw new Error("unknown --workload " + raw + " (expected W or T)");
}

const args = parseArgs();
const arm = args.arm ?? "codex-jsonl";
const mode = args.mode ?? "run";
const turns = Number(args.turns ?? 10);
const work = resolve(args.work ?? "/var/tmp/ndb/codex");
const workload = normalizeWorkload(args.workload ?? process.env.BENCH_WORKLOAD ?? "T");

if (arm !== "codex-jsonl" && arm !== "codex-sqlite-jsonl") throw new Error("unknown arm " + arm);

const homeDir = join(work, "home");
const codexHome = join(work, "codex-home");
const cwdDir = join(work, "cwd");
const metaFile = join(work, "session.json");
const wFile = join(work, "settlement-notes.txt");

const baseId = (extra) => ({
  harness: "codex",
  version: PKG_VERSION,
  arm,
  backend: "jsonl",
  layout: "codex-jsonl",
  guarantee: "process",
  mode,
  workload,
  turns,
  ...extra,
});

if (mode === "run") {
  rmSync(homeDir, { recursive: true, force: true });
  rmSync(codexHome, { recursive: true, force: true });
  rmSync(cwdDir, { recursive: true, force: true });
  mkdirSync(homeDir, { recursive: true });
  mkdirSync(codexHome, { recursive: true });
  mkdirSync(cwdDir, { recursive: true });
  if (workload === "W") writeFileSync(wFile, TOOL_OUTPUT_W);

  const mock = createMockServer({ workload, wFile });
  const port = await mock.listen();
  writeCodexConfig(codexHome, port);

  const timingLogPath = workload === "T" ? join(work, "wt-timing.log") : null;
  if (timingLogPath) rmSync(timingLogPath, { force: true });
  const tStart = performance.now();
  const proc = spawnCodexAppServer({ homeDir, codexHome, cwdDir, timingLogPath });
  await proc.init();
  const threadId = await proc.startThread();
  const readyMs = performance.now() - tStart;

  const times = [];
  const l0 = performance.now();
  for (let t = 0; t < turns; t++) {
    const a = performance.now();
    const prompt = workload === "T" ? promptTextT(t) : promptW(t);
    const res = await proc.runTurn(threadId, prompt);
    if (res.closed || res.params?.turn?.status === "failed") {
      await mock.close();
      throw new Error("codex turn " + t + " failed: " + JSON.stringify(res));
    }
    times.push(performance.now() - a);
  }
  const loop_s = (performance.now() - l0) / 1000;
  const closed = await proc.gracefulClose();
  await mock.close();

  writeFileSync(metaFile, JSON.stringify({ thread_id: threadId, workload, turns }, null, 2) + "\n");

  const toolTiming = timingLogPath ? parseToolTimingLog(timingLogPath, turns) : null;
  if (timingLogPath) rmSync(timingLogPath, { force: true });
  const spawnBench = workload === "T" ? await benchWtSpawnControl(WT_EMIT_BIN) : null;
  const disk = scanCodexDisk(codexHome);
  const semanticBytes = workload === "T" ? semanticPayloadBytesT(turns) : 1700 * turns;
  const rawToolBytes = workload === "T" ? rawToolBytesT(turns) : 1200 * turns;
  const tStats = timing(times);

  emit(baseId({
    ...tStats,
    ...(workload === "T" && toolTiming ? {
      tool_exec_mode: "shell_spawn",
      tool_exec_ms_per_turn: toolTiming.tool_exec_ms_per_turn,
      harness_ms_per_turn: Math.max(0, tStats.turn_ms_mean - toolTiming.tool_exec_ms_per_turn),
      tool_parallelism_max: toolTiming.tool_parallelism_max,
      ...(spawnBench || {}),
    } : {}),
    loop_s,
    write_bytes: closed.io.write_bytes,
    cancelled_write_bytes: closed.io.cancelled_write_bytes,
    wchar: closed.io.wchar,
    read_bytes: closed.io.read_bytes,
    rchar: closed.io.rchar,
    disk_bytes_after_close: disk.totalBytes,
    rollout_jsonl_bytes: disk.rolloutJsonlBytes,
    sqlite_bytes: disk.sqliteBytes,
    semantic_payload_bytes: semanticBytes,
    raw_tool_bytes: rawToolBytes,
    peak_rss_mb: closed.peakHwmMb,
    main_to_ready_ms: readyMs,
    model_requests: mock.getModelRequests(),
    session_id: threadId,
  }));
} else if (mode === "resume") {
  if (!existsSync(metaFile)) throw new Error("no session.json found under " + work);
  const meta = JSON.parse(readFileSync(metaFile, "utf8"));
  const threadId = meta.thread_id;
  const expectedTurns = meta.turns ?? turns;
  if (workload === "W" && !existsSync(wFile)) writeFileSync(wFile, TOOL_OUTPUT_W);

  let firstReqAt = null;
  let firstReqBody = null;
  let firstReqIo = null;
  let proc = null;

  const mock = createMockServer({
    workload,
    wFile,
    onMainRequest: ({ reqNum, bodyStr }) => {
      if (reqNum === 1) {
        firstReqAt = performance.now();
        firstReqBody = bodyStr;
        if (proc) firstReqIo = proc.monitor.current().io;
      }
    },
  });
  const port = await mock.listen();
  writeCodexConfig(codexHome, port);

  const t0 = performance.now();
  proc = spawnCodexAppServer({ homeDir, codexHome, cwdDir });
  await proc.init();
  await proc.resumeThread(threadId);
  const prompt = workload === "T" ? promptTextT(expectedTurns) : promptW(expectedTurns);
  const res = await proc.runTurn(threadId, prompt);
  if (res.closed || res.params?.turn?.status === "failed") {
    await mock.close();
    throw new Error("codex resume failed: " + JSON.stringify(res));
  }
  const closed = await proc.gracefulClose();
  await mock.close();

  const resume_ms = firstReqAt !== null ? firstReqAt - t0 : undefined;
  const disk = scanCodexDisk(codexHome);
  const retention = workload === "T" && firstReqBody ? verifyRetentionT(firstReqBody, expectedTurns) : {};

  emit(baseId({
    turns: expectedTurns,
    resume_ms,
    resume_read_bytes: firstReqIo ? firstReqIo.read_bytes : closed.io.read_bytes,
    resume_rchar: firstReqIo ? firstReqIo.rchar : closed.io.rchar,
    resumed_request_bytes: firstReqBody ? Buffer.byteLength(firstReqBody) : 0,
    ...retention,
    disk_bytes_after_close: disk.totalBytes,
    rollout_jsonl_bytes: disk.rolloutJsonlBytes,
    sqlite_bytes: disk.sqliteBytes,
    peak_rss_mb: closed.peakHwmMb,
    model_requests: mock.getModelRequests(),
    session_id: threadId,
  }));
} else if (mode === "crash") {
  rmSync(homeDir, { recursive: true, force: true });
  rmSync(codexHome, { recursive: true, force: true });
  rmSync(cwdDir, { recursive: true, force: true });
  mkdirSync(homeDir, { recursive: true });
  mkdirSync(codexHome, { recursive: true });
  mkdirSync(cwdDir, { recursive: true });
  const execLogPath = join(work, "wt-exec.jsonl");
  rmSync(execLogPath, { force: true });

  let activeProc = null;
  let killed = false;
  let resumeReqAt = null;
  let resumeReqBody = null;
  let resumeT0 = null;

  const mock = createMockServer({
    workload: "T",
    wFile,
    onMainRequest: ({ turn, roundsCompleted, isCompact, bodyStr }) => {
      // Kill after Round 1 of 3 completes (post-edit External call)
      if (!isCompact && !killed && turn === 2 && roundsCompleted === 2) {
        killed = true;
        activeProc.child.kill("SIGKILL");
        return "abort";
      }
      if (killed && resumeReqBody === null) {
        resumeReqAt = performance.now();
        resumeReqBody = bodyStr;
      }
      return "ok";
    },
  });
  const port = await mock.listen();
  writeCodexConfig(codexHome, port);

  // Phase 1: run turns 0 and 1 cleanly, then start turn 2 and SIGKILL on Round 1 (post-edit) tool outputs
  const p1 = spawnCodexAppServer({ homeDir, codexHome, cwdDir, execLogPath });
  activeProc = p1;
  await p1.init();
  const threadId = await p1.startThread();
  const r0 = await p1.runTurn(threadId, promptTextT(0));
  if (r0.closed || r0.params?.turn?.status === "failed") throw new Error("crash phase1 turn 0 failed: " + JSON.stringify(r0));
  const r1 = await p1.runTurn(threadId, promptTextT(1));
  if (r1.closed || r1.params?.turn?.status === "failed") throw new Error("crash phase1 turn 1 failed: " + JSON.stringify(r1));
  const r2 = await p1.runTurn(threadId, promptTextT(2));
  const p1Closed = await p1.closePromise;
  if (!killed) {
    await mock.close();
    throw new Error("crash phase1 did not kill cleanly: r2=" + JSON.stringify(r2));
  }

  // Phase 2: fresh codex app-server, thread/resume, run turn 3
  resumeT0 = performance.now();
  const p2 = spawnCodexAppServer({ homeDir, codexHome, cwdDir, execLogPath });
  activeProc = p2;
  await p2.init();
  const resumedInfo = await p2.resumeThread(threadId);
  const resumedStatus = resumedInfo?.thread?.status?.type || "unknown";
  const r3 = await p2.runTurn(threadId, promptTextT(3));
  const p2Closed = await p2.gracefulClose();
  await mock.close();

  const execEntries = existsSync(execLogPath)
    ? readFileSync(execLogPath, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))
    : [];

  let turn2R0 = 0, turn2R1 = 0, turn2R2 = 0, turn3Count = 0;
  for (const e of execEntries) {
    if (e.turn === 2 && e.round === 0) turn2R0++;
    if (e.turn === 2 && e.round === 1) turn2R1++;
    if (e.turn === 2 && e.round === 2) turn2R2++;
    if (e.turn === 3) turn3Count++;
  }

  const turn2Completed = turn2R0 >= CALLS_PER_ROUND && turn2R1 >= CALLS_PER_ROUND && turn2R2 >= CALLS_PER_ROUND;
  const turn3Completed = !r3.closed && r3.params?.turn?.status === "completed" && turn3Count >= CALLS_PER_TURN;
  const parity = evaluateCrashParity({ turn2Completed, turn3Completed, records: execEntries, expectedTurns: 4 });

  const retentionPreCrash = resumeReqBody ? verifyRetentionT(resumeReqBody, 2) : {};
  const turn2R0Retained = resumeReqBody
    ? (resumeReqBody.match(/\[wt:t=2:r=0:c=\d+:kind=/g) || []).length
    : 0;
  const turn2R1Retained = resumeReqBody
    ? (resumeReqBody.match(/\[wt:t=2:r=1:c=\d+:kind=/g) || []).length
    : 0;
  const disk = scanCodexDisk(codexHome);

  emit(baseId({
    workload: "T",
    turns: 4,
    killed_signal: p1Closed.signal || "SIGKILL",
    resumed_thread_status: resumedStatus,
    resume_ms: resumeReqAt !== null ? resumeReqAt - resumeT0 : undefined,
    ...parity,
    turn2_r0_executed: turn2R0,
    turn2_r1_executed: turn2R1,
    turn2_r2_executed: turn2R2,
    turn2_r0_retained_in_context: turn2R0Retained,
    turn2_r1_retained_in_context: turn2R1Retained,
    ...retentionPreCrash,
    disk_bytes_after_close: disk.totalBytes,
    rollout_jsonl_bytes: disk.rolloutJsonlBytes,
    sqlite_bytes: disk.sqliteBytes,
    peak_rss_mb: Math.max(p1Closed.stats.peakHwmMb, p2Closed.peakHwmMb),
    session_id: threadId,
  }));
} else {
  throw new Error("unknown mode " + mode);
}
