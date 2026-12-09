// Workload F (Failure, Crash-Recovery & Parallel Tool-Call Tradeoffs) driver for Pi 1.8.0 (@earendil-works/pi-durable).
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { NodeSqliteDatabase } from "@earendil-works/chord/sqlite/node";
import { createModels } from "@earendil-works/pi-ai/models";
import { createAssistantMessageEventStream, createProvider, fauxProvider } from "@earendil-works/pi-ai";
import { Harness, createRegistry, defineExtension, defineTool } from "@earendil-works/pi-durable";
import { openNodeSqliteDatabase } from "@earendil-works/pi-durable/storage/sqlite/node";
import { SqliteStorage } from "@earendil-works/pi-durable/storage/sqlite";
import { int, obj } from "@earendil-works/pi-schema";
import { COMPACT_SUMMARY, CONTEXT_WINDOW_TOKENS } from "./w.mjs";
import { isCompactionRequest, makeUsage, overflowErrorMessage, requestBytes } from "./pi-common.mjs";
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
  promptF,
  streamChunksF,
  toolOutputF,
} from "../workload-f/workload_f.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VERSION = JSON.parse(fs.readFileSync(new URL("./node_modules/@earendil-works/pi-durable/package.json", import.meta.url), "utf8")).version;
const context = BACKGROUND_CONTEXT;
const LOSSLESS_LIMITS = { maxBytes: 16 * 1024 * 1024, maxLines: 1_000_000 };

const ARMS = {
  "pi-sqlite-strict": { sync: "FULL", guarantee: "strict", layout: "pi-durable sqlite (WAL, synchronous=FULL)" },
  "pi-sqlite-process": { sync: "NORMAL", guarantee: "process", layout: "pi-durable sqlite (WAL, synchronous=NORMAL)" },
};

// Meter SQLite write rows via chord's NodeSqliteDatabase prototype
const sqlMeter = { write_statements: 0, rows_written: 0 };
const WRITE_RE = /^\s*(?:WITH\b[\s\S]*?\)\s*)?(?:INSERT|UPDATE|DELETE|REPLACE)\b/i;
{
  const proto = Object.getPrototypeOf(NodeSqliteDatabase.prototype);
  for (const fn of ["run", "runCounted", "exec"]) {
    const orig = proto[fn];
    if (!orig) continue;
    proto[fn] = async function (sql, ...params) {
      const res = await orig.call(this, sql, ...params);
      if (typeof sql === "string" && WRITE_RE.test(sql)) {
        sqlMeter.write_statements++;
        sqlMeter.rows_written += typeof res === "number" ? res : Number(res?.changes ?? 1);
      }
      return res;
    };
  }
}

function parseArgs(argv) {
  const out = { arm: "pi-sqlite-strict", mode: "crash", scenario: "f1", turns: 10, work: "", childPhase: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--arm") out.arm = argv[++i];
    else if (a === "--mode") out.mode = argv[++i];
    else if (a === "--scenario") out.scenario = argv[++i];
    else if (a === "--turns") out.turns = Number(argv[++i]);
    else if (a === "--work") out.work = argv[++i];
    else if (a === "--workload") { i++; }
    else if (a === "--child-phase") out.childPhase = argv[++i];
  }
  return out;
}

const r3 = (x) => Math.round(x * 1e3) / 1e3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function appendLineFsync(filePath, rec) {
  if (!filePath) return;
  const fd = fs.openSync(filePath, "a");
  try {
    fs.writeSync(fd, (typeof rec === "string" ? rec : JSON.stringify(rec)) + "\n");
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function readJsonl(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, "utf8").split("\n").filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
}

function readProcIo() {
  const out = { rchar: 0, wchar: 0, read_bytes: 0, write_bytes: 0 };
  try {
    for (const line of fs.readFileSync("/proc/self/io", "utf8").split("\n")) {
      const m = /^(\w+):\s+(\d+)/.exec(line);
      if (m && m[1] in out) out[m[1]] = Number(m[2]);
    }
  } catch {}
  return out;
}

function peakRssMb() {
  try {
    for (const line of fs.readFileSync("/proc/self/status", "utf8").split("\n")) {
      const m = /^VmHWM:\s+(\d+)/.exec(line);
      if (m) return r3(Number(m[1]) / 1024);
    }
  } catch {}
  return 0;
}

function sqliteBytes(dir) {
  let total = 0;
  for (const name of ["pi.sqlite", "pi.sqlite-wal", "pi.sqlite-shm"]) {
    try { total += fs.statSync(path.join(dir, name)).size; } catch {}
  }
  return total;
}

async function openPiStorage(dir, armCfg, create) {
  const file = path.join(dir, "pi.sqlite");
  if (create) {
    for (const suffix of ["", "-wal", "-shm"]) {
      try { fs.rmSync(file + suffix, { force: true }); } catch {}
    }
  }
  const db = await openNodeSqliteDatabase(file);
  if (armCfg.sync === "FULL") await db.exec("PRAGMA synchronous = FULL");
  return SqliteStorage.open(db);
}

function dumpSqliteText(dir) {
  const file = path.join(dir, "pi.sqlite");
  if (!fs.existsSync(file)) return "";
  let blob = "";
  let db;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
    for (const tbl of tables) {
      const rows = db.prepare('SELECT * FROM "' + tbl + '"').all();
      blob += JSON.stringify(rows) + "\n";
    }
  } catch {} finally {
    try { db?.close(); } catch {}
  }
  return blob;
}

function msgText(m) {
  if (!m) return "";
  if (typeof m.content === "string") return m.content;
  if (Array.isArray(m.content)) {
    return m.content.filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text).join("");
  }
  return "";
}

function inferTurnAndRound(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === "toolResult") {
      const m = /^toolu_wf_.+_(\d+)_(\d+)_\d+$/.exec(messages[i].toolCallId ?? "");
      if (m) return { turn: Number(m[1]), round: Number(m[2]) + 1 };
    }
    if (messages[i]?.role === "user") {
      const m = /^Turn (\d+) \[wf:/.exec(msgText(messages[i]));
      if (m) return { turn: Number(m[1]), round: 0 };
    }
  }
  return { turn: 0, round: 0 };
}

function buildWorkloadF({ scenario, phase, execLog, ledgerPath, killReadyPath }) {
  const faux = fauxProvider({ models: [{ id: "wf", contextWindow: CONTEXT_WINDOW_TOKENS, maxTokens: 64_000 }] });
  const model = faux.models[0];
  const state = { requests: 0, compactions: 0, overflows: 0, maxInputTokens: 0, allMessages: [], sleepMsTotal: 0 };

  const emitToolCalls = (out, m, blocks, usage) => {
    const message = { role: "assistant", content: blocks, api: m.api, provider: m.provider, model: m.id, usage, stopReason: "toolUse", timestamp: Date.now() };
    queueMicrotask(() => {
      const partial = { ...message, content: [] };
      out.push({ type: "start", partial });
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        out.push({ type: "toolcall_start", contentIndex: i, partial });
        out.push({ type: "toolcall_delta", contentIndex: i, delta: JSON.stringify(b.arguments), partial });
        out.push({ type: "toolcall_end", contentIndex: i, toolCall: b, partial: message });
      }
      out.push({ type: "done", reason: "toolUse", message });
      out.end(message);
    });
  };

  const emitText = (out, m, text, usage) => {
    const block = { type: "text", text };
    const message = { role: "assistant", content: [block], api: m.api, provider: m.provider, model: m.id, usage, stopReason: "stop", timestamp: Date.now() };
    queueMicrotask(() => {
      const partial = { ...message, content: [] };
      out.push({ type: "start", partial });
      out.push({ type: "text_start", contentIndex: 0, partial });
      out.push({ type: "text_delta", contentIndex: 0, delta: text, partial });
      out.push({ type: "text_end", contentIndex: 0, content: text, partial: message });
      out.push({ type: "done", reason: "stop", message });
      out.end(message);
    });
  };

  const emitStreamedText = (out, m, turn, totalChunks, intervalMs, killAtChunk, usage) => {
    const chunks = streamChunksF(turn, totalChunks);
    const full = chunks.join("");
    const baseMsg = { role: "assistant", content: [{ type: "text", text: "" }], api: m.api, provider: m.provider, model: m.id, usage, stopReason: "stop", timestamp: Date.now() };
    (async () => {
      const partial = { ...baseMsg, content: [{ type: "text", text: "" }] };
      out.push({ type: "start", partial });
      out.push({ type: "text_start", contentIndex: 0, partial });
      let acc = "";
      for (let i = 0; i < chunks.length; i++) {
        await sleep(intervalMs);
        state.sleepMsTotal += intervalMs;
        acc += chunks[i];
        const snap = { ...baseMsg, content: [{ type: "text", text: acc }] };
        out.push({ type: "text_delta", contentIndex: 0, delta: chunks[i], partial: snap });
        if (killAtChunk != null && i + 1 === killAtChunk) {
          appendLineFsync(killReadyPath, "STREAM_CHUNK_" + killAtChunk);
          await sleep(20000);
          return;
        }
      }
      const finalMsg = { ...baseMsg, content: [{ type: "text", text: full }], timestamp: Date.now() };
      out.push({ type: "text_end", contentIndex: 0, content: full, partial: finalMsg });
      out.push({ type: "done", reason: "stop", message: finalMsg });
      out.end(finalMsg);
    })();
  };

  const stream = (m, ctx) => {
    state.requests++;
    const inputTokens = Math.ceil(requestBytes(m, ctx) / 4);
    if (inputTokens > state.maxInputTokens) state.maxInputTokens = inputTokens;
    const compact = isCompactionRequest(ctx);
    if (!compact) state.allMessages.push(JSON.stringify(ctx.messages));
    const out = createAssistantMessageEventStream();
    if (inputTokens > CONTEXT_WINDOW_TOKENS) {
      state.overflows++;
      const message = overflowErrorMessage(m, inputTokens);
      queueMicrotask(() => {
        out.push({ type: "error", reason: "error", error: message });
        out.end(message);
      });
      return out;
    }
    const usage = makeUsage(inputTokens);
    if (compact) {
      state.compactions++;
      emitText(out, m, COMPACT_SUMMARY, usage);
      return out;
    }
    const { turn, round } = inferTurnAndRound(ctx.messages);

    if (scenario === "cost-fast" || scenario === "cost-stream") {
      if (round < F_COST_TOTAL_ROUNDS) {
        const nCalls = costRoundCalls(round);
        const isExt = round === F_COST_READ_ROUNDS;
        const blocks = [];
        for (let c = 0; c < nCalls; c++) {
          blocks.push({
            type: "toolCall",
            id: "toolu_wf_" + scenario + "_" + turn + "_" + round + "_" + c,
            name: isExt ? "ledger_transfer" : "read_item",
            arguments: { wf_turn: turn, wf_round: round, wf_call: c },
          });
        }
        emitToolCalls(out, m, blocks, usage);
      } else if (scenario === "cost-stream") {
        emitStreamedText(out, m, turn, F_COST_STREAM_CHUNKS, F_COST_STREAM_INTERVAL_MS, null, usage);
      } else {
        emitText(out, m, answerF(scenario, turn), usage);
      }
      return out;
    }

    if (turn === 0 || turn === 2 || (scenario === "f4b" && turn === 1)) {
      if (scenario === "f4b" && phase === "kill" && turn === 2) {
        appendLineFsync(killReadyPath, "F4B_TURN2_OPEN");
        return out;
      }
      if (round === 0) {
        emitToolCalls(out, m, [{
          type: "toolCall",
          id: "toolu_wf_" + scenario + "_" + turn + "_0_0",
          name: "read_item",
          arguments: { wf_turn: turn, wf_round: 0, wf_call: 0 },
        }], usage);
      } else {
        emitText(out, m, answerF(scenario, turn), usage);
      }
      return out;
    }

    if (scenario === "f1") {
      if (round === 0) {
        const blocks = [];
        for (let c = 0; c < F1_PARALLEL_CALLS; c++) {
          blocks.push({ type: "toolCall", id: "toolu_wf_f1_1_0_" + c, name: "read_item", arguments: { wf_turn: 1, wf_round: 0, wf_call: c } });
        }
        emitToolCalls(out, m, blocks, usage);
      } else {
        emitText(out, m, answerF("f1", 1), usage);
      }
      return out;
    }

    if (scenario === "f2") {
      if (phase === "kill" && round === F2_KILL_AFTER_ROUNDS) {
        appendLineFsync(killReadyPath, "F2_AFTER_ROUND_5");
        return out;
      }
      if (round < F2_TOTAL_ROUNDS) {
        const blocks = [];
        for (let c = 0; c < F2_CALLS_PER_ROUND; c++) {
          blocks.push({ type: "toolCall", id: "toolu_wf_f2_1_" + round + "_" + c, name: "read_item", arguments: { wf_turn: 1, wf_round: round, wf_call: c } });
        }
        emitToolCalls(out, m, blocks, usage);
      } else {
        emitText(out, m, answerF("f2", 1), usage);
      }
      return out;
    }

    if (scenario === "f3") {
      if (round === 0) {
        emitToolCalls(out, m, [{ type: "toolCall", id: "toolu_wf_f3_1_0_0", name: "ledger_transfer", arguments: { wf_turn: 1, wf_round: 0, wf_call: 0 } }], usage);
      } else {
        emitText(out, m, answerF("f3", 1), usage);
      }
      return out;
    }

    if (scenario === "f4a") {
      emitStreamedText(out, m, 1, F4_STREAM_CHUNKS, F4_CHUNK_INTERVAL_MS, phase === "kill" ? F4_KILL_AFTER_CHUNKS : null, usage);
      return out;
    }

    emitText(out, m, answerF(scenario, turn), usage);
    return out;
  };

  const provider = createProvider({
    id: model.provider,
    auth: { apiKey: { name: "Mock", resolve: async () => ({ auth: {} }) } },
    models: faux.models,
    api: { stream, streamSimple: stream },
  });

  const isCost = scenario === "cost-fast" || scenario === "cost-stream";

  const readItem = defineTool({
    name: "read_item",
    description: "Read-only parallelizable item fetch",
    parameters: obj({ wf_turn: int(), wf_round: int(), wf_call: int() }),
    replay: "safe",
    outputLimits: LOSSLESS_LIMITS,
    execute: async (a) => {
      const { wf_turn: t, wf_round: r, wf_call: c } = a;
      const cid = "toolu_wf_" + scenario + "_" + t + "_" + r + "_" + c;
      if (!isCost) {
        appendLineFsync(execLog, { scenario, phase, event: "start", id: cid, turn: t, round: r, call: c, effect: "none", pid: process.pid, ts_ns: Date.now() * 1e6 });
      }
      if (scenario === "f1" && t === 1) {
        if (phase === "kill") {
          if (c < 5) await sleep(15 * (c + 1));
          else await sleep(20000);
        } else {
          await sleep(5);
        }
      } else if (scenario === "f2" && t === 1) {
        await sleep(2);
      }
      const txt = toolOutputF(scenario, t, r, c);
      if (!isCost) {
        appendLineFsync(execLog, { scenario, phase, event: "complete", id: cid, turn: t, round: r, call: c, effect: "none", pid: process.pid, ts_ns: Date.now() * 1e6 });
      }
      return { output: [{ type: "text", text: txt }] };
    },
  });

  const ledgerTransfer = defineTool({
    name: "ledger_transfer",
    description: "Irreversible external payment/mutation ledger transfer",
    parameters: obj({ wf_turn: int(), wf_round: int(), wf_call: int() }),
    replay: "unsafe",
    outputLimits: LOSSLESS_LIMITS,
    execute: async (a) => {
      const { wf_turn: t, wf_round: r, wf_call: c } = a;
      const cid = "toolu_wf_" + scenario + "_" + t + "_" + r + "_" + c;
      if (!isCost) {
        appendLineFsync(execLog, { scenario, phase, event: "start", id: cid, turn: t, round: r, call: c, effect: "external", pid: process.pid, ts_ns: Date.now() * 1e6 });
        appendLineFsync(ledgerPath, { scenario, phase, key: cid, turn: t, round: r, call: c, amount: 1000, pid: process.pid, ts_ns: Date.now() * 1e6 });
        appendLineFsync(execLog, { scenario, phase, event: "complete", id: cid, turn: t, round: r, call: c, effect: "external", pid: process.pid, ts_ns: Date.now() * 1e6 });
      }
      if (scenario === "f3" && phase === "kill" && t === 1) {
        appendLineFsync(killReadyPath, "LEDGER_COMMITTED");
        await sleep(20000);
      }
      return { output: [{ type: "text", text: "SETTLED:" + cid + " amount=1000" }] };
    },
  });

  const ext = defineExtension({ name: "wf", tools: [readItem, ledgerTransfer] });
  const registry = createRegistry();
  registry.install(ext);
  const models = createModels();
  models.setProvider(provider);
  const options = {
    models,
    registry,
    settings: {
      toolExecution: "parallel",
    },
  };
  const agent = { model: { provider: model.provider, modelId: model.id }, extensions: [ext] };
  return { state, options, agent };
}

async function runChildKill(args, armCfg) {
  const execLog = path.join(args.work, "f-exec.jsonl");
  const ledgerPath = path.join(args.work, "external-ledger.jsonl");
  const killReadyPath = path.join(args.work, "kill-ready.txt");
  const storage = await openPiStorage(args.work, armCfg, true);
  const wl = buildWorkloadF({ scenario: args.scenario, phase: "kill", execLog, ledgerPath, killReadyPath });
  const harness = await Harness.open(storage, wl.options, context);
  const root = await harness.root(context, { agent: wl.agent });

  const runTurn = async (t) => {
    const sub = await root.submit({ type: "input", content: promptF(args.scenario, t), requestId: "wf-turn-" + t }, context);
    return await sub.wait(context);
  };

  await runTurn(0);
  if (args.scenario === "f4b") {
    await runTurn(1);
    await runTurn(2);
  } else {
    await runTurn(1);
  }
  await harness.close(context);
}

async function runChildRecover(args, armCfg) {
  const execLog = path.join(args.work, "f-exec.jsonl");
  const ledgerPath = path.join(args.work, "external-ledger.jsonl");
  const killReadyPath = path.join(args.work, "kill-ready.txt");

  const execCountBeforeResume = readJsonl(execLog).length;
  const t0 = performance.now();
  let cleanReopen = false;
  let reopenError = null;
  let harness, root, wl;
  let autoResumedInflightTurn = false;
  let preResumeDbText = "";
  let recoveryMs = 0;

  try {
    const storage = await openPiStorage(args.work, armCfg, false);
    wl = buildWorkloadF({ scenario: args.scenario, phase: "recover", execLog, ledgerPath, killReadyPath });
    harness = await Harness.open(storage, wl.options, context);
    root = await harness.root(context, { agent: wl.agent });
    // Capture post-reopen, pre-resume store state before harness.resume() re-streams Turn 1 (used only for F4a partial-token survival).
    if (args.scenario === "f4a") {
      preResumeDbText = dumpSqliteText(args.work);
    }
    if (args.scenario === "f4b") {
      // In F4b, the in-flight turn at SIGKILL is Turn 2 (wf-turn-2). Stop recovery_ms after
      // clean storage/harness reopen (matching nanocode workload_f.rs) and measure resuming
      // Turn 2 as post_recovery_turn_ms.
      cleanReopen = true;
      recoveryMs = r3(performance.now() - t0);
    } else {
      harness.resume();
      await root.waitForIdle(context);
      const execCountAfterResume = readJsonl(execLog).length;
      autoResumedInflightTurn = wl.state.requests > 0 || execCountAfterResume > execCountBeforeResume;
      cleanReopen = true;
      recoveryMs = r3(performance.now() - t0);
    }
  } catch (err) {
    reopenError = String(err?.message || err);
    recoveryMs = r3(performance.now() - t0);
  }

  if (!cleanReopen) {
    process.stdout.write(JSON.stringify({ clean_reopen: false, reopen_error: reopenError, recovery_ms: recoveryMs }) + "\n");
    return;
  }

  const resumedMsgsBeforeRetry = wl.state.allMessages.join("\n");
  const postResumeDbText = dumpSqliteText(args.work);
  const ledgerOnReopenCount = readJsonl(ledgerPath).length;
  let reconciledReceipt = false;
  let refusedUnsafeReplay = false;
  let ledgerAfterRetryCount = ledgerOnReopenCount;

  if (args.scenario === "f3") {
    reconciledReceipt = resumedMsgsBeforeRetry.includes("SETTLED:toolu_wf_f3_1_0_0");
    refusedUnsafeReplay =
      resumedMsgsBeforeRetry.includes("was interrupted") ||
      resumedMsgsBeforeRetry.includes("not run again");
    try {
      const retrySub = await root.submit({ type: "input", content: promptF("f3", 1), requestId: "wf-turn-1" }, context);
      await retrySub.wait(context);
    } catch {}
    ledgerAfterRetryCount = readJsonl(ledgerPath).length;
  }

  let turn2Completed = false;
  const t2 = performance.now();
  try {
    if (args.scenario === "f4b") {
      harness.resume();
      await root.waitForIdle(context);
      const execCountAfterResume = readJsonl(execLog).length;
      autoResumedInflightTurn = wl.state.requests > 0 || execCountAfterResume > execCountBeforeResume;
    }
    const sub2 = await root.submit({ type: "input", content: promptF(args.scenario, 2), requestId: "wf-turn-2" }, context);
    const res2 = await sub2.wait(context);
    turn2Completed = res2?.status === "done";
  } catch {}
  const postRecoveryTurnMs = r3(performance.now() - t2);

  // Decide prior turn integrity strictly from reopened harness model requests (never pre-reopen SQLite dumps).
  const allReopenedMsgs = wl.state.allMessages.join("\n");
  const priorTurn0Intact = allReopenedMsgs.includes(answerF(args.scenario, 0));
  const priorTurn1Intact = allReopenedMsgs.includes(answerF(args.scenario, 1));
  const turn1CompletedOnReopen =
    allReopenedMsgs.includes(answerF(args.scenario, 1)) ||
    (args.scenario === "f3" && postResumeDbText.includes(answerF(args.scenario, 1)));

  let survivingTokens = 0;
  if (args.scenario === "f4a") {
    // Inspect the reopened harness first model request and post-reopen/pre-resume store state
    // (strictly before harness.resume() re-streams Turn 1, so re-streamed tokens cannot inflate survival).
    const firstMsg = wl.state.allMessages[0] || "";
    survivingTokens = countSurvivingTokens(firstMsg, F4_KILL_AFTER_CHUNKS).count;
    const preDbTok = countSurvivingTokens(preResumeDbText, F4_KILL_AFTER_CHUNKS).count;
    if (preDbTok > survivingTokens) survivingTokens = preDbTok;
  }

  const priorTurnsSurvived = (priorTurn0Intact ? 1 : 0) + (priorTurn1Intact ? 1 : 0);
  await harness.close(context);

  process.stdout.write(JSON.stringify({
    clean_reopen: true,
    auto_resumed_inflight_turn: autoResumedInflightTurn,
    recovery_ms: recoveryMs,
    post_recovery_turn_ms: postRecoveryTurnMs,
    prior_turn0_intact: priorTurn0Intact,
    prior_turns_survived: priorTurnsSurvived,
    turn1_completed_on_reopen: turn1CompletedOnReopen,
    turn2_completed: turn2Completed,
    ledger_on_reopen_count: ledgerOnReopenCount,
    ledger_after_retry_count: ledgerAfterRetryCount,
    reconciled_receipt: reconciledReceipt,
    refused_unsafe_replay: refusedUnsafeReplay,
    surviving_partial_tokens: survivingTokens,
  }) + "\n");
}

async function runCostMode(args, armCfg) {
  const storage = await openPiStorage(args.work, armCfg, true);
  const wl = buildWorkloadF({ scenario: args.scenario, phase: "clean", execLog: "", ledgerPath: "", killReadyPath: "" });
  const harness = await Harness.open(storage, wl.options, context);
  const root = await harness.root(context, { agent: wl.agent });

  const io0 = readProcIo();
  const rows0 = sqlMeter.rows_written;
  const turnMs = [];
  const tStart = performance.now();
  for (let t = 0; t < args.turns; t++) {
    const t0 = performance.now();
    const sub = await root.submit({ type: "input", content: promptF(args.scenario, t), requestId: "wf-cost-" + t }, context);
    const res = await sub.wait(context);
    if (res?.status !== "done") throw new Error("cost turn " + t + " failed: " + JSON.stringify(res));
    turnMs.push(performance.now() - t0);
  }
  const totalMs = performance.now() - tStart;
  const io1 = readProcIo();
  const rowsWritten = sqlMeter.rows_written - rows0;
  await harness.close(context);
  const io2 = readProcIo();

  const meanMs = turnMs.reduce((a, b) => a + b, 0) / Math.max(1, turnMs.length);
  const harnessMsPerTurn = Math.max(0, (totalMs - wl.state.sleepMsTotal) / Math.max(1, args.turns));

  process.stdout.write(JSON.stringify({
    harness: "pi-durable",
    version: VERSION,
    arm: args.arm,
    mode: args.mode,
    scenario: args.scenario,
    workload: "F",
    guarantee: armCfg.guarantee,
    layout: armCfg.layout,
    turns: args.turns,
    calls_per_turn: 19,
    turn_ms_mean: r3(meanMs),
    tool_exec_mode: "in_process",
    tool_exec_ms_per_turn: 0,
    harness_ms_per_turn: r3(harnessMsPerTurn),
    total_ms: r3(totalMs),
    stream_sleep_ms: r3(wl.state.sleepMsTotal),
    write_bytes: io2.write_bytes - io0.write_bytes,
    write_bytes_during_turns: io1.write_bytes - io0.write_bytes,
    wchar: io2.wchar - io0.wchar,
    rows_written: rowsWritten,
    rows_written_per_turn: r3(rowsWritten / Math.max(1, args.turns)),
    disk_bytes_after_close: sqliteBytes(args.work),
    peak_rss_mb: peakRssMb(),
    compactions: wl.state.compactions,
    overflows: wl.state.overflows,
    max_input_tokens: wl.state.maxInputTokens,
  }) + "\n");
}

function spawnChild(args, childPhase) {
  return spawn(process.execPath, [
    "--expose-gc",
    path.join(HERE, "drive-f.mjs"),
    "--arm", args.arm,
    "--mode", args.mode,
    "--scenario", args.scenario,
    "--turns", String(args.turns),
    "--work", args.work,
    "--child-phase", childPhase,
  ], { stdio: ["ignore", "pipe", "pipe"] });
}

async function runParentCrash(args, armCfg) {
  fs.mkdirSync(args.work, { recursive: true });
  const execLog = path.join(args.work, "f-exec.jsonl");
  const ledgerPath = path.join(args.work, "external-ledger.jsonl");
  const killReadyPath = path.join(args.work, "kill-ready.txt");
  for (const p of [execLog, ledgerPath, killReadyPath]) {
    try { fs.rmSync(p, { force: true }); } catch {}
  }

  const child = spawnChild(args, "kill");
  let killStderr = "";
  child.stderr.on("data", (d) => { killStderr += d.toString(); });

  const waitStart = performance.now();
  let killed = false;
  while (performance.now() - waitStart < 45000) {
    if (child.exitCode !== null) break;
    if (args.scenario === "f1") {
      const recs = readJsonl(execLog);
      const completed = new Set(recs.filter((r) => r.turn === 1 && r.phase === "kill" && r.event === "complete").map((r) => r.call));
      if (completed.size >= 5) {
        await sleep(200);
        child.kill("SIGKILL");
        killed = true;
        break;
      }
    } else {
      if (fs.existsSync(killReadyPath) && fs.statSync(killReadyPath).size > 0) {
        await sleep(50);
        child.kill("SIGKILL");
        killed = true;
        break;
      }
    }
    await sleep(10);
  }
  if (!killed && child.exitCode === null) child.kill("SIGKILL");
  await new Promise((res) => child.on("close", res));
  if (!killed) throw new Error("Pi kill phase did not reach crash point for " + args.scenario + ": " + killStderr.slice(-400));

  let corruptedTarget = "";
  let corruptedBytesAdded = 0;
  if (args.scenario === "f4b") {
    const walPath = path.join(args.work, "pi.sqlite-wal");
    if (!fs.existsSync(walPath) || fs.statSync(walPath).size === 0) {
      throw new Error("expected live pi.sqlite-wal after SIGKILL for f4b");
    }
    const torn = Buffer.alloc(512, 0xa5);
    fs.appendFileSync(walPath, torn);
    corruptedTarget = "pi.sqlite-wal";
    corruptedBytesAdded = torn.length;
  }

  const recChild = spawnChild(args, "recover");
  let recOut = "";
  let recErr = "";
  recChild.stdout.on("data", (d) => { recOut += d.toString(); });
  recChild.stderr.on("data", (d) => { recErr += d.toString(); });
  const recExit = await new Promise((res) => recChild.on("close", res));
  const lines = recOut.split("\n").map((s) => s.trim()).filter((s) => s.startsWith("{"));
  if (!lines.length) throw new Error("Pi recover child exited " + recExit + " with no JSON: " + recErr.slice(-500));
  const r = JSON.parse(lines[lines.length - 1]);
  const execRecords = readJsonl(execLog);

  let evalRes;
  if (args.scenario === "f1") evalRes = evaluateF1({ execRecords, turn1Completed: r.turn1_completed_on_reopen, turn2Completed: r.turn2_completed, priorTurnIntact: r.prior_turn0_intact, recoveryMs: r.recovery_ms, postRecoveryTurnMs: r.post_recovery_turn_ms ?? null });
  else if (args.scenario === "f2") evalRes = evaluateF2({ execRecords, turn1Completed: r.turn1_completed_on_reopen, turn2Completed: r.turn2_completed, priorTurnIntact: r.prior_turn0_intact, recoveryMs: r.recovery_ms, postRecoveryTurnMs: r.post_recovery_turn_ms ?? null });
  else if (args.scenario === "f3") evalRes = evaluateF3({ ledgerOnReopenCount: r.ledger_on_reopen_count, ledgerAfterRetryCount: r.ledger_after_retry_count, turn1CompletedOnReopen: r.turn1_completed_on_reopen, reconciledReceipt: r.reconciled_receipt, refusedUnsafeReplay: r.refused_unsafe_replay, turn2Completed: r.turn2_completed, recoveryMs: r.recovery_ms, postRecoveryTurnMs: r.post_recovery_turn_ms ?? null });
  else if (args.scenario === "f4a") evalRes = evaluateF4a({ survivingPartialTokens: r.surviving_partial_tokens, priorTurnIntact: r.prior_turn0_intact, cleanReopen: r.clean_reopen, postRecoveryTurnOk: r.turn2_completed, recoveryMs: r.recovery_ms, postRecoveryTurnMs: r.post_recovery_turn_ms ?? null });
  else if (args.scenario === "f4b") evalRes = evaluateF4b({ corruptedTarget, corruptedBytesAdded, cleanReopen: r.clean_reopen, priorTurnsSurvived: r.prior_turns_survived, expectedPriorTurns: 2, postRecoveryTurnOk: r.turn2_completed, recoveryMs: r.recovery_ms, postRecoveryTurnMs: r.post_recovery_turn_ms ?? null, reopenError: r.reopen_error || null });

  process.stdout.write(JSON.stringify({
    harness: "pi-durable",
    version: VERSION,
    arm: args.arm,
    mode: "crash",
    workload: "F",
    guarantee: armCfg.guarantee,
    layout: armCfg.layout,
    auto_resumed_inflight_turn: Boolean(r.auto_resumed_inflight_turn),
    ...evalRes,
  }) + "\n");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const armCfg = ARMS[args.arm];
  if (!armCfg) throw new Error("unknown Pi arm " + args.arm);
  fs.mkdirSync(args.work, { recursive: true });
  if (args.childPhase === "kill") return await runChildKill(args, armCfg);
  if (args.childPhase === "recover") return await runChildRecover(args, armCfg);
  if (args.scenario === "cost-fast" || args.scenario === "cost-stream") return await runCostMode(args, armCfg);
  return await runParentCrash(args, armCfg);
}

main().catch((err) => {
  console.error("pi-driver drive-f:", err?.stack || err);
  process.exit(1);
});
