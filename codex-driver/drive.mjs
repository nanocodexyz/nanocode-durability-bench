// Stock OpenAI Codex CLI driver for Workload W and Workload H (SPEC.md).
// Drives persistent multi-turn sessions via codex app-server --listen stdio:// against a local O(1) streaming
// mock OpenAI Responses HTTP server (zero real API calls).
// Arms:
//   codex-mem          (thread/start ephemeral: true, guarantee: none)
//   codex-sqlite-jsonl (stock SQLite state/thread_history/logs + rollout JSONL under CODEX_HOME, guarantee: process)
import http from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ANSWER, COMPACT_SUMMARY, CONTEXT_LENGTH_EXCEEDED, CONTEXT_WINDOW_TOKENS, TOOL_OUTPUT, dirBytes, emit, heteroToolOutput, normalizeWorkload, parseArgs, prompt, sleep, timing } from "./w.mjs";

const args = parseArgs();
const arm = args.arm ?? "codex-sqlite-jsonl";
const mode = args.mode ?? "run";
const reportMode = args["report-mode"] ?? mode;
const turns = Number(args.turns ?? 1);
const work = resolve(args.work ?? "/var/tmp/ndb/codex");
const workload = normalizeWorkload(args.workload ?? process.env.BENCH_WORKLOAD ?? "W");

if (workload !== "W" && workload !== "H") {
  console.error("drive.mjs: workload '" + workload + "' not supported (only W or H)");
  process.exit(2);
}

const ARMS = {
  "codex-mem": { backend: "memory", layout: "memory", guarantee: "none", ephemeral: true },
  "codex-sqlite-jsonl": { backend: "sqlite", layout: "codex-sqlite-jsonl", guarantee: "process", ephemeral: false },
};
const spec = ARMS[arm];
if (!spec) throw new Error("unknown arm: " + arm);

const DRIVER = new URL(".", import.meta.url).pathname;
const require = createRequire(import.meta.url);

const CODEX_TARGETS = {
  "linux-x64": { pkg: "@openai/codex-linux-x64", triple: "x86_64-unknown-linux-musl", bin: "codex" },
  "linux-arm64": { pkg: "@openai/codex-linux-arm64", triple: "aarch64-unknown-linux-musl", bin: "codex" },
  "android-x64": { pkg: "@openai/codex-linux-x64", triple: "x86_64-unknown-linux-musl", bin: "codex" },
  "android-arm64": { pkg: "@openai/codex-linux-arm64", triple: "aarch64-unknown-linux-musl", bin: "codex" },
  "darwin-x64": { pkg: "@openai/codex-darwin-x64", triple: "x86_64-apple-darwin", bin: "codex" },
  "darwin-arm64": { pkg: "@openai/codex-darwin-arm64", triple: "aarch64-apple-darwin", bin: "codex" },
  "win32-x64": { pkg: "@openai/codex-win32-x64", triple: "x86_64-pc-windows-msvc", bin: "codex.exe" },
  "win32-arm64": { pkg: "@openai/codex-win32-arm64", triple: "aarch64-pc-windows-msvc", bin: "codex.exe" },
};

function resolveCodexBin() {
  const key = process.platform + "-" + process.arch;
  const target = CODEX_TARGETS[key];
  if (!target) throw new Error("unsupported platform for native codex binary: " + key);
  const candidates = [];
  try {
    const pkgRoot = dirname(require.resolve(target.pkg + "/package.json"));
    candidates.push(join(pkgRoot, "vendor", target.triple, "bin", target.bin));
  } catch {}
  candidates.push(join(DRIVER, "node_modules/@openai/codex/vendor", target.triple, "bin", target.bin));
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  throw new Error("missing native codex binary for " + key + " (" + target.pkg + "); refusing Node wrapper fallback");
}

const CODEX_BIN = resolveCodexBin();
const VERSION = JSON.parse(readFileSync(join(DRIVER, "node_modules/@openai/codex/package.json"), "utf8")).version;
const MODEL = "mock-model";
const RAW_HEADER_BYTES = 4750;
const RAW_TURN_BYTES = 480;
const SEMANTIC_TURN_BYTES = 1700;

const repoDir = join(work, "repo");
const homeDir = join(work, "home");
const codexHome = join(work, "codex_home");
const threadFile = join(work, "thread_id.txt");
const docPath = join(repoDir, "docs/settlement-notes.txt");
const heteroDocPath = (t) => join(repoDir, "docs", "batch-" + t + ".log");

function ensureWorkspace() {
  mkdirSync(join(repoDir, "docs"), { recursive: true });
  mkdirSync(homeDir, { recursive: true });
  mkdirSync(codexHome, { recursive: true });
  if (workload === "H") {
    if (mode === "run") {
      for (let t = 0; t < turns; t++) writeFileSync(heteroDocPath(t), heteroToolOutput(t));
    } else if (mode === "resume") {
      for (const t of [turns, turns + 1]) {
        const p = heteroDocPath(t);
        if (!existsSync(p)) writeFileSync(p, heteroToolOutput(t));
      }
    }
  } else {
    if (!existsSync(docPath)) writeFileSync(docPath, TOOL_OUTPUT);
  }
}

// Standalone fallback when resume is invoked outside bench.sh without prepare-resume.sh.
// When bench.sh ran prepare-resume.sh before drop_caches, .resume_prepared matches work and state_5.sqlite stays cold.
function ensureResumeRelocated() {
  const marker = join(work, ".resume_prepared");
  if (existsSync(marker) && readFileSync(marker, "utf8").trim() === work) return;
  const stateDb = join(codexHome, "state_5.sqlite");
  if (!existsSync(stateDb)) return;
  const db = new DatabaseSync(stateDb);
  const rows = db.prepare("SELECT id, rollout_path FROM threads").all();
  for (const r of rows) {
    if (typeof r.rollout_path === "string") {
      const idx = r.rollout_path.indexOf("/sessions/");
      if (idx >= 0) {
        const updated = codexHome + r.rollout_path.slice(idx);
        db.prepare("UPDATE threads SET rollout_path = ?, cwd = ? WHERE id = ?").run(updated, repoDir, r.id);
      }
    }
  }
  db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
  db.close();
}

function writeConfig(port) {
  writeFileSync(
    join(codexHome, "config.toml"),
    [
      'model = "' + MODEL + '"',
      'model_provider = "mock"',
      'model_context_window = ' + CONTEXT_WINDOW_TOKENS,
      'approval_policy = "never"',
      'sandbox_mode = "danger-full-access"',
      'check_for_update_on_startup = false',
      '[analytics]',
      'enabled = false',
      '[model_providers.mock]',
      'name = "Mock"',
      'base_url = "http://127.0.0.1:' + port + '/v1"',
      'env_key = "OPENAI_API_KEY"',
      'wire_api = "responses"',
      "",
    ].join("\n"),
  );
}

function readProcIo(pid) {
  const out = { rchar: 0, wchar: 0, read_bytes: 0, write_bytes: 0, cancelled_write_bytes: 0 };
  try {
    for (const line of readFileSync("/proc/" + pid + "/io", "utf8").split("\n")) {
      const idx = line.indexOf(":");
      if (idx > 0) out[line.slice(0, idx).trim()] = Number(line.slice(idx + 1).trim());
    }
  } catch {}
  return out;
}

function readProcHwmMb(pid) {
  try {
    const m = readFileSync("/proc/" + pid + "/status", "utf8").match(/VmHWM:\s+(\d+)\s+kB/);
    return m ? Number(m[1]) / 1024 : 0;
  } catch {
    return 0;
  }
}

// Measure Codex session persistence store (sessions/ rollouts + *.sqlite* DBs/WALs), excluding static skills/.system
function codexStoreBytes() {
  if (!existsSync(codexHome)) return 0;
  let total = 0;
  for (const name of readdirSync(codexHome)) {
    if (name === "sessions" || name.includes(".sqlite")) {
      const p = join(codexHome, name);
      if (statSync(p).isDirectory()) total += dirBytes(p);
      else total += statSync(p).size;
    }
  }
  return total;
}

const execToReady = () =>
  process.env.BENCH_T0_NS ? Number(BigInt(Date.now()) * 1000000n - BigInt(process.env.BENCH_T0_NS)) / 1e6 : undefined;

const id = (extra) => ({
  harness: "codex",
  version: VERSION,
  arm,
  backend: spec.backend,
  layout: spec.layout,
  guarantee: spec.guarantee,
  mode: reportMode,
  turns,
  workload,
  ...extra,
});

// O(1) streaming mock OpenAI Responses API server
function startMockServer() {
  const TAIL_BYTES = 16384;
  const state = { requests: 0, normalRequests: 0, compactions: 0, overflows: 0, maxInputTokens: 0, round: 0, turn: 0, onFirstRequest: null };
  const writeTextResponse = (ev, respId, itemId, text, inputTokens) => {
    const item = { id: itemId, type: "message", status: "in_progress", role: "assistant", content: [] };
    ev("response.output_item.added", { output_index: 0, item });
    ev("response.content_part.added", {
      item_id: itemId, output_index: 0, content_index: 0, part: { type: "output_text", text: "", annotations: [] },
    });
    ev("response.output_text.delta", { item_id: itemId, output_index: 0, content_index: 0, delta: text });
    ev("response.output_text.done", { item_id: itemId, output_index: 0, content_index: 0, text });
    const doneItem = {
      id: itemId, type: "message", status: "completed", role: "assistant",
      content: [{ type: "output_text", text, annotations: [] }],
    };
    ev("response.content_part.done", {
      item_id: itemId, output_index: 0, content_index: 0, part: { type: "output_text", text, annotations: [] },
    });
    ev("response.output_item.done", { output_index: 0, item: doneItem });
    ev("response.completed", {
      response: {
        id: respId, object: "response", status: "completed", model: MODEL, output: [doneItem],
        usage: { input_tokens: inputTokens, output_tokens: 30, total_tokens: inputTokens + 30 },
      },
    });
  };
  const server = http.createServer((req, res) => {
    let requestBytes = 0;
    let tail = Buffer.alloc(0);
    req.on("data", (chunk) => {
      requestBytes += chunk.length;
      if (chunk.length >= TAIL_BYTES) {
        tail = chunk.subarray(chunk.length - TAIL_BYTES);
      } else {
        const combined = tail.length + chunk.length;
        if (combined <= TAIL_BYTES) tail = Buffer.concat([tail, chunk]);
        else tail = Buffer.concat([tail.subarray(combined - TAIL_BYTES), chunk]);
      }
    });
    req.on("end", () => {
      if (!req.url || !req.url.includes("/responses")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
        return;
      }
      if (state.onFirstRequest) {
        const cb = state.onFirstRequest;
        state.onFirstRequest = null;
        cb();
      }
      const inputTokens = Math.ceil(requestBytes / 4);
      if (inputTokens > state.maxInputTokens) state.maxInputTokens = inputTokens;
      if (inputTokens > CONTEXT_WINDOW_TOKENS) {
        state.overflows++;
        res.writeHead(400, { "content-type": "application/json" });
        res.end(CONTEXT_LENGTH_EXCEEDED);
        return;
      }
      state.requests++;
      const respId = "resp_cx_" + state.requests;
      const itemId = "item_cx_" + state.requests;
      const callId = "call_cx_" + state.requests;
      if (req.url.includes("/responses/compact")) {
        state.compactions++;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          id: "cmp_cx_" + state.requests,
          object: "response.compaction",
          output: [{ type: "compaction", encrypted_content: COMPACT_SUMMARY }],
          usage: { input_tokens: inputTokens, output_tokens: 30, total_tokens: inputTokens + 30 },
        }));
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      const ev = (type, data) => res.write("event: " + type + "\ndata: " + JSON.stringify({ type, ...data }) + "\n\n");
      ev("response.created", {
        response: { id: respId, object: "response", status: "in_progress", model: MODEL, output: [] },
      });
      const tailStr = tail.toString("utf8");
      if (tailStr.includes('"tools":[]') || tailStr.includes("CONTEXT CHECKPOINT COMPACTION")) {
        state.compactions++;
        writeTextResponse(ev, respId, itemId, COMPACT_SUMMARY, inputTokens);
        res.end();
        return;
      }
      state.normalRequests++;
      const r = state.round++;
      if (r === 0) {
        const cmd = workload === "H" ? "cat docs/batch-" + state.turn + ".log" : "cat docs/settlement-notes.txt";
        const callArgs = JSON.stringify({ cmd });
        const item = {
          id: itemId, type: "function_call", status: "in_progress", call_id: callId, name: "exec_command", arguments: "",
        };
        ev("response.output_item.added", { output_index: 0, item });
        ev("response.function_call_arguments.delta", { item_id: itemId, output_index: 0, delta: callArgs });
        ev("response.function_call_arguments.done", { item_id: itemId, output_index: 0, arguments: callArgs });
        const doneItem = { ...item, status: "completed", arguments: callArgs };
        ev("response.output_item.done", { output_index: 0, item: doneItem });
        ev("response.completed", {
          response: {
            id: respId, object: "response", status: "completed", model: MODEL, output: [doneItem],
            usage: { input_tokens: inputTokens, output_tokens: 20, total_tokens: inputTokens + 20 },
          },
        });
      } else {
        writeTextResponse(ev, respId, itemId, ANSWER, inputTokens);
      }
      res.end();
    });
  });
  return new Promise((resolveReady, rejectReady) => {
    server.on("error", rejectReady);
    server.listen(0, "127.0.0.1", () => resolveReady({ server, port: server.address().port, state }));
  });
}

function spawnCodex() {
  const env = { ...process.env, HOME: homeDir, CODEX_HOME: codexHome, OPENAI_API_KEY: "sk-mock-0000", NO_COLOR: "1" };
  const child = spawn(CODEX_BIN, ["app-server", "--listen", "stdio://"], {
    cwd: repoDir, env, stdio: ["pipe", "pipe", "pipe"],
  });
  let stderrTail = "";
  child.stderr.on("data", (d) => { stderrTail = (stderrTail + d.toString("utf8")).slice(-2000); });

  let nextId = 1;
  let buf = "";
  const pending = new Map();
  let turnWaiter = null;

  const exited = new Promise((resolveExit, rejectExit) => {
    child.on("error", rejectExit);
    child.on("close", (code, sig) => {
      for (const [, p] of pending) p.reject(new Error("codex exited early (" + code + "/" + sig + "): " + stderrTail.slice(-400)));
      pending.clear();
      if (turnWaiter) {
        const w = turnWaiter; turnWaiter = null;
        w.reject(new Error("codex exited during turn (" + code + "/" + sig + "): " + stderrTail.slice(-400)));
      }
      resolveExit({ code, sig, stderrTail });
    });
  });

  child.stdout.on("data", (d) => {
    buf += d.toString("utf8");
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.id !== undefined && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id);
        if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
        else p.resolve(msg.result);
      } else if (msg.method === "turn/completed" && turnWaiter) {
        const w = turnWaiter; turnWaiter = null;
        if (msg.params?.turn?.status === "failed") {
          w.reject(new Error("codex turn failed: " + JSON.stringify(msg.params).slice(0, 300)));
        } else {
          w.resolve(msg.params);
        }
      }
    }
  });

  const rpc = (method, params) =>
    new Promise((resolveRpc, rejectRpc) => {
      const reqId = nextId++;
      pending.set(reqId, { resolve: resolveRpc, reject: rejectRpc });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: reqId, method, params }) + "\n");
    });

  const initialize = async () => {
    await rpc("initialize", { clientInfo: { name: "ndb-bench", version: "0.1.0" } });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "initialized", params: {} }) + "\n");
  };

  const startThread = async () => {
    const res = await rpc("thread/start", {
      cwd: repoDir, model: MODEL, modelProvider: "mock",
      approvalPolicy: "never", sandbox: "danger-full-access", ephemeral: spec.ephemeral,
    });
    return res.thread?.id || res.threadId;
  };

  const resumeThread = async (threadId) => {
    await rpc("thread/resume", {
      threadId, cwd: repoDir, model: MODEL, modelProvider: "mock",
      approvalPolicy: "never", sandbox: "danger-full-access",
    });
  };

  const unsubscribeThread = async (threadId) => {
    await rpc("thread/unsubscribe", { threadId });
  };

  const runTurn = async (threadId, t, mockState) => {
    mockState.round = 0;
    mockState.turn = t;
    if (workload === "H") {
      const p = heteroDocPath(t);
      if (!existsSync(p)) writeFileSync(p, heteroToolOutput(t));
    }
    const done = new Promise((resolveTurn, rejectTurn) => {
      turnWaiter = { resolve: resolveTurn, reject: rejectTurn };
    });
    await rpc("turn/start", { threadId, input: [{ type: "text", text: prompt(t) }] });
    return done;
  };

  const close = async () => {
    await sleep(30);
    const hwm = readProcHwmMb(child.pid);
    const ioPre = readProcIo(child.pid);
    const selfBefore = readProcIo("self");
    child.stdin.end();
    const ex = await exited;
    const selfAfter = readProcIo("self");
    if (ex.code !== 0) throw new Error("codex exited " + ex.code + " (" + ex.sig + "): " + ex.stderrTail.slice(-400));
    // Reaping the child folds its complete lifetime /proc/<pid>/io (including shutdown WAL checkpoints) into /proc/self/io.
    const io = {
      rchar: Math.max(ioPre.rchar, selfAfter.rchar - selfBefore.rchar),
      wchar: Math.max(ioPre.wchar, selfAfter.wchar - selfBefore.wchar),
      read_bytes: Math.max(ioPre.read_bytes, selfAfter.read_bytes - selfBefore.read_bytes),
      write_bytes: Math.max(ioPre.write_bytes, selfAfter.write_bytes - selfBefore.write_bytes),
      // From the same source as write_bytes, so write_bytes - cancelled_write_bytes is one process's net page writes.
      cancelled_write_bytes: ioPre.write_bytes > selfAfter.write_bytes - selfBefore.write_bytes
        ? ioPre.cancelled_write_bytes
        : selfAfter.cancelled_write_bytes - selfBefore.cancelled_write_bytes,
    };
    return { hwm, io };
  };

  return { child, initialize, startThread, resumeThread, unsubscribeThread, runTurn, close };
}

ensureWorkspace();
const { server, port, state: mock } = await startMockServer();
writeConfig(port);

try {
  if (mode === "start") {
    const t0 = performance.now();
    const cx = spawnCodex();
    await cx.initialize();
    await cx.startThread();
    const readyMs = performance.now() - t0;
    const execMs = execToReady();
    const { hwm } = await cx.close();
    emit(id({ main_to_ready_ms: readyMs, exec_to_ready_ms: execMs, peak_rss_mb: hwm }));
  } else if (mode === "run") {
    const tBoot = performance.now();
    const cx = spawnCodex();
    await cx.initialize();
    const threadId = await cx.startThread();
    const readyMs = performance.now() - tBoot;
    if (!spec.ephemeral) writeFileSync(threadFile, threadId + "\n");
    const times = [];
    const l0 = performance.now();
    for (let t = 0; t < turns; t++) {
      const a = performance.now();
      await cx.runTurn(threadId, t, mock);
      times.push(performance.now() - a);
    }
    const loop_s = (performance.now() - l0) / 1000;
    const { hwm, io } = await cx.close();
    if (mock.normalRequests !== turns * 2) {
      throw new Error("expected " + (turns * 2) + " normal model requests, got " + mock.normalRequests);
    }
    const raw_payload_bytes = RAW_HEADER_BYTES + RAW_TURN_BYTES * turns;
    const semantic_payload_bytes = SEMANTIC_TURN_BYTES * turns;
    emit(id({
      ...timing(times),
      loop_s,
      write_bytes: io.write_bytes,
      cancelled_write_bytes: io.cancelled_write_bytes,
      wchar: io.wchar,
      raw_payload_bytes,
      semantic_payload_bytes,
      write_amp: spec.ephemeral ? undefined : io.write_bytes / raw_payload_bytes,
      disk_bytes_after_close: spec.ephemeral ? undefined : codexStoreBytes(),
      peak_rss_mb: hwm,
      main_to_ready_ms: readyMs,
      model_requests: mock.requests,
      compactions: mock.compactions,
      overflows: mock.overflows,
      max_input_tokens: mock.maxInputTokens,
    }));
  } else if (mode === "resume") {
    if (spec.ephemeral) throw new Error("resume requires a durable arm");
    ensureResumeRelocated();
    const threadId = readFileSync(threadFile, "utf8").trim();

    const t0 = performance.now();
    const cx = spawnCodex();
    let coldFirst = null;
    mock.onFirstRequest = () => {
      coldFirst = { ms: performance.now() - t0, io: readProcIo(cx.child.pid) };
    };
    await cx.initialize();
    await cx.resumeThread(threadId);
    await cx.runTurn(threadId, turns, mock);
    if (!coldFirst) throw new Error("mock received no request during cold resume");

    await cx.unsubscribeThread(threadId);
    const ioBeforeWarm = readProcIo(cx.child.pid);
    const tWarm = performance.now();
    let warmFirst = null;
    mock.onFirstRequest = () => {
      const ioNow = readProcIo(cx.child.pid);
      warmFirst = {
        ms: performance.now() - tWarm,
        read_bytes: ioNow.read_bytes - ioBeforeWarm.read_bytes,
        rchar: ioNow.rchar - ioBeforeWarm.rchar,
      };
    };
    await cx.resumeThread(threadId);
    await cx.runTurn(threadId, turns + 1, mock);
    if (!warmFirst) throw new Error("mock received no request during warm resume");

    const { hwm } = await cx.close();
    emit(id({
      resume_ms: coldFirst.ms,
      main_to_ready_ms: coldFirst.ms,
      resume_read_bytes: coldFirst.io.read_bytes,
      resume_rchar: coldFirst.io.rchar,
      resume_warm_ms: warmFirst.ms,
      resume_warm_read_bytes: warmFirst.read_bytes,
      resume_warm_rchar: warmFirst.rchar,
      peak_rss_mb: hwm,
    }));
  } else {
    throw new Error("unknown mode: " + mode);
  }
} finally {
  server.close();
}
