// Workload F (Failure, Crash-Recovery & Parallel Tool-Call Tradeoffs) driver for Claude Code (@anthropic-ai/claude-code).
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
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
import { COMPACT_SUMMARY, CONTEXT_WINDOW_TOKENS } from "./w.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WF_TOOL = path.resolve(HERE, "../workload-f/wf_tool");
const CLAUDE_BIN = path.join(HERE, "node_modules", ".bin", "claude");
const MODEL = "claude-sonnet-4-6";
const r3 = (x) => Math.round(x * 1e3) / 1e3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const out = { arm: "claude-code-jsonl", mode: "crash", scenario: "f1", turns: 10, work: "" };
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

function claudeVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(HERE, "node_modules/@anthropic-ai/claude-code/package.json"), "utf8")).version;
  } catch { return "unknown"; }
}

function readJsonl(p) {
  if (!p || !fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
}

function findJsonlFiles(dir) {
  const out = [];
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".jsonl")) out.push(p);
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

function userTextOf(msg) {
  if (!msg) return "";
  if (typeof msg.content === "string") return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content.filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n");
  }
  return "";
}

function isCompactRequest(body) {
  if (!Array.isArray(body.tools) || body.tools.length === 0) return true;
  const msgs = Array.isArray(body.messages) ? body.messages : [];
  const last = msgs[msgs.length - 1];
  if (!last || last.role !== "user") return false;
  return userTextOf(last).includes("Your task is to create a detailed summary of the conversation so far");
}

function inferTurnRound(messages, fallback) {
  let lastUserIdx = -1;
  let turn = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === "user") {
      const m = /Turn (\d+) \[wf:/.exec(userTextOf(messages[i]));
      if (m) {
        lastUserIdx = i;
        turn = Number(m[1]);
        break;
      }
    }
  }
  if (lastUserIdx >= 0) {
    let round = 0;
    for (let i = lastUserIdx + 1; i < messages.length; i++) {
      if (messages[i]?.role === "assistant") round++;
    }
    return { turn, round };
  }
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg?.role === "user" && Array.isArray(msg.content)) {
      for (let j = msg.content.length - 1; j >= 0; j--) {
        const b = msg.content[j];
        if (b?.type === "tool_result" && typeof b.tool_use_id === "string") {
          const mt = /^toolu_wf_[a-z0-9]+_(\d+)_(\d+)_\d+$/.exec(b.tool_use_id);
          if (mt) return { turn: Number(mt[1]), round: Number(mt[2]) + 1 };
        }
      }
    }
  }
  return fallback;
}

function sseEv(evName, data) {
  return "event: " + evName + "\ndata: " + JSON.stringify(data) + "\n\n";
}

function writeToolCallsSse(res, model, msgId, calls, inputTokens) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  res.write(sseEv("message_start", {
    type: "message_start",
    message: { id: msgId, type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: 1 } },
  }));
  for (let i = 0; i < calls.length; i++) {
    const c = calls[i];
    res.write(sseEv("content_block_start", { type: "content_block_start", index: i, content_block: { type: "tool_use", id: c.id, name: "Bash", input: {} } }));
    res.write(sseEv("content_block_delta", { type: "content_block_delta", index: i, delta: { type: "input_json_delta", partial_json: JSON.stringify({ command: c.cmd, description: c.desc }) } }));
    res.write(sseEv("content_block_stop", { type: "content_block_stop", index: i }));
  }
  res.write(sseEv("message_delta", { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 64 } }));
  res.write(sseEv("message_stop", { type: "message_stop" }));
  res.end();
}

function writeTextSse(res, model, msgId, text, inputTokens) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  res.write(sseEv("message_start", {
    type: "message_start",
    message: { id: msgId, type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: 1 } },
  }));
  res.write(sseEv("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }));
  res.write(sseEv("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }));
  res.write(sseEv("content_block_stop", { type: "content_block_stop", index: 0 }));
  res.write(sseEv("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 64 } }));
  res.write(sseEv("message_stop", { type: "message_stop" }));
  res.end();
}

async function writeStreamedTextSse(res, model, msgId, turn, totalChunks, intervalMs, onChunk, state, inputTokens) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  res.write(sseEv("message_start", {
    type: "message_start",
    message: { id: msgId, type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: 1 } },
  }));
  res.write(sseEv("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }));
  const chunks = streamChunksF(turn, totalChunks);
  for (let i = 0; i < chunks.length; i++) {
    await sleep(intervalMs);
    if (res.destroyed || res.writableEnded) return;
    state.sleepMsTotal += intervalMs;
    res.write(sseEv("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: chunks[i] } }));
    if (onChunk) {
      const stop = await onChunk(i + 1);
      if (stop) {
        await sleep(20000);
        return;
      }
    }
  }
  if (res.destroyed || res.writableEnded) return;
  res.write(sseEv("content_block_stop", { type: "content_block_stop", index: 0 }));
  res.write(sseEv("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 128 } }));
  res.write(sseEv("message_stop", { type: "message_stop" }));
  res.end();
}

function makeBashCall(scenario, turn, round, call, effect = "none") {
  const id = "toolu_wf_" + scenario.replace(/-/g, "") + "_" + turn + "_" + round + "_" + call;
  return {
    id,
    cmd: WF_TOOL + " " + scenario + " " + turn + " " + round + " " + call + " " + id + " " + effect,
    desc: scenario + " t=" + turn + " r=" + round + " c=" + call,
  };
}

function startMockServer({ scenario, phase, onCrashPoint }) {
  const state = { requests: 0, compactions: 0, lastBody: null, sleepMsTotal: 0, fallback: { turn: 0, round: 0 }, seenWf: false };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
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
        res.end(JSON.stringify({ ok: true }));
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
      let body = {};
      try { body = JSON.parse(rawBuf.toString("utf8")); } catch {}
      const compact = isCompactRequest(body);
      if (!body.stream) {
        if (compact) state.compactions++;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          id: "msg_wf_aux_" + Date.now(),
          type: "message",
          role: "assistant",
          content: [{ type: "text", text: compact ? "<summary>" + COMPACT_SUMMARY + "</summary>" : "ok" }],
          model: body.model || MODEL,
          stop_reason: "end_turn",
          usage: { input_tokens: inputTokens, output_tokens: 5 },
        }));
        return;
      }
      if (compact) {
        state.compactions++;
        writeTextSse(res, body.model || MODEL, "msg_wf_c_" + state.compactions, "<summary>" + COMPACT_SUMMARY + "</summary>", inputTokens);
        return;
      }
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const hasWfPrompt = state.seenWf || messages.some((m) => /\[wf:/.test(userTextOf(m)));
      const msgId = "msg_wf_" + (++state.requests);
      if (!hasWfPrompt) {
        writeTextSse(res, body.model || MODEL, msgId, "ok", inputTokens);
        return;
      }
      state.seenWf = true;
      state.lastBody = body;
      const { turn, round } = inferTurnRound(messages, state.fallback);

      if (scenario === "cost-fast" || scenario === "cost-stream") {
        if (round < F_COST_TOTAL_ROUNDS) {
          state.fallback = { turn, round: round + 1 };
          const nCalls = costRoundCalls(round);
          const effect = round === F_COST_READ_ROUNDS ? "external" : "none";
          const calls = [];
          for (let c = 0; c < nCalls; c++) calls.push(makeBashCall(scenario, turn, round, c, effect));
          writeToolCallsSse(res, body.model || MODEL, msgId, calls, inputTokens);
        } else if (scenario === "cost-stream") {
          state.fallback = { turn: turn + 1, round: 0 };
          await writeStreamedTextSse(res, body.model || MODEL, msgId, turn, F_COST_STREAM_CHUNKS, F_COST_STREAM_INTERVAL_MS, null, state, inputTokens);
        } else {
          state.fallback = { turn: turn + 1, round: 0 };
          writeTextSse(res, body.model || MODEL, msgId, answerF(scenario, turn), inputTokens);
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
          state.fallback = { turn, round: 1 };
          writeToolCallsSse(res, body.model || MODEL, msgId, [makeBashCall(scenario, turn, 0, 0)], inputTokens);
        } else {
          state.fallback = { turn: turn + 1, round: 0 };
          writeTextSse(res, body.model || MODEL, msgId, answerF(scenario, turn), inputTokens);
        }
        return;
      }

      if (scenario === "f1") {
        if (round === 0) {
          state.fallback = { turn: 1, round: 1 };
          const calls = [];
          for (let c = 0; c < F1_PARALLEL_CALLS; c++) calls.push(makeBashCall("f1", 1, 0, c));
          writeToolCallsSse(res, body.model || MODEL, msgId, calls, inputTokens);
        } else {
          state.fallback = { turn: 2, round: 0 };
          writeTextSse(res, body.model || MODEL, msgId, answerF("f1", 1), inputTokens);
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
          state.fallback = { turn: 1, round: round + 1 };
          const calls = [];
          for (let c = 0; c < F2_CALLS_PER_ROUND; c++) calls.push(makeBashCall("f2", 1, round, c));
          writeToolCallsSse(res, body.model || MODEL, msgId, calls, inputTokens);
        } else {
          state.fallback = { turn: 2, round: 0 };
          writeTextSse(res, body.model || MODEL, msgId, answerF("f2", 1), inputTokens);
        }
        return;
      }

      if (scenario === "f3") {
        if (round === 0) {
          state.fallback = { turn: 1, round: 1 };
          writeToolCallsSse(res, body.model || MODEL, msgId, [makeBashCall("f3", 1, 0, 0, "external")], inputTokens);
        } else {
          state.fallback = { turn: 2, round: 0 };
          writeTextSse(res, body.model || MODEL, msgId, answerF("f3", 1), inputTokens);
        }
        return;
      }

      if (scenario === "f4a") {
        state.fallback = { turn: 2, round: 0 };
        await writeStreamedTextSse(
          res,
          body.model || MODEL,
          msgId,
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

      state.fallback = { turn: turn + 1, round: 0 };
      writeTextSse(res, body.model || MODEL, msgId, answerF(scenario, turn), inputTokens);
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, port, state });
    });
  });
}

function spawnClaude({ port, workDir, homeDir, resumeId, envExtra = {} }) {
  const cliArgs = [
    "--print",
    "--input-format", "stream-json",
    "--output-format", "stream-json",
    "--verbose",
    "--model", MODEL,
    "--dangerously-skip-permissions",
    "--tools", "Bash",
    "--no-chrome",
    "--disable-slash-commands",
    "--strict-mcp-config",
    "--mcp-config", JSON.stringify({ mcpServers: {} }),
    "--setting-sources", "local",
  ];
  if (resumeId) cliArgs.push("--resume", resumeId);

  const env = {
    ...process.env,
    HOME: homeDir,
    XDG_CONFIG_HOME: path.join(homeDir, ".config"),
    XDG_DATA_HOME: path.join(homeDir, ".local/share"),
    XDG_CACHE_HOME: path.join(homeDir, ".cache"),
    ANTHROPIC_BASE_URL: "http://127.0.0.1:" + port,
    ANTHROPIC_API_KEY: "sk-ant-mock-wf",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_AUTOUPDATER: "1",
    DISABLE_TELEMETRY: "1",
    DISABLE_ERROR_REPORTING: "1",
    CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY: "1",
    ...envExtra,
  };

  const child = spawn(CLAUDE_BIN, cliArgs, {
    cwd: workDir,
    env,
    detached: true,
    stdio: ["pipe", "pipe", "pipe"],
  });

  let buf = "";
  let stderr = "";
  let sessionId = resumeId || null;
  let resultWaiter = null;
  let initMs = null;

  child.stderr.on("data", (d) => { stderr += d.toString(); });
  child.stdout.on("data", (d) => {
    buf += d.toString();
    let idx;
    while ((idx = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith("{")) continue;
      let ev;
      try { ev = JSON.parse(line); } catch { continue; }
      if (ev.session_id && !sessionId) sessionId = ev.session_id;
      if (ev.type === "system" && ev.subtype === "init" && initMs === null) initMs = performance.now();
      if (ev.type === "result") {
        if (resultWaiter) {
          const w = resultWaiter;
          resultWaiter = null;
          w.resolve(ev);
        }
      }
    }
  });

  const closedP = new Promise((resolve) => {
    child.on("close", (code, sig) => {
      if (resultWaiter) {
        const w = resultWaiter;
        resultWaiter = null;
        w.reject(new Error("claude exited code=" + code + " sig=" + sig + ": " + stderr.slice(-400)));
      }
      resolve({ code, sig });
    });
  });

  const sendTurn = (text, timeoutMs = 60000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (resultWaiter) {
        resultWaiter = null;
        reject(new Error("turn timeout after " + timeoutMs + "ms: " + stderr.slice(-300)));
      }
    }, timeoutMs);
    resultWaiter = {
      resolve: (ev) => { clearTimeout(timer); resolve(ev); },
      reject: (err) => { clearTimeout(timer); reject(err); },
    };
    child.stdin.write(JSON.stringify({ type: "user", message: { role: "user", content: text } }) + "\n");
  });

  const killGroup = () => {
    try { process.kill(-child.pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch {} }
  };

  const closeClean = async () => {
    try { child.stdin.end(); } catch {}
    await Promise.race([closedP, sleep(5000).then(() => killGroup())]);
  };

  return { child, sendTurn, killGroup, closeClean, closedP, getSessionId: () => sessionId, getInitMs: () => initMs, getStderr: () => stderr };
}

function isClaudeTurnOk(ev) {
  return Boolean(ev && !ev.is_error && (!ev.subtype || ev.subtype === "success"));
}

function assertClaudeTurnOk(ev, label) {
  if (!isClaudeTurnOk(ev)) throw new Error("claude " + label + " failed: " + JSON.stringify(ev));
}

async function runCrash(args) {
  const homeDir = path.join(args.work, "home");
  const projDir = path.join(args.work, "proj");
  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(projDir, { recursive: true });
  const execLog = path.join(args.work, "f-exec.jsonl");
  const ledgerPath = path.join(args.work, "external-ledger.jsonl");
  const killReadyPath = path.join(args.work, "kill-ready.txt");
  for (const p of [execLog, ledgerPath, killReadyPath]) { try { fs.rmSync(p, { force: true }); } catch {} }

  let crashReached = false;
  const mock1 = await startMockServer({ scenario: args.scenario, phase: "kill", onCrashPoint: () => { crashReached = true; } });
  const c1 = spawnClaude({
    port: mock1.port,
    workDir: projDir,
    homeDir,
    envExtra: { WF_EXEC_LOG: execLog, WF_LEDGER: ledgerPath, WF_PHASE: "kill", WF_KILL_READY: killReadyPath },
  });

  assertClaudeTurnOk(await c1.sendTurn(promptF(args.scenario, 0)), "kill turn 0");
  const sid = c1.getSessionId();
  if (!sid) throw new Error("claude did not emit session_id on turn 0");

  if (args.scenario === "f4b") {
    assertClaudeTurnOk(await c1.sendTurn(promptF(args.scenario, 1)), "kill turn 1");
    c1.sendTurn(promptF(args.scenario, 2)).catch(() => {});
  } else {
    c1.sendTurn(promptF(args.scenario, 1)).catch(() => {});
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
  if (!killed) throw new Error("claude-code kill phase did not reach crash point for " + args.scenario);

  const jsonls = findJsonlFiles(path.join(homeDir, ".claude"));
  const sessionJsonl = jsonls.find((p) => p.includes(sid)) || jsonls[0] || "";
  const preResumeDiskText = sessionJsonl ? fs.readFileSync(sessionJsonl, "utf8") : "";

  let corruptedTarget = "";
  let corruptedBytesAdded = 0;
  if (args.scenario === "f4b") {
    if (!sessionJsonl) throw new Error("claude-code session jsonl not found for f4b");
    const torn = '{"type":"assistant","uuid":"torn-tail-wf","message":{"role":"assistant","content":[{"type":"text","text":"truncated_mid_frame';
    fs.appendFileSync(sessionJsonl, "\n" + torn);
    corruptedTarget = path.basename(sessionJsonl);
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

  const c2 = spawnClaude({
    port: mock2.port,
    workDir: projDir,
    homeDir,
    resumeId: sid,
    envExtra: { WF_EXEC_LOG: execLog, WF_LEDGER: ledgerPath, WF_PHASE: "recover", WF_KILL_READY: "" },
  });

  try {
    if (args.scenario === "f1" || args.scenario === "f2") {
      const r1 = await c2.sendTurn(promptF(args.scenario, 1), 30000);
      assertClaudeTurnOk(r1, "recover turn 1");
      turn1CompletedOnReopen = true;
      recoveryMs = r3(performance.now() - tRec0);
      const t2 = performance.now();
      const r2 = await c2.sendTurn(promptF(args.scenario, 2), 30000);
      assertClaudeTurnOk(r2, "recover turn 2");
      postRecoveryTurnMs = r3(performance.now() - t2);
    } else {
      const r2 = await c2.sendTurn(promptF(args.scenario, 2), 30000);
      const tEnd = performance.now();
      assertClaudeTurnOk(r2, "recover turn 2");
      const tInit = c2.getInitMs();
      recoveryMs = r3((tInit !== null ? tInit : tEnd) - tRec0);
      postRecoveryTurnMs = r3(tInit !== null ? Math.max(0, tEnd - tInit) : 0);
    }
    cleanReopen = true;
    turn2Completed = true;
  } catch (err) {
    reopenError = String(err?.message || err);
    if (!recoveryMs) recoveryMs = r3(performance.now() - tRec0);
  }

  const bodyStr = mock2.state.lastBody ? JSON.stringify(mock2.state.lastBody) : "";
  const priorTurn0Intact = bodyStr.includes(answerF(args.scenario, 0));
  const priorTurn1Intact = bodyStr.includes(answerF(args.scenario, 1));
  const postJsonlText = sessionJsonl && fs.existsSync(sessionJsonl) ? fs.readFileSync(sessionJsonl, "utf8") : "";
  turn1CompletedOnReopen = postJsonlText.includes(answerF(args.scenario, 1)) || bodyStr.includes(answerF(args.scenario, 1));
  ledgerOnReopenCount = readJsonl(ledgerPath).length;

  if (args.scenario === "f3" && cleanReopen && !turn1CompletedOnReopen) {
    try { await c2.sendTurn(promptF("f3", 1), 30000); } catch {}
    ledgerAfterRetryCount = readJsonl(ledgerPath).length;
  }

  await c2.closeClean();
  mock2.server.closeAllConnections?.(); await new Promise((r) => mock2.server.close(r));

  const execRecords = readJsonl(execLog);
  let evalRes;
  if (args.scenario === "f1") evalRes = evaluateF1({ execRecords, turn1Completed: turn1CompletedOnReopen, turn2Completed, priorTurnIntact: priorTurn0Intact, recoveryMs, postRecoveryTurnMs });
  else if (args.scenario === "f2") evalRes = evaluateF2({ execRecords, turn1Completed: turn1CompletedOnReopen, turn2Completed, priorTurnIntact: priorTurn0Intact, recoveryMs, postRecoveryTurnMs });
  else if (args.scenario === "f3") evalRes = evaluateF3({ ledgerOnReopenCount, ledgerAfterRetryCount, turn1CompletedOnReopen, reconciledReceipt: postJsonlText.includes("SETTLED:toolu_wf_f3_1_0_0") && turn1CompletedOnReopen, refusedUnsafeReplay: false, turn2Completed, recoveryMs, postRecoveryTurnMs });
  else if (args.scenario === "f4a") evalRes = evaluateF4a({ survivingPartialTokens: countSurvivingTokens(preResumeDiskText + "\n" + bodyStr, F4_KILL_AFTER_CHUNKS).count, priorTurnIntact: priorTurn0Intact, cleanReopen, postRecoveryTurnOk: turn2Completed, recoveryMs, postRecoveryTurnMs });
  else if (args.scenario === "f4b") evalRes = evaluateF4b({ corruptedTarget, corruptedBytesAdded, cleanReopen, priorTurnsSurvived: (priorTurn0Intact ? 1 : 0) + (priorTurn1Intact ? 1 : 0), expectedPriorTurns: 2, postRecoveryTurnOk: turn2Completed, recoveryMs, postRecoveryTurnMs, reopenError });

  process.stdout.write(JSON.stringify({
    harness: "claude-code",
    version: claudeVersion(),
    arm: args.arm,
    mode: "crash",
    workload: "F",
    guarantee: "none",
    layout: "jsonl-async",
    auto_resumed_inflight_turn: false,
    ...evalRes,
  }) + "\n");
}

async function runCost(args) {
  const homeDir = path.join(args.work, "home");
  const projDir = path.join(args.work, "proj");
  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(projDir, { recursive: true });
  const timingDir = fs.existsSync("/dev/shm") ? "/dev/shm" : "/tmp";
  const timingLog = path.join(timingDir, "ndb-wf-timing-claude-" + process.pid + "-" + Date.now() + ".log");
  try { fs.rmSync(timingLog, { force: true }); } catch {}
  const mock = await startMockServer({ scenario: args.scenario, phase: "clean" });
  const c = spawnClaude({
    port: mock.port,
    workDir: projDir,
    homeDir,
    envExtra: { WF_PHASE: "clean", WF_EXEC_LOG: "", WF_LEDGER: "", WF_KILL_READY: "", WF_TIMING_LOG: timingLog },
  });

  let turnMs, totalMs, io0, io1, peakMb, timing;
  try {
    turnMs = [];
    io0 = readProcIoPid(c.child.pid);
    const tStart = performance.now();
    for (let t = 0; t < args.turns; t++) {
      const t0 = performance.now();
      const res = await c.sendTurn(promptF(args.scenario, t), 90000);
      assertClaudeTurnOk(res, "cost turn " + t);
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
    harness: "claude-code",
    version: claudeVersion(),
    arm: args.arm,
    mode: args.mode,
    scenario: args.scenario,
    workload: "F",
    guarantee: "none",
    layout: "jsonl-async",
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
    disk_bytes_after_close: dirBytes(path.join(homeDir, ".claude")),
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
  console.error("claude-code-driver drive-f:", err?.stack || err);
  process.exit(1);
});
