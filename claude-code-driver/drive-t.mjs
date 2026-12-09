// Stock Claude Code driver for Workload T (and Workload W).
// Runs real @anthropic-ai/claude-code CLI against a local mock Anthropic Messages SSE server
// with isolated HOME and CLAUDE_CONFIG_DIR under --work.
import http from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
import { COMPACT_SUMMARY, CONTEXT_WINDOW_TOKENS } from "./w.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLAUDE_BIN = resolve(__dirname, "node_modules/.bin/claude");
const WT_EMIT_BIN = resolve(__dirname, "wt_emit");
const PKG_VERSION = JSON.parse(
  readFileSync(resolve(__dirname, "node_modules/@anthropic-ai/claude-code/package.json"), "utf8"),
).version;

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

// Workload W fallback text (identical to pi-driver/w.mjs)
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

function scanConfigDisk(rootDir) {
  let totalBytes = 0;
  let spillCount = 0;
  let spillBytes = 0;
  let jsonlBytes = 0;
  if (!existsSync(rootDir)) {
    return { totalBytes, spillCount, spillBytes, jsonlBytes };
  }
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        walk(p);
      } else if (e.isFile()) {
        const sz = statSync(p).size;
        totalBytes += sz;
        if (p.includes("/tool-results/")) {
          spillCount++;
          spillBytes += sz;
        }
        if (e.name.endsWith(".jsonl")) {
          jsonlBytes += sz;
        }
      }
    }
  };
  walk(rootDir);
  return { totalBytes, spillCount, spillBytes, jsonlBytes };
}

function discoverSessionId(configDir) {
  const projectsDir = join(configDir, "projects");
  if (!existsSync(projectsDir)) return null;
  let best = null;
  let bestMtime = -1;
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name.endsWith(".jsonl")) {
        const st = statSync(p);
        if (st.mtimeMs > bestMtime) {
          bestMtime = st.mtimeMs;
          best = e.name.slice(0, -6);
        }
      }
    }
  };
  walk(projectsDir);
  return best;
}

function messageText(m) {
  if (!m) return "";
  if (typeof m.content === "string") return m.content;
  if (Array.isArray(m.content)) {
    return m.content
      .filter((b) => b && b.type === "text" && typeof b.text === "string")
      .map((b) => b.text)
      .join("\n");
  }
  return "";
}

function isCompactRequest(body) {
  if (!Array.isArray(body.tools) || body.tools.length === 0) return true;
  const msgs = Array.isArray(body.messages) ? body.messages : [];
  const last = msgs[msgs.length - 1];
  if (!last || last.role !== "user") return false;
  return messageText(last).includes("Your task is to create a detailed summary of the conversation so far");
}

function extractTurnAndRound(messages, fallback) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || m.role !== "user") continue;
    if (Array.isArray(m.content)) {
      for (let j = m.content.length - 1; j >= 0; j--) {
        const b = m.content[j];
        if (!b || b.type !== "tool_result" || typeof b.tool_use_id !== "string") continue;
        const mt = /^toolu_t(\d+)_r(\d+)_c\d+$/.exec(b.tool_use_id);
        if (mt) return { turn: Number(mt[1]), roundsCompleted: Number(mt[2]) + 1 };
        const mw = /^toolu_w_t(\d+)$/.exec(b.tool_use_id);
        if (mw) return { turn: Number(mw[1]), roundsCompleted: 1 };
      }
    }
    const match = /Turn (\d+):/.exec(messageText(m));
    if (match) return { turn: Number(match[1]), roundsCompleted: 0 };
  }
  return fallback;
}

function createMockServer({ workload, wFile, onMainRequest }) {
  let modelRequests = 0;
  let compactions = 0;
  let fallbackState = { turn: 0, roundsCompleted: 0 };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const rawBuf = Buffer.concat(chunks);
      const pathname = (req.url || "").split("?")[0];
      const inputTokens = Math.ceil(rawBuf.length / 4);
      if (pathname === "/v1/messages/count_tokens") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ input_tokens: inputTokens }));
        return;
      }
      if (pathname !== "/v1/messages") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
        return;
      }
      if (inputTokens > CONTEXT_WINDOW_TOKENS) {
        res.writeHead(400, { "content-type": "application/json", "request-id": "req_too_long" });
        res.end(JSON.stringify({
          type: "error",
          error: {
            type: "invalid_request_error",
            message: "prompt is too long: " + inputTokens + " tokens > " + CONTEXT_WINDOW_TOKENS + " maximum",
          },
        }));
        return;
      }
      const bodyStr = rawBuf.toString("utf8");
      let body = {};
      try {
        body = JSON.parse(bodyStr);
      } catch {}

      const compact = isCompactRequest(body);
      if (!body.stream) {
        if (compact) compactions++;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          id: "msg_aux_" + Date.now(),
          type: "message",
          role: "assistant",
          content: [{ type: "text", text: compact ? "<summary>" + COMPACT_SUMMARY + "</summary>" : "ok" }],
          model: body.model || "claude-sonnet-4-6",
          stop_reason: "end_turn",
          usage: { input_tokens: inputTokens, output_tokens: 5 },
        }));
        return;
      }

      if (compact) {
        compactions++;
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
        const send = (ev, obj) => res.write("event: " + ev + "\ndata: " + JSON.stringify(obj) + "\n\n");
        send("message_start", { type: "message_start", message: { id: "msg_side_" + Date.now(), type: "message", role: "assistant", content: [], model: body.model || "claude-sonnet-4-6", stop_reason: null, stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: 1 } } });
        send("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
        send("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "<summary>" + COMPACT_SUMMARY + "</summary>" } });
        send("content_block_stop", { type: "content_block_stop", index: 0 });
        send("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 30 } });
        send("message_stop", { type: "message_stop" });
        res.end();
        return;
      }

      modelRequests++;
      const { turn, roundsCompleted } = extractTurnAndRound(body.messages || [], fallbackState);
      if (onMainRequest) {
        const action = onMainRequest({ reqNum: modelRequests, turn, roundsCompleted, bodyStr, body, req, res });
        if (action === "abort") {
          try { res.destroy(); } catch {}
          return;
        }
      }
      const maxRounds = workload === "T" ? ROUNDS_PER_TURN : 1;
      fallbackState = roundsCompleted < maxRounds
        ? { turn, roundsCompleted: roundsCompleted + 1 }
        : { turn: turn + 1, roundsCompleted: 0 };

      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      const send = (ev, obj) => res.write("event: " + ev + "\ndata: " + JSON.stringify(obj) + "\n\n");
      const msgId = "msg_mock_" + modelRequests;
      send("message_start", {
        type: "message_start",
        message: {
          id: msgId,
          type: "message",
          role: "assistant",
          content: [],
          model: body.model || "claude-sonnet-4-6",
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: inputTokens, output_tokens: 1 },
        },
      });

      if (workload === "T") {
        if (roundsCompleted < ROUNDS_PER_TURN) {
          const r = roundsCompleted;
          for (let c = 0; c < CALLS_PER_ROUND; c++) {
            const id = "toolu_t" + turn + "_r" + r + "_c" + c;
            const cmd = WT_EMIT_BIN + " " + turn + " " + r + " " + c + " " + id;
            send("content_block_start", {
              type: "content_block_start",
              index: c,
              content_block: { type: "tool_use", id, name: "Bash", input: {} },
            });
            send("content_block_delta", {
              type: "content_block_delta",
              index: c,
              delta: { type: "input_json_delta", partial_json: JSON.stringify({ command: cmd }) },
            });
            send("content_block_stop", { type: "content_block_stop", index: c });
          }
          send("message_delta", {
            type: "message_delta",
            delta: { stop_reason: "tool_use", stop_sequence: null },
            usage: { output_tokens: 64 },
          });
        } else {
          const answer = answerTextT(Math.max(0, turn));
          send("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
          send("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: answer } });
          send("content_block_stop", { type: "content_block_stop", index: 0 });
          send("message_delta", {
            type: "message_delta",
            delta: { stop_reason: "end_turn", stop_sequence: null },
            usage: { output_tokens: 32 },
          });
        }
      } else {
        if (roundsCompleted < 1) {
          const id = "toolu_w_t" + turn;
          const cmd = "cat " + wFile;
          send("content_block_start", {
            type: "content_block_start",
            index: 0,
            content_block: { type: "tool_use", id, name: "Bash", input: {} },
          });
          send("content_block_delta", {
            type: "content_block_delta",
            index: 0,
            delta: { type: "input_json_delta", partial_json: JSON.stringify({ command: cmd }) },
          });
          send("content_block_stop", { type: "content_block_stop", index: 0 });
          send("message_delta", {
            type: "message_delta",
            delta: { stop_reason: "tool_use", stop_sequence: null },
            usage: { output_tokens: 20 },
          });
        } else {
          send("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
          send("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: ANSWER_W } });
          send("content_block_stop", { type: "content_block_stop", index: 0 });
          send("message_delta", {
            type: "message_delta",
            delta: { stop_reason: "end_turn", stop_sequence: null },
            usage: { output_tokens: 20 },
          });
        }
      }
      send("message_stop", { type: "message_stop" });
      res.end();
    });
  });

  return {
    server,
    getModelRequests: () => modelRequests,
    getCompactions: () => compactions,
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

function spawnClaude({ port, homeDir, configDir, cwdDir, resumeSessionId, execLogPath, timingLogPath }) {
  const cliArgs = [
    "--print",
    "--verbose",
    "--dangerously-skip-permissions",
    "--input-format", "stream-json",
    "--output-format", "stream-json",
    "--model", "claude-sonnet-4-6",
  ];
  if (resumeSessionId) cliArgs.push("--resume", resumeSessionId);

  const env = {
    PATH: process.env.PATH,
    HOME: homeDir,
    CLAUDE_CONFIG_DIR: configDir,
    ANTHROPIC_BASE_URL: "http://127.0.0.1:" + port,
    ANTHROPIC_API_KEY: "sk-ant-mock",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_TELEMETRY: "1",
    DISABLE_ERROR_REPORTING: "1",
    DISABLE_AUTOUPDATER: "1",
  };
  if (execLogPath) env.WT_EXEC_LOG = execLogPath;
  if (timingLogPath) env.WT_TIMING_LOG = timingLogPath;

  const child = spawn(CLAUDE_BIN, cliArgs, {
    cwd: cwdDir,
    env,
    stdio: ["pipe", "pipe", "pipe"],
  });

  const monitor = startChildMonitor(child);
  let sessionId = resumeSessionId || null;
  let initResolve; let initAt = null;
  const initPromise = new Promise((r) => { initResolve = r; });
  const resultWaiters = [];
  let stderrTail = "";
  let buf = "";

  const closePromise = new Promise((resolve) => {
    child.on("close", (code, signal) => {
      const stats = monitor.stop();
      initResolve({ closed: true, code, signal });
      while (resultWaiters.length) {
        resultWaiters.shift()({ closed: true, code, signal });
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
      let ev;
      try { ev = JSON.parse(line); } catch { continue; }
      if (ev.session_id) sessionId = ev.session_id;
      if (ev.type === "system" && ev.subtype === "init") {
        if (initAt === null) initAt = performance.now();
        initResolve(ev);
      }
      if (ev.type === "result") {
        if (resultWaiters.length) resultWaiters.shift()(ev);
      }
    }
  });

  child.stderr.on("data", (d) => {
    stderrTail = (stderrTail + d.toString("utf8")).slice(-2000);
  });

  return {
    child,
    monitor,
    initPromise,
    closePromise,
    getSessionId: () => sessionId,
    getInitAt: () => initAt,
    sendTurn: (promptText) => new Promise((resolve) => {
      resultWaiters.push(resolve);
      child.stdin.write(JSON.stringify({ type: "user", message: { role: "user", content: promptText } }) + "\n");
    }),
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
const arm = args.arm ?? "claude-code-jsonl";
const mode = args.mode ?? "run";
const turns = Number(args.turns ?? 10);
const work = resolve(args.work ?? "/var/tmp/ndb/claude-code");
const workload = normalizeWorkload(args.workload ?? process.env.BENCH_WORKLOAD ?? "T");

if (arm !== "claude-code-jsonl") throw new Error("unknown arm " + arm);

const homeDir = join(work, "home");
const configDir = join(work, "claude-config");
// Keep cwd stable across cp -a copies of --work (bench.sh copies the store to resume-rK).
// Claude Code keys project transcripts under $CLAUDE_CONFIG_DIR/projects/<sanitized-cwd>/.
const cwdDir = resolve(process.env.NDB_CLAUDE_CWD || join(tmpdir(), "ndb-claude-code-cwd"));
const metaFile = join(work, "session.json");
const wFile = join(work, "settlement-notes.txt");

const baseId = (extra) => ({
  harness: "claude-code",
  version: PKG_VERSION,
  arm,
  backend: "jsonl",
  layout: "claude-code-jsonl",
  guarantee: "process",
  mode,
  workload,
  turns,
  ...extra,
});

if (mode === "run") {
  rmSync(homeDir, { recursive: true, force: true });
  rmSync(configDir, { recursive: true, force: true });
  mkdirSync(homeDir, { recursive: true });
  mkdirSync(configDir, { recursive: true });
  mkdirSync(cwdDir, { recursive: true });
  if (workload === "W") writeFileSync(wFile, TOOL_OUTPUT_W);

  const timingLogPath = workload === "T" ? join(work, "wt-timing.log") : null;
  if (timingLogPath) rmSync(timingLogPath, { force: true });
  const mock = createMockServer({ workload, wFile });
  const port = await mock.listen();
  const proc = spawnClaude({ port, homeDir, configDir, cwdDir, timingLogPath });

  const times = [];
  let readyMs = 0;
  const tStart = performance.now();
  let l0 = tStart;
  for (let t = 0; t < turns; t++) {
    const a = performance.now();
    const prompt = workload === "T" ? promptTextT(t) : promptW(t);
    const res = await proc.sendTurn(prompt);
    const doneAt = performance.now();
    let turnStart = a;
    if (t === 0) {
      const initAt = proc.getInitAt();
      if (initAt !== null) {
        readyMs = initAt - tStart;
        turnStart = Math.max(a, initAt);
        l0 = turnStart;
      } else {
        readyMs = doneAt - tStart;
      }
    }
    if (res.closed || res.is_error) {
      await mock.close();
      throw new Error("claude turn " + t + " failed: " + JSON.stringify(res));
    }
    times.push(Math.max(0, doneAt - turnStart));
  }
  const loop_s = (performance.now() - l0) / 1000;
  const closed = await proc.gracefulClose();
  await mock.close();

  const sessionId = proc.getSessionId() || discoverSessionId(configDir);
  writeFileSync(metaFile, JSON.stringify({ session_id: sessionId, workload, turns, cwd: cwdDir }, null, 2) + "\n");

  const toolTiming = timingLogPath ? parseToolTimingLog(timingLogPath, turns) : null;
  if (timingLogPath) rmSync(timingLogPath, { force: true });
  const spawnBench = workload === "T" ? await benchWtSpawnControl(WT_EMIT_BIN) : null;
  const disk = scanConfigDisk(configDir);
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
    spill_files_count: disk.spillCount,
    spill_files_bytes: disk.spillBytes,
    jsonl_bytes: disk.jsonlBytes,
    semantic_payload_bytes: semanticBytes,
    raw_tool_bytes: rawToolBytes,
    peak_rss_mb: closed.peakHwmMb,
    main_to_ready_ms: readyMs,
    model_requests: mock.getModelRequests(),
    compactions: mock.getCompactions() > 0 ? mock.getCompactions() : undefined,
    session_id: sessionId,
  }));
} else if (mode === "resume") {
  let meta = null;
  if (existsSync(metaFile)) meta = JSON.parse(readFileSync(metaFile, "utf8"));
  const sessionId = meta?.session_id || discoverSessionId(configDir);
  if (!sessionId) throw new Error("no session_id found under " + work);
  const expectedTurns = meta?.turns ?? turns;
  const resumeCwd = meta?.cwd || cwdDir;
  mkdirSync(resumeCwd, { recursive: true });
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

  const t0 = performance.now();
  proc = spawnClaude({ port, homeDir, configDir, cwdDir: resumeCwd, resumeSessionId: sessionId });
  const prompt = workload === "T" ? promptTextT(expectedTurns) : promptW(expectedTurns);
  const res = await proc.sendTurn(prompt);
  if (res.closed || res.is_error) {
    await mock.close();
    throw new Error("claude resume failed: " + JSON.stringify(res));
  }
  const closed = await proc.gracefulClose();
  await mock.close();

  const resume_ms = firstReqAt !== null ? firstReqAt - t0 : undefined;
  const disk = scanConfigDisk(configDir);
  const retention = workload === "T" && firstReqBody ? verifyRetentionT(firstReqBody, expectedTurns) : {};

  emit(baseId({
    turns: expectedTurns,
    resume_ms,
    resume_read_bytes: firstReqIo ? firstReqIo.read_bytes : closed.io.read_bytes,
    resume_rchar: firstReqIo ? firstReqIo.rchar : closed.io.rchar,
    resumed_request_bytes: firstReqBody ? Buffer.byteLength(firstReqBody) : 0,
    ...retention,
    disk_bytes_after_close: disk.totalBytes,
    spill_files_count: disk.spillCount,
    spill_files_bytes: disk.spillBytes,
    jsonl_bytes: disk.jsonlBytes,
    peak_rss_mb: closed.peakHwmMb,
    model_requests: mock.getModelRequests(),
    session_id: sessionId,
  }));
} else if (mode === "crash") {
  rmSync(homeDir, { recursive: true, force: true });
  rmSync(configDir, { recursive: true, force: true });
  mkdirSync(homeDir, { recursive: true });
  mkdirSync(configDir, { recursive: true });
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
    onMainRequest: ({ turn, roundsCompleted, bodyStr }) => {
      // Kill after Round 1 of 3 completes (post-edit External call)
      if (!killed && turn === 2 && roundsCompleted === 2) {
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

  // Phase 1: run turns 0 and 1 cleanly, then start turn 2 and SIGKILL on Round 1 (post-edit) tool_results
  const p1 = spawnClaude({ port, homeDir, configDir, cwdDir, execLogPath });
  activeProc = p1;
  const r0 = await p1.sendTurn(promptTextT(0));
  if (r0.closed || r0.is_error) throw new Error("crash phase1 turn 0 failed: " + JSON.stringify(r0));
  const r1 = await p1.sendTurn(promptTextT(1));
  if (r1.closed || r1.is_error) throw new Error("crash phase1 turn 1 failed: " + JSON.stringify(r1));
  const r2 = await p1.sendTurn(promptTextT(2));
  const p1Closed = await p1.closePromise;
  const sessionId = p1.getSessionId() || discoverSessionId(configDir);
  if (!killed || !sessionId) {
    await mock.close();
    throw new Error("crash phase1 did not kill cleanly: killed=" + killed + " sid=" + sessionId + " r2=" + JSON.stringify(r2));
  }

  // Phase 2: fresh claude --resume <session_id>, run turn 3
  resumeT0 = performance.now();
  const p2 = spawnClaude({ port, homeDir, configDir, cwdDir, resumeSessionId: sessionId, execLogPath });
  activeProc = p2;
  const r3 = await p2.sendTurn(promptTextT(3));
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
  const turn3Completed = !r3.closed && !r3.is_error && turn3Count >= CALLS_PER_TURN;
  const parity = evaluateCrashParity({ turn2Completed, turn3Completed, records: execEntries, expectedTurns: 4 });

  const retentionPreCrash = resumeReqBody ? verifyRetentionT(resumeReqBody, 2) : {};
  const turn2R0Retained = resumeReqBody
    ? (resumeReqBody.match(/\[wt:t=2:r=0:c=\d+:kind=/g) || []).length
    : 0;
  const turn2R1Retained = resumeReqBody
    ? (resumeReqBody.match(/\[wt:t=2:r=1:c=\d+:kind=/g) || []).length
    : 0;
  const disk = scanConfigDisk(configDir);

  emit(baseId({
    workload: "T",
    turns: 4,
    killed_signal: p1Closed.signal || "SIGKILL",
    resume_ms: resumeReqAt !== null ? resumeReqAt - resumeT0 : undefined,
    ...parity,
    turn2_r0_executed: turn2R0,
    turn2_r1_executed: turn2R1,
    turn2_r2_executed: turn2R2,
    turn2_r0_retained_in_context: turn2R0Retained,
    turn2_r1_retained_in_context: turn2R1Retained,
    ...retentionPreCrash,
    disk_bytes_after_close: disk.totalBytes,
    spill_files_count: disk.spillCount,
    spill_files_bytes: disk.spillBytes,
    peak_rss_mb: Math.max(p1Closed.stats.peakHwmMb, p2Closed.peakHwmMb),
    session_id: sessionId,
  }));
} else {
  throw new Error("unknown mode " + mode);
}
