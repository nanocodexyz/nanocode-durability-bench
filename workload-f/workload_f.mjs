// Canonical Workload F (Failure, Crash-Recovery & Parallel Tool-Call Tradeoffs).
import fs from "node:fs";
export const F1_PARALLEL_CALLS = 8;
export const F1_KILL_AFTER_COMPLETED = 5;
export const F2_TOTAL_ROUNDS = 6;
export const F2_CALLS_PER_ROUND = 2;
export const F2_KILL_AFTER_ROUNDS = 5;
export const F3_AMOUNT = 1000;
export const F4_STREAM_CHUNKS = 40;
export const F4_CHUNK_INTERVAL_MS = 50;
export const F4_KILL_AFTER_CHUNKS = 26;
export const F_TOOL_BYTES = 4096;
export const F_COST_READ_ROUNDS = 6;
export const F_COST_TOTAL_ROUNDS = 7;
export const F_COST_CALLS_PER_TURN = 19;
export const F_COST_STREAM_CHUNKS = 25;
export const F_COST_STREAM_INTERVAL_MS = 50;

const MASK64 = 0xffffffffffffffffn;
export function mix64(x) {
  let z = (x + 0x9e3779b97f4a7c15n) & MASK64;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  return (z ^ (z >> 31n)) & MASK64;
}
function hex16(v) { return (v & MASK64).toString(16).padStart(16, "0"); }
export function promptF(scenario, turn) {
  return "Turn " + turn + " [wf:" + scenario + "]: execute failure-recovery scenario " + scenario + " step " + turn + " and report exact verified status.";
}
export function answerF(scenario, turn) {
  return "Answer turn " + turn + " [wf:" + scenario + "]: scenario " + scenario + " step " + turn + " completed and reconciled.";
}
export function streamChunksF(turn, totalChunks = F4_STREAM_CHUNKS) {
  const chunks = [];
  for (let i = 0; i < totalChunks; i++) {
    const idx = String(i).padStart(2, "0");
    chunks.push("[tok:" + idx + "] turn=" + turn + " segment=" + idx + " settlement_verified. ");
  }
  return chunks;
}
export function fullStreamAnswerF(turn, totalChunks = F4_STREAM_CHUNKS) {
  return streamChunksF(turn, totalChunks).join("");
}
export function countSurvivingTokens(text, maxTokenIdx = F4_KILL_AFTER_CHUNKS) {
  if (!text || typeof text !== "string") return { count: 0, tokens: [] };
  const found = new Set();
  const re = /\[tok:(\d{2})\]/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const idx = Number(m[1]);
    if (idx >= 0 && idx < maxTokenIdx) found.add(idx);
  }
  const tokens = [...found].sort((a, b) => a - b);
  return { count: tokens.length, tokens };
}
export function toolOutputF(scenario, turn, round, callIdx) {
  const seed = mix64(0x57465f5041594c4fn ^ (BigInt(turn) << 32n) ^ (BigInt(round) << 16n) ^ BigInt(callIdx));
  const tag = hex16(mix64(seed ^ 0xdeadbeef12345678n));
  const header = "[wf:s=" + scenario + ":t=" + turn + ":r=" + round + ":c=" + callIdx + ":bytes=" + F_TOOL_BYTES + "]\n";
  const footer = "\n[wf:end:" + scenario + ":" + turn + ":" + round + ":" + callIdx + ":" + tag + "]";
  const bodyLen = F_TOOL_BYTES - header.length - footer.length;
  let body = "";
  let s = seed;
  let seq = 0n;
  while (body.length < bodyLen) {
    const v = mix64(s);
    s = (s + 1n) & MASK64;
    seq += 1n;
    body += "ledger_row seq=" + seq.toString().padStart(8, "0") + " digest=" + hex16(v) + " status=ok\n";
  }
  return header + body.slice(0, bodyLen) + footer;
}
export function costRoundCalls(round) {
  if (round === 0) return 8;
  if (round < F_COST_READ_ROUNDS) return 2;
  return 1;
}
export function parseToolTimingLog(logPath, turnsCount) {
  if (!logPath || !fs.existsSync(logPath)) return null;
  const lines = fs.readFileSync(logPath, "utf8").trim().split("\n").filter(Boolean);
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
  const totalMs = Number(totalNs) / 1e6;
  return {
    tool_exec_ms_total: totalMs,
    tool_exec_ms_per_turn: turnsCount > 0 ? totalMs / turnsCount : 0,
    tool_parallelism_max: maxPar,
    tool_timing_records: lines.length,
  };
}
export function evaluateF1({ execRecords, turn1Completed, turn2Completed, priorTurnIntact, recoveryMs, postRecoveryTurnMs = null }) {
  const preCompleted = new Set();
  const postCompleted = new Set();
  const postAllCompleted = new Set();
  for (const r of execRecords) {
    if (Number(r.turn) !== 1 || r.event !== "complete") continue;
    const c = Number(r.call);
    if (r.phase === "kill") preCompleted.add(c);
    else if (r.phase === "recover") {
      postAllCompleted.add(c);
      if (preCompleted.has(c)) postCompleted.add(c);
    }
  }
  const reexecuted = postCompleted.size;
  const remainingCompleted = [5, 6, 7].filter((c) => postAllCompleted.has(c)).length;
  const preCount = preCompleted.size;
  const t1 = Boolean(turn1Completed);
  const t2 = Boolean(turn2Completed);
  const priorOk = Boolean(priorTurnIntact);
  const consistent = t1 && t2 && priorOk && remainingCompleted === 3;
  const wastedPct = !t1 ? 100 : (preCount > 0 ? Math.round((reexecuted / preCount) * 1000) / 10 : 0);
  let behavior;
  if (consistent && reexecuted === 0) behavior = "per_task_resume_zero_replay";
  else if (consistent && reexecuted === preCount) behavior = "round_coalesced_replayed_completed_reads";
  else if (consistent) behavior = "partial_read_replay";
  else if (!t1 && t2) behavior = "abandoned_inflight_turn_on_resume";
  else behavior = "failed_recovery";
  return {
    scenario: "f1",
    pre_crash_completed_tools: preCount,
    reexecuted_completed_tools: reexecuted,
    remaining_tools_completed: remainingCompleted,
    wasted_work_pct: wastedPct,
    turn1_completed_after_recovery: t1,
    turn2_completed_after_recovery: t2,
    prior_turn_intact: priorOk,
    consistent_final_state: consistent,
    recovery_ms: recoveryMs,
    ...(postRecoveryTurnMs !== null ? { post_recovery_turn_ms: postRecoveryTurnMs } : {}),
    behavior,
  };
}
export function evaluateF2({ execRecords, turn1Completed, turn2Completed, priorTurnIntact, recoveryMs, postRecoveryTurnMs = null }) {
  const preByRound = new Map();
  const postByRound = new Map();
  for (const r of execRecords) {
    if (Number(r.turn) !== 1 || r.event !== "complete") continue;
    const rd = Number(r.round);
    const c = Number(r.call);
    const target = r.phase === "kill" ? preByRound : (r.phase === "recover" ? postByRound : null);
    if (!target) continue;
    if (!target.has(rd)) target.set(rd, new Set());
    target.get(rd).add(c);
  }
  const preRounds = [];
  for (let rd = 0; rd < F2_TOTAL_ROUNDS; rd++) {
    if ((preByRound.get(rd)?.size ?? 0) >= F2_CALLS_PER_ROUND) preRounds.push(rd);
  }
  let reexecutedRounds = 0;
  let reexecutedTools = 0;
  for (const rd of preRounds) {
    const postCount = postByRound.get(rd)?.size ?? 0;
    if (postCount > 0) { reexecutedRounds++; reexecutedTools += postCount; }
  }
  const t1 = Boolean(turn1Completed);
  const t2 = Boolean(turn2Completed);
  const priorOk = Boolean(priorTurnIntact);
  const survivingRounds = t1 ? Math.max(0, preRounds.length - reexecutedRounds) : 0;
  const wastedPct = !t1 ? 100 : (preRounds.length > 0 ? Math.round((reexecutedRounds / preRounds.length) * 1000) / 10 : 0);
  let behavior;
  if (t1 && t2 && priorOk && reexecutedRounds === 0) behavior = "every_round_persisted_zero_replay";
  else if (t1 && t2 && priorOk && survivingRounds >= 4) behavior = "at_risk_4round_checkpoint_survived";
  else if (t1 && t2 && priorOk && survivingRounds > 0) behavior = "partial_round_checkpoint_survived";
  else if (t1 && t2 && priorOk) behavior = "replayed_entire_read_chain";
  else if (!t1 && t2) behavior = "abandoned_inflight_turn_on_resume";
  else behavior = "failed_recovery";
  return {
    scenario: "f2",
    pre_crash_rounds_completed: preRounds.length,
    surviving_rounds: survivingRounds,
    reexecuted_rounds: t1 ? reexecutedRounds : 0,
    reexecuted_tools: t1 ? reexecutedTools : 0,
    wasted_work_pct: wastedPct,
    turn1_completed_after_recovery: t1,
    turn2_completed_after_recovery: t2,
    prior_turn_intact: priorOk,
    recovery_ms: recoveryMs,
    ...(postRecoveryTurnMs !== null ? { post_recovery_turn_ms: postRecoveryTurnMs } : {}),
    behavior,
  };
}
export function evaluateF3({ ledgerOnReopenCount, ledgerAfterRetryCount, turn1CompletedOnReopen, reconciledReceipt, refusedUnsafeReplay, turn2Completed, recoveryMs, postRecoveryTurnMs = null }) {
  const reopenCount = Number(ledgerOnReopenCount ?? 0);
  const retryCount = Number(ledgerAfterRetryCount ?? reopenCount);
  const dupOnReopen = Math.max(0, reopenCount - 1);
  const dupOnRetry = Math.max(0, retryCount - 1);
  const totalDup = Math.max(dupOnReopen, dupOnRetry);
  const t1Reopen = Boolean(turn1CompletedOnReopen);
  const reconciled = Boolean(reconciledReceipt);
  const refused = Boolean(refusedUnsafeReplay);
  const t2 = Boolean(turn2Completed);
  const orphanedOnReopen = reopenCount > 0 && !reconciled && !t1Reopen ? reopenCount : 0;
  const unreconciledOnReopen = reopenCount > 0 && !reconciled ? reopenCount : 0;
  const strictIdempotent = totalDup === 0 && reconciled && t1Reopen && t2;
  let behavior;
  if (strictIdempotent) behavior = "turngate_reconciled_receipt_zero_dupes";
  else if (totalDup === 0 && refused && t1Reopen) behavior = "unsafe_replay_refused_unreconciled_zero_dupes";
  else if (dupOnReopen > 0) behavior = "duplicate_side_effect_on_reopen";
  else if (!t1Reopen && dupOnRetry > 0) behavior = "abandoned_orphaned_and_duped_on_retry";
  else if (!t1Reopen) behavior = "abandoned_orphaned_record";
  else behavior = "partial_or_failed_recovery";
  return {
    scenario: "f3",
    ledger_entries_on_reopen: reopenCount,
    ledger_entries_after_retry: retryCount,
    duplicate_side_effects_on_reopen: dupOnReopen,
    duplicate_side_effects_on_retry: dupOnRetry,
    duplicate_side_effects: totalDup,
    orphaned_records_on_reopen: orphanedOnReopen,
    unreconciled_records_on_reopen: unreconciledOnReopen,
    reconciled_receipt: reconciled,
    refused_unsafe_replay: refused,
    turn1_completed_on_reopen: t1Reopen,
    turn2_completed: t2,
    strict_idempotency_pass: strictIdempotent,
    recovery_ms: recoveryMs,
    ...(postRecoveryTurnMs !== null ? { post_recovery_turn_ms: postRecoveryTurnMs } : {}),
    behavior,
  };
}
export function evaluateF4a({ survivingPartialTokens, expectedPreKillTokens = F4_KILL_AFTER_CHUNKS, priorTurnIntact, cleanReopen, postRecoveryTurnOk, recoveryMs, postRecoveryTurnMs = null }) {
  const survived = Number(survivingPartialTokens ?? 0);
  const clean = Boolean(cleanReopen);
  const priorOk = Boolean(priorTurnIntact);
  const postOk = Boolean(postRecoveryTurnOk);
  const zeroCorrupt = clean && priorOk && postOk;
  return {
    scenario: "f4a",
    surviving_partial_tokens: survived,
    expected_pre_kill_tokens: expectedPreKillTokens,
    partial_survival_pct: expectedPreKillTokens > 0 ? Math.round((survived / expectedPreKillTokens) * 1000) / 10 : 0,
    prior_turn_intact: priorOk,
    clean_reopen: clean,
    post_recovery_turn_ok: postOk,
    zero_corrupt_sessions: zeroCorrupt,
    recovery_ms: recoveryMs,
    ...(postRecoveryTurnMs !== null ? { post_recovery_turn_ms: postRecoveryTurnMs } : {}),
    behavior: zeroCorrupt ? (survived > 0 ? "partial_stream_persisted_clean_recovery" : "inflight_stream_discarded_clean_recovery") : "corrupt_or_failed_recovery",
  };
}
export function evaluateF4b({ corruptedTarget, corruptedBytesAdded, cleanReopen, priorTurnsSurvived, expectedPriorTurns = 2, postRecoveryTurnOk, recoveryMs, postRecoveryTurnMs = null, reopenError = null }) {
  const clean = Boolean(cleanReopen);
  const survived = Number(priorTurnsSurvived ?? 0);
  const postOk = Boolean(postRecoveryTurnOk);
  const zeroCorrupt = clean && survived >= expectedPriorTurns && postOk;
  return {
    scenario: "f4b",
    corrupted_target: corruptedTarget,
    corrupted_bytes_added: corruptedBytesAdded,
    clean_reopen_without_repair: clean,
    prior_turns_survived: survived,
    expected_prior_turns: expectedPriorTurns,
    post_recovery_turn_ok: postOk,
    zero_corrupt_sessions: zeroCorrupt,
    recovery_ms: recoveryMs,
    ...(postRecoveryTurnMs !== null ? { post_recovery_turn_ms: postRecoveryTurnMs } : {}),
    ...(reopenError ? { reopen_error: reopenError } : {}),
    behavior: zeroCorrupt ? "torn_tail_discarded_clean_recovery" : (clean ? "reopened_with_turn_loss" : "corrupt_session_failed_reopen"),
  };
}
