// Workload F (Failure, Crash-Recovery & Parallel Tool-Call Tradeoffs) driver for Codex (@openai/codex).
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import {
  F1_PARALLEL_CALLS,
  F2_CALLS_PER_ROUND,
  F2_KILL_AFTER_ROUNDS,
  F2_TOTAL_ROUNDS,
  F4_CHUNK_INTERVAL_MS,
  F4_KILL_AFTER_CHUNKS,
  F4_STREAM_CHUNKS,
  F_COST_READ_ROUNDS,
  F_COST_STREAM_CHUNKS,
  F_COST_STREAM_INTERVAL_MS,
  F_COST_TOTAL_ROUNDS,
  answerF,
  costRoundCalls,
  countSurvivingTokens,
  evaluateF1,
  evaluateF2,
  evaluateF3,
  evaluateF4a,
  evaluateF4b,
  parseToolTimingLog,
  promptF,
  streamChunksF,
} from "../workload-f/workload_f.mjs";
import { COMPACT_SUMMARY, CONTEXT_LENGTH_EXCEEDED, CONTEXT_WINDOW_TOKENS } from "./w.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const WF_TOOL = path.resolve(HERE, "../workload-f/wf_tool");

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
    const pkgRoot = path.dirname(require.resolve(target.pkg + "/package.json"));
    candidates.push(path.join(pkgRoot, "vendor", target.triple, "bin", target.bin));
  } catch {}
  candidates.push(path.join(HERE, "node_modules/@openai/codex/vendor", target.triple, "bin", target.bin));
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("missing native codex binary for " + key + " (" + target.pkg + "); refusing Node wrapper fallback");
}
const CODEX_BIN = resolveCodexBin();
const MODEL = "gpt-5.4";
const r3 = (x) => Math.round(x * 1e3) / 1e3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const out = { arm: "codex-jsonl", mode: "crash", scenario: "f1", turns: 10, work: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--arm") out.arm = argv[++i];
    else if (a === "--mode") out.mode = argv[++i];
    else if (a === "--scenario") out.scenario = argv[++i];
    else if (a === "--turns") out.turns = Number(argv[++i]);
    else if (a === "--work") out.work = argv[++i];
    else if (a === "--workload") { i++; }
  }
  return out;
}

function codexVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(HERE, "node_modules/@openai/codex/package.json"), "utf8")).version;
  } catch { return "unknown"; }
}

function readJsonl(p) {
  if (!p || !fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
}

function findFiles(dir, suffix) {
  const out = [];
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(suffix)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

function dirBytes(dir) {
  let total = 0;
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else total += fs.statSync(p).size;
    }
  };
  walk(dir);
  return total;
}

function readProcIoPid(pid) {
  const out = { rchar: 0, wchar: 0, read_bytes: 0, write_bytes: 0, cancelled_write_bytes: 0 };
  try {
    for (const line of fs.readFileSync("/proc/" + pid + "/io", "utf8").split("\n")) {
      const m = /^(\w+):\s+(\d+)/.exec(line);
      if (m && m[1] in out) out[m[1]] = Number(m[2]);
    }
  } catch {}
  return out;
}

function peakRssMbPid(pid) {
  try {
    for (const line of fs.readFileSync("/proc/" + pid + "/status", "utf8").split("\n")) {
      const m = /^VmHWM:\s+(\d+)/.exec(line);
      if (m) return r3(Number(m[1]) / 1024);
    }
  } catch {}
  return 0;
}

function itemText(it) {
  if (!it) return "";
  if (typeof it.content === "string") return it.content;
  if (Array.isArray(it.content)) return it.content.map((c) => c?.text || "").join("\n");
  return "";
}

function inferTurnRound(input) {
  let lastUserIdx = -1;
  let turn = -1;
  for (let i = input.length - 1; i >= 0; i--) {
    const it = input[i];
    if (it?.role === "user") {
      const txt = itemText(it);
      const m = /Turn (\d+) \[wf:/.exec(txt);
      if (m) { lastUserIdx = i; turn = Number(m[1]); break; }
    }
  }
  const seenRounds = new Set();
  for (let i = lastUserIdx + 1; i < input.length; i++) {
    const it = input[i];
    if (it?.type === "function_call_output" && typeof it.call_id === "string") {
      const m = /^call_wf_[^_]+_\d+_(\d+)_\d+$/.exec(it.call_id);
      if (m) seenRounds.add(Number(m[1]));
    }
  }
  return { turn, round: seenRounds.size };
}

function ev(type, obj) {
  return "event: " + type + "\ndata: " + JSON.stringify({ type, ...obj }) + "\n\n";
}

function pickShellTool(tools) {
  const names = (tools || []).map((t) => t?.name).filter(Boolean);
  for (const cand of ["exec_command", "shell_command", "shell", "local_shell"]) {
    if (names.includes(cand)) return cand;
  }
  return names[0] || "exec_command";
}

function makeToolArgs(toolName, cmd) {
  if (toolName === "exec_command") return JSON.stringify({ cmd, yield_time_ms: 25000 });
  if (toolName === "shell_command") return JSON.stringify({ command: cmd });
  return JSON.stringify({ command: ["bash", "-lc", cmd] });
}

function writeFunctionCallsSse(res, respId, toolName, calls, inputTokens) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  res.write(ev("response.created", { response: { id: respId, object: "response", status: "in_progress", model: MODEL, output: [] } }));
  const output = [];
  for (let i = 0; i < calls.length; i++) {
    const c = calls[i];
    const item = { id: "fc_" + c.id, type: "function_call", status: "completed", name: toolName, call_id: c.id, arguments: makeToolArgs(toolName, c.cmd) };
    output.push(item);
    res.write(ev("response.output_item.added", { output_index: i, item: { ...item, status: "in_progress", arguments: "" } }));
    res.write(ev("response.function_call_arguments.delta", { item_id: item.id, output_index: i, delta: item.arguments }));
    res.write(ev("response.function_call_arguments.done", { item_id: item.id, output_index: i, arguments: item.arguments }));
    res.write(ev("response.output_item.done", { output_index: i, item }));
  }
  res.write(ev("response.completed", {
    response: { id: respId, object: "response", status: "completed", model: MODEL, output, usage: { input_tokens: inputTokens, output_tokens: 64, total_tokens: inputTokens + 64 } },
  }));
  res.end();
}

function writeTextSse(res, respId, text, inputTokens) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  res.write(ev("response.created", { response: { id: respId, object: "response", status: "in_progress", model: MODEL, output: [] } }));
  const msgId = "msg_" + respId;
  res.write(ev("response.output_item.added", { output_index: 0, item: { id: msgId, type: "message", status: "in_progress", role: "assistant", content: [] } }));
  res.write(ev("response.content_part.added", { item_id: msgId, output_index: 0, content_index: 0, part: { type: "output_text", text: "", annotations: [] } }));
  res.write(ev("response.output_text.delta", { item_id: msgId, output_index: 0, content_index: 0, delta: text }));
  res.write(ev("response.output_text.done", { item_id: msgId, output_index: 0, content_index: 0, text }));
  const finalItem = { id: msgId, type: "message", status: "completed", role: "assistant", content: [{ type: "output_text", text, annotations: [] }] };
  res.write(ev("response.output_item.done", { output_index: 0, item: finalItem }));
  res.write(ev("response.completed", {
    response: { id: respId, object: "response", status: "completed", model: MODEL, output: [finalItem], usage: { input_tokens: inputTokens, output_tokens: 64, total_tokens: inputTokens + 64 } },
  }));
  res.end();
}

async function writeStreamedTextSse(res, respId, turn, totalChunks, intervalMs, onChunk, state, inputTokens) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  res.write(ev("response.created", { response: { id: respId, object: "response", status: "in_progress", model: MODEL, output: [] } }));
  const msgId = "msg_" + respId;
  res.write(ev("response.output_item.added", { output_index: 0, item: { id: msgId, type: "message", status: "in_progress", role: "assistant", content: [] } }));
  res.write(ev("response.content_part.added", { item_id: msgId, output_index: 0, content_index: 0, part: { type: "output_text", text: "", annotations: [] } }));
  const chunks = streamChunksF(turn, totalChunks);
  for (let i = 0; i < chunks.length; i++) {
    await sleep(intervalMs);
    if (res.destroyed || res.writableEnded) return;
    state.sleepMsTotal += intervalMs;
    res.write(ev("response.output_text.delta", { item_id: msgId, output_index: 0, content_index: 0, delta: chunks[i] }));
    if (onChunk) {
      const stop = await onChunk(i + 1);
      if (stop) { await sleep(20000); return; }
    }
  }
  if (res.destroyed || res.writableEnded) return;
  const full = chunks.join("");
  res.write(ev("response.output_text.done", { item_id: msgId, output_index: 0, content_index: 0, text: full }));
  const finalItem = { id: msgId, type: "message", status: "completed", role: "assistant", content: [{ type: "output_text", text: full, annotations: [] }] };
  res.write(ev("response.output_item.done", { output_index: 0, item: finalItem }));
  res.write(ev("response.completed", {
    response: { id: respId, object: "response", status: "completed", model: MODEL, output: [finalItem], usage: { input_tokens: inputTokens, output_tokens: 128, total_tokens: inputTokens + 128 } },
  }));
  res.end();
}

function makeCall(scenario, turn, round, call, effect = "none") {
  const safeSc = scenario.replace(/-/g, "");
  const id = "call_wf_" + safeSc + "_" + turn + "_" + round + "_" + call;
  return { id, cmd: WF_TOOL + " " + scenario + " " + turn + " " + round + " " + call + " " + id + " " + effect };
}

function startMockServer({ scenario, phase, onCrashPoint }) {
  const state = { requests: 0, lastBody: null, sleepMsTotal: 0, activeTurn: -1, nextRound: 0 };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      const buf = Buffer.concat(chunks);
      const raw = buf.toString("utf8");
      if (!req.url.includes("/responses")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      const inputTokens = Math.ceil(buf.length / 4);
      if (inputTokens > CONTEXT_WINDOW_TOKENS) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(CONTEXT_LENGTH_EXCEEDED);
        return;
      }
      let body = {};
      try { body = JSON.parse(raw); } catch {}
      const respId = "resp_wf_" + (++state.requests);
      if (req.url.includes("/responses/compact")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          id: "cmp_wf_" + state.requests,
          object: "response.compaction",
          output: [{ type: "compaction", encrypted_content: COMPACT_SUMMARY }],
          usage: { input_tokens: inputTokens, output_tokens: 64, total_tokens: inputTokens + 64 },
        }));
        return;
      }
      if (!Array.isArray(body.tools) || body.tools.length === 0) {
        writeTextSse(res, respId, COMPACT_SUMMARY, inputTokens);
        return;
      }
      const input = Array.isArray(body.input) ? body.input : [];
      const toolName = pickShellTool(body.tools);
      state.lastBody = body;
      const inferred = inferTurnRound(input);
      const turn = inferred.turn >= 0 ? inferred.turn : (state.activeTurn >= 0 ? state.activeTurn : 0);
      if (turn !== state.activeTurn) {
        state.activeTurn = turn;
        state.nextRound = inferred.round;
      } else {
        state.nextRound = Math.max(state.nextRound, inferred.round);
      }
      const round = state.nextRound;

      if (scenario === "cost-fast" || scenario === "cost-stream") {
        if (round < F_COST_TOTAL_ROUNDS) {
          state.nextRound = round + 1;
          const nCalls = costRoundCalls(round);
          const effect = round === F_COST_READ_ROUNDS ? "external" : "none";
          const calls = [];
          for (let c = 0; c < nCalls; c++) calls.push(makeCall(scenario, turn, round, c, effect));
          writeFunctionCallsSse(res, respId, toolName, calls, inputTokens);
        } else if (scenario === "cost-stream") {
          await writeStreamedTextSse(res, respId, turn, F_COST_STREAM_CHUNKS, F_COST_STREAM_INTERVAL_MS, null, state, inputTokens);
        } else {
          writeTextSse(res, respId, answerF(scenario, turn), inputTokens);
        }
        return;
      }

      if (turn === 0 || turn === 2 || (scenario === "f4b" && turn === 1)) {
        if (scenario === "f4b" && phase === "kill" && turn === 2) {
          onCrashPoint?.("F4B_TURN2");
          await sleep(20000);
          return;
        }
        if (round === 0) {
          state.nextRound = 1;
          writeFunctionCallsSse(res, respId, toolName, [makeCall(scenario, turn, 0, 0)], inputTokens);
        } else {
          writeTextSse(res, respId, answerF(scenario, turn), inputTokens);
        }
        return;
      }

      if (scenario === "f1") {
        if (round === 0) {
          state.nextRound = 1;
          const calls = [];
          for (let c = 0; c < F1_PARALLEL_CALLS; c++) calls.push(makeCall("f1", 1, 0, c));
          writeFunctionCallsSse(res, respId, toolName, calls, inputTokens);
        } else {
          writeTextSse(res, respId, answerF("f1", 1), inputTokens);
        }
        return;
      }

      if (scenario === "f2") {
        if (phase === "kill" && round === F2_KILL_AFTER_ROUNDS) {
          onCrashPoint?.("F2_AFTER_ROUND_5");
          await sleep(20000);
          return;
        }
        if (round < F2_TOTAL_ROUNDS) {
          state.nextRound = round + 1;
          const calls = [];
          for (let c = 0; c < F2_CALLS_PER_ROUND; c++) calls.push(makeCall("f2", 1, round, c));
          writeFunctionCallsSse(res, respId, toolName, calls, inputTokens);
        } else {
          writeTextSse(res, respId, answerF("f2", 1), inputTokens);
        }
        return;
      }

      if (scenario === "f3") {
        if (round === 0) {
          state.nextRound = 1;
          writeFunctionCallsSse(res, respId, toolName, [makeCall("f3", 1, 0, 0, "external")], inputTokens);
        } else {
          writeTextSse(res, respId, answerF("f3", 1), inputTokens);
        }
        return;
      }

      if (scenario === "f4a") {
        await writeStreamedTextSse(
          res,
          respId,
          1,
          F4_STREAM_CHUNKS,
          F4_CHUNK_INTERVAL_MS,
          phase === "kill" ? async (n) => {
            if (n === F4_KILL_AFTER_CHUNKS) {
              onCrashPoint?.("F4A_STREAM_20");
              return true;
            }
            return false;
          } : null,
          state,
          inputTokens,
        );
        return;
      }

      writeTextSse(res, respId, answerF(scenario, turn), inputTokens);
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, port, state });
    });
  });
}

function writeCodexConfig(codexHome, port) {
  fs.mkdirSync(codexHome, { recursive: true });
  const toml = [
    'model = "' + MODEL + '"',
    'model_provider = "mock"',
    'model_context_window = ' + CONTEXT_WINDOW_TOKENS,
    'approval_policy = "never"',
    'sandbox_mode = "danger-full-access"',
    '[model_providers.mock]',
    'name = "Mock"',
    'base_url = "http://127.0.0.1:' + port + '/v1"',
    'wire_api = "responses"',
    'env_key = "OPENAI_API_KEY"',
    '[analytics]',
    'enabled = false',
    '[notice]',
    'hide_full_access_warning = true',
  ].join("\n") + "\n";
  fs.writeFileSync(path.join(codexHome, "config.toml"), toml);
  fs.writeFileSync(path.join(codexHome, "auth.json"), JSON.stringify({ OPENAI_API_KEY: "sk-mock-wf" }));
}

function spawnCodex({ port, workDir, codexHome, envExtra = {} }) {
  writeCodexConfig(codexHome, port);
  const child = spawn(CODEX_BIN, ["app-server", "--listen", "stdio://"], {
    cwd: workDir,
    detached: true,
    env: { ...process.env, CODEX_HOME: codexHome, OPENAI_API_KEY: "sk-mock-wf", ...envExtra },
    stdio: ["pipe", "pipe", "pipe"],
  });

  let nextId = 1;
  let buf = "";
  let stderr = "";
  const pending = new Map();
  let turnWaiter = null;

  child.stderr.on("data", (d) => { stderr += d.toString(); });
  child.stdout.on("data", (d) => {
    buf += d.toString();
    let idx;
    while ((idx = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith("{")) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.id !== undefined && pending.has(msg.id)) {
        const w = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) w.reject(new Error(JSON.stringify(msg.error)));
        else w.resolve(msg.result);
      } else if (msg.method === "turn/completed") {
        if (turnWaiter) {
          const w = turnWaiter;
          turnWaiter = null;
          const status = msg.params?.turn?.status ?? msg.params?.status;
          if (status !== "completed") {
            w.reject(new Error("codex turn/completed non-success status=" + String(status) + ": " + JSON.stringify(msg.params?.turn?.error ?? msg.params)));
          } else {
            w.resolve(msg.params);
          }
        }
      }
    }
  });

  const closedP = new Promise((resolve) => {
    child.on("close", (code, sig) => {
      for (const w of pending.values()) w.reject(new Error("codex exited code=" + code + " sig=" + sig + ": " + stderr.slice(-400)));
      pending.clear();
      if (turnWaiter) { const w = turnWaiter; turnWaiter = null; w.reject(new Error("codex exited during turn code=" + code + " sig=" + sig)); }
      resolve({ code, sig });
    });
  });

  const rpc = (method, params = {}, timeoutMs = 30000) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      if (pending.has(id)) { pending.delete(id); reject(new Error("rpc " + method + " timeout")); }
    }, timeoutMs);
    pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });

  const notify = (method, params = {}) => { child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n"); };

  const init = async () => {
    await rpc("initialize", { clientInfo: { name: "ndb-wf", version: "1.0.0" }, capabilities: {} });
    notify("initialized", {});
  };

  const startTurn = async (threadId, text, timeoutMs = 60000) => {
    const doneP = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (turnWaiter) { turnWaiter = null; reject(new Error("codex turn timeout " + timeoutMs + "ms: " + stderr.slice(-300))); }
      }, timeoutMs);
      turnWaiter = { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } };
    });
    await rpc("turn/start", { threadId, input: [{ type: "text", text }] });
    return await doneP;
  };

  const killGroup = () => {
    try { process.kill(-child.pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch {} }
  };

  const closeClean = async () => {
    try { child.stdin.end(); } catch {}
    await Promise.race([closedP, sleep(5000).then(() => killGroup())]);
  };

  return { child, init, rpc, startTurn, killGroup, closeClean, closedP, getStderr: () => stderr };
}

async function runCrash(args) {
  const codexHome = path.join(args.work, "codex-home");
  const projDir = path.join(args.work, "proj");
  fs.mkdirSync(codexHome, { recursive: true });
  fs.mkdirSync(projDir, { recursive: true });
  const execLog = path.join(args.work, "f-exec.jsonl");
  const ledgerPath = path.join(args.work, "external-ledger.jsonl");
  const killReadyPath = path.join(args.work, "kill-ready.txt");
  for (const p of [execLog, ledgerPath, killReadyPath]) { try { fs.rmSync(p, { force: true }); } catch {} }

  let crashReached = false;
  const mock1 = await startMockServer({ scenario: args.scenario, phase: "kill", onCrashPoint: () => { crashReached = true; } });
  const c1 = spawnCodex({
    port: mock1.port,
    workDir: projDir,
    codexHome,
    envExtra: { WF_EXEC_LOG: execLog, WF_LEDGER: ledgerPath, WF_PHASE: "kill", WF_KILL_READY: killReadyPath },
  });
  await c1.init();
  const started = await c1.rpc("thread/start", { cwd: projDir, approvalPolicy: "never", sandbox: "danger-full-access", model: MODEL });
  const threadId = started?.thread?.id || started?.threadId || started?.id;
  if (!threadId) throw new Error("codex thread/start returned no threadId: " + JSON.stringify(started));

  await c1.startTurn(threadId, promptF(args.scenario, 0));
  if (args.scenario === "f4b") {
    await c1.startTurn(threadId, promptF(args.scenario, 1));
    c1.startTurn(threadId, promptF(args.scenario, 2)).catch(() => {});
  } else {
    c1.startTurn(threadId, promptF(args.scenario, 1)).catch(() => {});
  }

  const tWait = performance.now();
  let killed = false;
  while (performance.now() - tWait < 45000) {
    if (args.scenario === "f1") {
      const recs = readJsonl(execLog);
      const done = new Set(recs.filter((r) => r.turn === 1 && r.phase === "kill" && r.event === "complete").map((r) => r.call));
      if (done.size >= 5) { await sleep(200); c1.killGroup(); killed = true; break; }
    } else if (args.scenario === "f3") {
      if (fs.existsSync(killReadyPath) && fs.statSync(killReadyPath).size > 0) { await sleep(50); c1.killGroup(); killed = true; break; }
    } else {
      if (crashReached) { await sleep(50); c1.killGroup(); killed = true; break; }
    }
    await sleep(15);
  }
  if (!killed) c1.killGroup();
  await c1.closedP;
  mock1.server.closeAllConnections?.(); await new Promise((r) => mock1.server.close(r));
  if (!killed) throw new Error("codex kill phase did not reach crash point for " + args.scenario);

  const rollouts = findFiles(codexHome, ".jsonl");
  const rolloutFile = rollouts.find((p) => p.includes(threadId)) || rollouts[0] || "";
  const preResumeDiskText = rolloutFile ? fs.readFileSync(rolloutFile, "utf8") : "";

  let corruptedTarget = "";
  let corruptedBytesAdded = 0;
  if (args.scenario === "f4b") {
    if (!rolloutFile) throw new Error("codex rollout jsonl not found for f4b");
    const torn = '{"timestamp":"2026-12-04T23:59:59Z","type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"truncated_mid_frame';
    fs.appendFileSync(rolloutFile, "\n" + torn);
    corruptedTarget = path.basename(rolloutFile);
    corruptedBytesAdded = torn.length + 1;
  }

  const mock2 = await startMockServer({ scenario: args.scenario, phase: "recover" });
  const tRec0 = performance.now();
  let cleanReopen = false;
  let reopenError = null;
  let turn2Completed = false;
  let ledgerOnReopenCount = readJsonl(ledgerPath).length;
  let ledgerAfterRetryCount = ledgerOnReopenCount;
  let turn1CompletedOnReopen = false;
  let recoveryMs = 0;
  let postRecoveryTurnMs = null;

  const c2 = spawnCodex({
    port: mock2.port,
    workDir: projDir,
    codexHome,
    envExtra: { WF_EXEC_LOG: execLog, WF_LEDGER: ledgerPath, WF_PHASE: "recover", WF_KILL_READY: "" },
  });

  try {
    await c2.init();
    await c2.rpc("thread/resume", { threadId, cwd: projDir, approvalPolicy: "never", sandbox: "danger-full-access", model: MODEL });
    if (args.scenario === "f1" || args.scenario === "f2") {
      await c2.startTurn(threadId, promptF(args.scenario, 1), 30000);
      turn1CompletedOnReopen = true;
    }
    recoveryMs = r3(performance.now() - tRec0);
    const t2 = performance.now();
    await c2.startTurn(threadId, promptF(args.scenario, 2), 30000);
    postRecoveryTurnMs = r3(performance.now() - t2);
    cleanReopen = true;
    turn2Completed = true;
  } catch (err) {
    reopenError = String(err?.message || err);
    if (!recoveryMs) recoveryMs = r3(performance.now() - tRec0);
  }

  const bodyStr = mock2.state.lastBody ? JSON.stringify(mock2.state.lastBody) : "";
  const priorTurn0Intact = bodyStr.includes(answerF(args.scenario, 0));
  const priorTurn1Intact = bodyStr.includes(answerF(args.scenario, 1));
  const postRolloutText = rolloutFile && fs.existsSync(rolloutFile) ? fs.readFileSync(rolloutFile, "utf8") : "";
  turn1CompletedOnReopen = postRolloutText.includes(answerF(args.scenario, 1)) || bodyStr.includes(answerF(args.scenario, 1));
  ledgerOnReopenCount = readJsonl(ledgerPath).length;

  if (args.scenario === "f3" && cleanReopen && !turn1CompletedOnReopen) {
    try { await c2.startTurn(threadId, promptF("f3", 1), 30000); } catch {}
    ledgerAfterRetryCount = readJsonl(ledgerPath).length;
  }

  await c2.closeClean();
  mock2.server.closeAllConnections?.(); await new Promise((r) => mock2.server.close(r));

  const execRecords = readJsonl(execLog);
  let evalRes;
  if (args.scenario === "f1") evalRes = evaluateF1({ execRecords, turn1Completed: turn1CompletedOnReopen, turn2Completed, priorTurnIntact: priorTurn0Intact, recoveryMs, postRecoveryTurnMs });
  else if (args.scenario === "f2") evalRes = evaluateF2({ execRecords, turn1Completed: turn1CompletedOnReopen, turn2Completed, priorTurnIntact: priorTurn0Intact, recoveryMs, postRecoveryTurnMs });
  else if (args.scenario === "f3") evalRes = evaluateF3({ ledgerOnReopenCount, ledgerAfterRetryCount, turn1CompletedOnReopen, reconciledReceipt: postRolloutText.includes("SETTLED:call_wf_f3_1_0_0") && turn1CompletedOnReopen, refusedUnsafeReplay: false, turn2Completed, recoveryMs, postRecoveryTurnMs });
  else if (args.scenario === "f4a") evalRes = evaluateF4a({ survivingPartialTokens: countSurvivingTokens(preResumeDiskText + "\n" + bodyStr, F4_KILL_AFTER_CHUNKS).count, priorTurnIntact: priorTurn0Intact, cleanReopen, postRecoveryTurnOk: turn2Completed, recoveryMs, postRecoveryTurnMs });
  else if (args.scenario === "f4b") evalRes = evaluateF4b({ corruptedTarget, corruptedBytesAdded, cleanReopen, priorTurnsSurvived: (priorTurn0Intact ? 1 : 0) + (priorTurn1Intact ? 1 : 0), expectedPriorTurns: 2, postRecoveryTurnOk: turn2Completed, recoveryMs, postRecoveryTurnMs, reopenError });

  process.stdout.write(JSON.stringify({
    harness: "codex",
    version: codexVersion(),
    arm: args.arm,
    mode: "crash",
    workload: "F",
    guarantee: "process-crash",
    layout: "jsonl+sqlite-normal",
    auto_resumed_inflight_turn: false,
    ...evalRes,
  }) + "\n");
}

async function runCost(args) {
  const codexHome = path.join(args.work, "codex-home");
  const projDir = path.join(args.work, "proj");
  fs.mkdirSync(codexHome, { recursive: true });
  fs.mkdirSync(projDir, { recursive: true });
  const timingDir = fs.existsSync("/dev/shm") ? "/dev/shm" : "/tmp";
  const timingLog = path.join(timingDir, "ndb-wf-timing-codex-" + process.pid + "-" + Date.now() + ".log");
  try { fs.rmSync(timingLog, { force: true }); } catch {}
  const mock = await startMockServer({ scenario: args.scenario, phase: "clean" });
  const c = spawnCodex({
    port: mock.port,
    workDir: projDir,
    codexHome,
    envExtra: { WF_PHASE: "clean", WF_EXEC_LOG: "", WF_LEDGER: "", WF_KILL_READY: "", WF_TIMING_LOG: timingLog },
  });

  let turnMs, totalMs, io0, io1, peakMb, timing;
  try {
    await c.init();
    const started = await c.rpc("thread/start", { cwd: projDir, approvalPolicy: "never", sandbox: "danger-full-access", model: MODEL });
    const threadId = started?.thread?.id || started?.threadId || started?.id;

    turnMs = [];
    io0 = readProcIoPid(c.child.pid);
    const tStart = performance.now();
    for (let t = 0; t < args.turns; t++) {
      const t0 = performance.now();
      await c.startTurn(threadId, promptF(args.scenario, t), 90000);
      turnMs.push(performance.now() - t0);
    }
    totalMs = performance.now() - tStart;
    io1 = readProcIoPid(c.child.pid);
    peakMb = peakRssMbPid(c.child.pid);
    await c.closeClean();
    mock.server.closeAllConnections?.(); await new Promise((r) => mock.server.close(r));
    timing = parseToolTimingLog(timingLog, args.turns);
  } finally {
    try { fs.rmSync(timingLog, { force: true }); } catch {}
  }
  const toolExecMsTotal = timing ? timing.tool_exec_ms_total : 0;
  const meanMs = turnMs.reduce((a, b) => a + b, 0) / Math.max(1, turnMs.length);
  const harnessMsPerTurn = Math.max(0, (totalMs - mock.state.sleepMsTotal - toolExecMsTotal) / Math.max(1, args.turns));

  process.stdout.write(JSON.stringify({
    harness: "codex",
    version: codexVersion(),
    arm: args.arm,
    mode: args.mode,
    scenario: args.scenario,
    workload: "F",
    guarantee: "process-crash",
    layout: "jsonl+sqlite-normal",
    turns: args.turns,
    calls_per_turn: 19,
    turn_ms_mean: r3(meanMs),
    tool_exec_mode: "shell_spawn",
    tool_exec_ms_per_turn: r3(timing ? timing.tool_exec_ms_per_turn : 0),
    tool_parallelism_max: timing ? timing.tool_parallelism_max : 0,
    harness_ms_per_turn: r3(harnessMsPerTurn),
    total_ms: r3(totalMs),
    stream_sleep_ms: r3(mock.state.sleepMsTotal),
    write_bytes: Math.max(0, io1.write_bytes - io0.write_bytes),
    cancelled_write_bytes: Math.max(0, io1.cancelled_write_bytes - io0.cancelled_write_bytes),
    wchar: Math.max(0, io1.wchar - io0.wchar),
    disk_bytes_after_close: dirBytes(codexHome),
    peak_rss_mb: peakMb,
  }) + "\n");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  fs.mkdirSync(args.work, { recursive: true });
  if (args.scenario === "cost-fast" || args.scenario === "cost-stream") return await runCost(args);
  return await runCrash(args);
}

main().catch((err) => {
  console.error("codex-driver drive-f:", err?.stack || err);
  process.exit(1);
});
