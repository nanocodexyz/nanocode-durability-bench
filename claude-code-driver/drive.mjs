// Stock Claude Code CLI driver for Workload W and Workload H (SPEC.md).
// Drives persistent multi-turn stream-json sessions against a local O(1) mock Anthropic Messages HTTP server
// (zero real API calls) with built-in Read tool reading docs/settlement-notes.txt (1,200 B).
// Arms:
//   claude-code-mem   (--no-session-persistence, guarantee: none)
//   claude-code-jsonl (stock session JSONL persistence under CLAUDE_CONFIG_DIR/projects/, guarantee: process)
import http from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { ANSWER, COMPACT_SUMMARY, CONTEXT_WINDOW_TOKENS, TOOL_OUTPUT, dirBytes, emit, heteroToolOutput, normalizeWorkload, parseArgs, prompt, sleep, timing } from "./w.mjs";

const args = parseArgs();
const arm = args.arm ?? "claude-code-jsonl";
const mode = args.mode ?? "run";
const reportMode = args["report-mode"] ?? mode;
const turns = Number(args.turns ?? 1);
const work = resolve(args.work ?? "/var/tmp/ndb/claude-code");
const workload = normalizeWorkload(args.workload ?? process.env.BENCH_WORKLOAD ?? "W");

if (workload !== "W" && workload !== "H") {
  console.error("drive.mjs: workload '" + workload + "' not supported (only W or H)");
  process.exit(2);
}

const ARMS = {
  "claude-code-mem": { backend: "memory", layout: "memory", guarantee: "none", persist: false },
  "claude-code-jsonl": { backend: "jsonl", layout: "claude-code-jsonl", guarantee: "process", persist: true },
};
const spec = ARMS[arm];
if (!spec) throw new Error("unknown arm: " + arm);

const DRIVER = new URL(".", import.meta.url).pathname;
const require = createRequire(import.meta.url);

function resolveClaudeBin() {
  const isMusl =
    process.platform === "linux" &&
    typeof process.report?.getReport === "function" &&
    process.report.getReport()?.header?.glibcVersionRuntime === undefined;
  const key =
    process.platform === "linux"
      ? "linux-" + process.arch + (isMusl ? "-musl" : "")
      : process.platform + "-" + process.arch;
  const binName = process.platform === "win32" ? "claude.exe" : "claude";
  const pkg = "@anthropic-ai/claude-code-" + key;
  try {
    const pkgDir = dirname(require.resolve(pkg + "/package.json"));
    const native = join(pkgDir, binName);
    if (existsSync(native)) return native;
  } catch {}
  const placed = join(DRIVER, "node_modules/@anthropic-ai/claude-code/bin/claude.exe");
  if (existsSync(placed) && statSync(placed).size > 1024 * 1024) return placed;
  throw new Error("missing native Claude Code binary for " + key + " (" + pkg + ")");
}

const CLAUDE_BIN = resolveClaudeBin();
const VERSION = JSON.parse(readFileSync(join(DRIVER, "node_modules/@anthropic-ai/claude-code/package.json"), "utf8")).version;
const MODEL = "claude-sonnet-4-6";
const SESSION_ID = "0190f5a2-7c1e-7000-8000-00000000cc01";
const RAW_HEADER_BYTES = 4750;
const RAW_TURN_BYTES = 480;
const SEMANTIC_TURN_BYTES = 1700;

const repoDir = join(work, "repo");
const homeDir = join(work, "home");
const configDir = join(homeDir, ".claude");
const projectsDir = join(configDir, "projects");
const docPath = join(repoDir, "docs/settlement-notes.txt");
const heteroDocPath = (t) => join(repoDir, "docs", "batch-" + t + ".log");

function ensureWorkspace() {
  mkdirSync(join(repoDir, "docs"), { recursive: true });
  mkdirSync(homeDir, { recursive: true });
  if (workload === "H") {
    if (mode === "run") {
      for (let t = 0; t < turns; t++) writeFileSync(heteroDocPath(t), heteroToolOutput(t));
    } else if (mode === "resume") {
      const p = heteroDocPath(turns);
      if (!existsSync(p)) writeFileSync(p, heteroToolOutput(turns));
    }
  } else {
    if (!existsSync(docPath)) writeFileSync(docPath, TOOL_OUTPUT);
  }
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

const execToReady = () =>
  process.env.BENCH_T0_NS ? Number(BigInt(Date.now()) * 1000000n - BigInt(process.env.BENCH_T0_NS)) / 1e6 : undefined;

const id = (extra) => ({
  harness: "claude-code",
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

const COMPACT_NEEDLE = Buffer.from("Your task is to create a detailed summary of the conversation so far");
const TOOLS_NEEDLE = Buffer.from('"tools":');
const NO_STREAM_NEEDLE = Buffer.from('"stream":false');

function startMockServer() {
  const state = { requests: 0, normalRequests: 0, compactions: 0, overflows: 0, maxInputTokens: 0, round: 0, turn: 0, onFirstRequest: null };
  const server = http.createServer((req, res) => {
    let bodyBytes = 0;
    let hasCompactMarker = false;
    let hasTools = false;
    let isNonStream = false;
    let prev = Buffer.alloc(0);
    const overlap = COMPACT_NEEDLE.length;
    req.on("data", (chunk) => {
      bodyBytes += chunk.length;
      const buf = prev.length ? Buffer.concat([prev, chunk]) : chunk;
      if (!hasCompactMarker && buf.includes(COMPACT_NEEDLE)) hasCompactMarker = true;
      if (!hasTools && buf.includes(TOOLS_NEEDLE)) hasTools = true;
      if (!isNonStream && buf.includes(NO_STREAM_NEEDLE)) isNonStream = true;
      prev = buf.length > overlap ? Buffer.from(buf.subarray(buf.length - overlap)) : Buffer.from(buf);
    });
    req.on("end", () => {
      const pathname = (req.url || "").split("?")[0];
      const inputTokens = Math.ceil(bodyBytes / 4);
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
      if (state.onFirstRequest) {
        const cb = state.onFirstRequest;
        state.onFirstRequest = null;
        cb();
      }
      if (inputTokens > state.maxInputTokens) state.maxInputTokens = inputTokens;
      if (inputTokens > CONTEXT_WINDOW_TOKENS) {
        state.overflows++;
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
      state.requests++;
      const msgId = "msg_cc_" + state.requests;
      const isCompact = hasCompactMarker || !hasTools;
      if (isNonStream) {
        if (isCompact) state.compactions++;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          id: msgId, type: "message", role: "assistant", model: MODEL,
          content: [{ type: "text", text: isCompact ? "<summary>" + COMPACT_SUMMARY + "</summary>" : "ok" }],
          stop_reason: "end_turn",
          usage: { input_tokens: inputTokens, output_tokens: 10 },
        }));
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      const ev = (type, data) => res.write("event: " + type + "\ndata: " + JSON.stringify(data) + "\n\n");
      ev("message_start", {
        type: "message_start",
        message: {
          id: msgId, type: "message", role: "assistant", model: MODEL,
          content: [], stop_reason: null, stop_sequence: null,
          usage: { input_tokens: inputTokens, output_tokens: 10 },
        },
      });
      if (isCompact) {
        state.compactions++;
        ev("content_block_start", {
          type: "content_block_start", index: 0, content_block: { type: "text", text: "" },
        });
        ev("content_block_delta", {
          type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "<summary>" + COMPACT_SUMMARY + "</summary>" },
        });
        ev("content_block_stop", { type: "content_block_stop", index: 0 });
        ev("message_delta", {
          type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 30 },
        });
      } else {
        state.normalRequests++;
        const r = state.round++;
        if (r === 0) {
          const targetPath = workload === "H" ? heteroDocPath(state.turn) : docPath;
          ev("content_block_start", {
            type: "content_block_start", index: 0,
            content_block: { type: "tool_use", id: "toolu_" + state.requests, name: "Read", input: {} },
          });
          ev("content_block_delta", {
            type: "content_block_delta", index: 0,
            delta: { type: "input_json_delta", partial_json: JSON.stringify({ file_path: targetPath }) },
          });
          ev("content_block_stop", { type: "content_block_stop", index: 0 });
          ev("message_delta", {
            type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 20 },
          });
        } else {
          ev("content_block_start", {
            type: "content_block_start", index: 0, content_block: { type: "text", text: "" },
          });
          ev("content_block_delta", {
            type: "content_block_delta", index: 0, delta: { type: "text_delta", text: ANSWER },
          });
          ev("content_block_stop", { type: "content_block_stop", index: 0 });
          ev("message_delta", {
            type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 30 },
          });
        }
      }
      ev("message_stop", { type: "message_stop" });
      res.end();
    });
  });
  return new Promise((resolveReady, rejectReady) => {
    server.on("error", rejectReady);
    server.listen(0, "127.0.0.1", () => resolveReady({ server, port: server.address().port, state }));
  });
}

function spawnClaude(port, { resume = false } = {}) {
  const cliArgs = [
    "-p", "--bare", "--verbose",
    "--input-format", "stream-json",
    "--output-format", "stream-json",
    "--model", MODEL,
    "--tools", "Read",
    "--dangerously-skip-permissions",
    "--system-prompt", "You are a helpful assistant.",
  ];
  if (resume) {
    cliArgs.push("--resume", SESSION_ID);
  } else {
    cliArgs.push("--session-id", SESSION_ID);
    if (!spec.persist) cliArgs.push("--no-session-persistence");
  }
  const env = {
    ...process.env,
    HOME: homeDir,
    CLAUDE_CONFIG_DIR: configDir,
    ANTHROPIC_BASE_URL: "http://127.0.0.1:" + port,
    ANTHROPIC_API_KEY: "sk-ant-mock-0000",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_TELEMETRY: "1",
    DISABLE_ERROR_REPORTING: "1",
    DISABLE_AUTOUPDATER: "1",
    NO_COLOR: "1",
  };
  const child = spawn(CLAUDE_BIN, cliArgs, { cwd: repoDir, env, stdio: ["pipe", "pipe", "pipe"] });
  let stderrTail = "";
  child.stderr.on("data", (d) => { stderrTail = (stderrTail + d.toString("utf8")).slice(-2000); });

  let buf = "";
  const listeners = new Set();
  child.stdout.on("data", (d) => {
    buf += d.toString("utf8");
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      let ev;
      try { ev = JSON.parse(line); } catch { continue; }
      for (const fn of [...listeners]) fn(ev);
    }
  });

  const exited = new Promise((resolveExit, rejectExit) => {
    child.on("error", rejectExit);
    child.on("close", (code, sig) => resolveExit({ code, sig, stderrTail }));
  });

  const waitEvent = (pred) =>
    new Promise((resolveEv, rejectEv) => {
      const onEv = (ev) => {
        if (pred(ev)) { listeners.delete(onEv); resolveEv(ev); }
      };
      listeners.add(onEv);
      exited.then(({ code, sig, stderrTail: st }) => {
        if (listeners.has(onEv)) {
          listeners.delete(onEv);
          rejectEv(new Error("claude exited early (code=" + code + " sig=" + sig + "): " + st.slice(-400)));
        }
      });
    });

  const send = (obj) => child.stdin.write(JSON.stringify(obj) + "\n");

  const initialize = async () => {
    const p = waitEvent((ev) => ev.type === "control_response" && ev.response?.request_id === "init_1");
    send({ type: "control_request", request_id: "init_1", request: { subtype: "initialize" } });
    await p;
  };

  const runTurn = async (t, mockState) => {
    mockState.round = 0;
    mockState.turn = t;
    if (workload === "H") {
      const p = heteroDocPath(t);
      if (!existsSync(p)) writeFileSync(p, heteroToolOutput(t));
    }
    const done = waitEvent((ev) => ev.type === "result");
    send({ type: "user", message: { role: "user", content: prompt(t) } });
    const res = await done;
    if (res.is_error) throw new Error("claude turn " + t + " error: " + JSON.stringify(res).slice(0, 300));
    return res;
  };

  const close = async () => {
    await sleep(30);
    const hwm = readProcHwmMb(child.pid);
    const ioPre = readProcIo(child.pid);
    const selfBefore = readProcIo("self");
    child.stdin.end();
    const ex = await exited;
    const selfAfter = readProcIo("self");
    if (ex.code !== 0) throw new Error("claude exited " + ex.code + " (" + ex.sig + "): " + ex.stderrTail.slice(-400));
    // Reaping the child folds its complete lifetime /proc/<pid>/io (including any shutdown flushes) into /proc/self/io.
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

  return { child, initialize, runTurn, close, waitEvent };
}

ensureWorkspace();
const { server, port, state: mock } = await startMockServer();

try {
  if (mode === "start") {
    const t0 = performance.now();
    const cc = spawnClaude(port);
    await cc.initialize();
    const readyMs = performance.now() - t0;
    const execMs = execToReady();
    const { hwm } = await cc.close();
    emit(id({ main_to_ready_ms: readyMs, exec_to_ready_ms: execMs, peak_rss_mb: hwm }));
  } else if (mode === "run") {
    const tBoot = performance.now();
    const cc = spawnClaude(port);
    await cc.initialize();
    const readyMs = performance.now() - tBoot;
    const times = [];
    const l0 = performance.now();
    for (let t = 0; t < turns; t++) {
      const a = performance.now();
      await cc.runTurn(t, mock);
      times.push(performance.now() - a);
    }
    const loop_s = (performance.now() - l0) / 1000;
    const { hwm, io } = await cc.close();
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
      write_amp: spec.persist ? io.write_bytes / raw_payload_bytes : undefined,
      disk_bytes_after_close: spec.persist ? dirBytes(projectsDir) : undefined,
      peak_rss_mb: hwm,
      main_to_ready_ms: readyMs,
      model_requests: mock.requests,
      compactions: mock.compactions,
      overflows: mock.overflows,
      max_input_tokens: mock.maxInputTokens,
    }));
  } else if (mode === "resume") {
    if (!spec.persist) throw new Error("resume requires a durable arm");
    const t0 = performance.now();
    const cc = spawnClaude(port, { resume: true });
    let first = null;
    mock.onFirstRequest = () => {
      first = { ms: performance.now() - t0, io: readProcIo(cc.child.pid) };
    };
    await cc.runTurn(turns, mock);
    const { hwm } = await cc.close();
    if (!first) throw new Error("mock received no request during resume");
    // Claude Code stream-json CLI has no in-process session close/reopen command, so omit resume_warm_* per SPEC.
    emit(id({
      resume_ms: first.ms,
      main_to_ready_ms: first.ms,
      resume_read_bytes: first.io.read_bytes,
      resume_rchar: first.io.rchar,
      peak_rss_mb: hwm,
    }));
  } else {
    throw new Error("unknown mode: " + mode);
  }
} finally {
  server.close();
}
