// Canonical Workload T (Heavy / Massive Parallel Tool-Calling Durability Workload).
// Zero Node/DOM dependencies so the exact same module runs in Node, Bun, and Cloudflare workerd.
// Byte-for-byte identical to wt_emit.c and the Rust implementation in nanocode-driver/src/main.rs.

export const PROMPT_BYTES_T = 200;
export const ANSWER_BYTES_T = 300;
export const ROUNDS_PER_TURN = 3;
export const CALLS_PER_ROUND = 8;
export const CALLS_PER_TURN = ROUNDS_PER_TURN * CALLS_PER_ROUND; // 24
export const SPIKE_2_4_MIB = 2516582; // 2.4 MiB (> Cloudflare DO SQLite 2,097,152 B limit)
export const BURST_512_KIB = 524288;  // 512 KiB
export const DO_SQLITE_VALUE_LIMIT = 2097152; // 2 MiB

const MASK64 = 0xffffffffffffffffn;
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// 256-token realistic code/diff/test-log vocabulary (pure ASCII, no quotes/backslashes/newlines).
export const VOCAB = [
  "fn","pub","async","await","struct","impl","trait","enum","match","return","let","mut","const","static","type","where",
  "import","export","default","class","interface","extends","implements","function","Promise","Result","Option","Error","Ok","Err","Some","None",
  "src/runtime/gate_log.rs","src/cloudflare/GateShard.ts","src/cloudflare/Sql.ts","src/storage/sqlite.rs","src/storage/postgres.rs","src/agent/loop.rs","src/tools/dispatch.rs","src/session/resume.rs",
  "crates/nanocode-gates/src/lib.rs","crates/nanocode-gatelog/src/codec.rs","crates/nanocode-store-sqlite/src/lib.rs","crates/nanocode-store-sql/src/pg.rs","packages/runtime/src/durable.ts","tests/crash_recovery.rs","benches/workload_t.rs","Cargo.toml",
  "SELECT","INSERT","UPDATE","DELETE","BEGIN","COMMIT","ROLLBACK","PRAGMA","CREATE","TABLE","INDEX","VALUES","WHERE","ORDER","LIMIT","WITHOUT",
  "ROWID","BLOB","INTEGER","TEXT","PRIMARY","KEY","FOREIGN","UNIQUE","TRANSACTION","IMMEDIATE","DEFERRED","WAL","FULL","NORMAL","CHECKPOINT","VACUUM",
  "checkpoint","snapshot","segment","manifest","compact","reopen","replay","evict","fence","epoch","lease","cursor","spill","chunk","frame","digest",
  "blake3","zstd","fastcdc","splitmix64","sha256","crc32","varint","leb128","protobuf","json","sse","http2","grpc","tcp","tls","fsync",
  "fdatasync","write_bytes","read_bytes","wchar","rchar","rows_read","rows_written","statements","bound_bytes","peak_rss_mb","heap_used","wasm_memory","isolate_limit","headroom","latency_ms","throughput",
  "INFO","DEBUG","WARN","ERROR","TRACE","PASS","FAIL","SKIP","OK","RUNNING","FINISHED","ABORTED","RETRY","TIMEOUT","COMMITTED","PERSISTED",
  "tool_use","tool_result","content_block","input_json_delta","text_delta","message_start","message_delta","message_stop","end_turn","stop_reason","usage","input_tokens","output_tokens","cache_read","cache_write","request_id",
  "session_id","turn_id","round_idx","call_idx","seq_no","root_seq","parent_id","batch_id","shard_id","worker_id","object_id","node_id","tx_id","lsn","offset","length",
  "0x0001","0x00ff","0x1000","0x4000","0x8000","2048","4096","8192","16384","32768","65536","131072","524288","2097152","2516582","134217728",
  "diff","index","@@","-142,7","+142,11","---","+++","a/src/gate.rs","b/src/gate.rs","assert_eq!","expect","unwrap","map_err","collect","iter","into_iter",
  "tokio::spawn","futures::join_all","Arc::clone","Mutex::lock","RwLock::read","AtomicU64","Ordering::AcqRel","Vec::with_capacity","HashMap::new","BTreeMap::new","BufWriter::new","File::sync_all","Connection::open","Pool::acquire","SqlHost::transaction","GateStore::append",
  "test_parallel_fanout","test_mid_turn_kill","test_2mib_spill","test_chunk_dedup","test_cold_resume","test_wal_checkpoint","test_orphan_cleanup","test_byte_retention","elapsed=1.42ms","elapsed=0.38ms","elapsed=4.91ms","status=200","status=204","bytes=8192","bytes=32768","bytes=131072",
  "worker","durable","object","sqlite","postgres","journal","append","truncate","verify","parity","stream","buffer","socket","handle","metric","sample",
];

export function nextU64(box) {
  box.s = (box.s + 0x9e3779b97f4a7c15n) & MASK64;
  let z = box.s;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  return (z ^ (z >> 31n)) & MASK64;
}

export function mix64(x) {
  const box = { s: x & MASK64 };
  return nextU64(box);
}

function hex16(v) {
  return (v & MASK64).toString(16).padStart(16, "0");
}

function b64_32(box) {
  // 32 base64url chars = 192 bits from 3 u64 draws (64 bits -> 10 chars * 3 + 2 extra)
  let out = "";
  const a = nextU64(box);
  const b = nextU64(box);
  const c = nextU64(box);
  for (let i = 0; i < 11; i++) out += B64[Number((a >> BigInt(i * 5)) & 63n)];
  for (let i = 0; i < 11; i++) out += B64[Number((b >> BigInt(i * 5)) & 63n)];
  for (let i = 0; i < 10; i++) out += B64[Number((c >> BigInt(i * 5)) & 63n)];
  return out;
}

function genStructured(seed, len) {
  const box = { s: seed & MASK64 };
  const parts = [];
  let total = 0;
  let tok = 0;
  while (total < len) {
    const w = VOCAB[Number(nextU64(box) & 255n)];
    const sep = tok === 0 ? "" : (tok % 12 === 0 ? "\n" : " ");
    parts.push(sep, w);
    total += sep.length + w.length;
    tok++;
  }
  const s = parts.join("");
  return s.length >= len ? s.slice(0, len) : s.padEnd(len, ".");
}

let SHARED_BASE = null;
function sharedBase64KiB() {
  if (SHARED_BASE === null) {
    SHARED_BASE = genStructured(0x5348415245445f42n, 65536);
  }
  return SHARED_BASE;
}

function genMutatedShared(seed, turn, round, callIdx, len) {
  const base = sharedBase64KiB();
  const baseOff = (round * 16384) % 32768;
  const slice = base.slice(baseOff, baseOff + len);
  const patchLen = Math.min(4096, len);
  const maxOff = Math.max(1, len - patchLen);
  const patchOff = ((turn * 4096 + round * 1024 + callIdx * 128) % maxOff);
  const patch = genStructured(seed, patchLen);
  return slice.slice(0, patchOff) + patch + slice.slice(patchOff + patchLen);
}

function genMixedEntropy(seed, len) {
  const box = { s: seed & MASK64 };
  const parts = [];
  let total = 0;
  let lineIdx = 0;
  while (total < len) {
    let line;
    if (lineIdx % 10 < 7) {
      let s = "";
      for (let i = 0; i < 10; i++) {
        if (i > 0) s += " ";
        s += VOCAB[Number(nextU64(box) & 255n)];
      }
      line = s + "\n";
    } else {
      const h1 = hex16(nextU64(box));
      const h2 = hex16(nextU64(box));
      const r = b64_32(box);
      line = "trace=" + h1 + ":" + h2 + " b64=" + r + "\n";
    }
    parts.push(line);
    total += line.length;
    lineIdx++;
  }
  const s = parts.join("");
  return s.length >= len ? s.slice(0, len) : s.padEnd(len, ".");
}

export function toolSpecT(turn, round, callIdx) {
  const turnNum = turn + 1;
  if (callIdx < 6) {
    const name = callIdx % 2 === 0 ? "read" : "grep";
    return {
      name,
      effect: "none",
      bytes: 8192,
      kind: "structured_code",
      input: name === "read"
        ? { path: "src/mod_" + turn + "_" + round + "_" + callIdx + ".rs" }
        : { pattern: "gate_t" + turn + "_r" + round + "_c" + callIdx, path: "src/" },
    };
  }
  if (callIdx === 6) {
    const isEdit = round === 1;
    return {
      name: isEdit ? "edit" : "read",
      effect: isEdit ? "external" : "none",
      bytes: 32768,
      kind: "mutated_shared",
      input: isEdit
        ? { path: "src/shared_engine.rs", patch: "turn_" + turn + "_r" + round }
        : { path: "src/shared_engine.rs", offset: round * 16384 },
    };
  }
  // callIdx === 7
  const isBash = round === 2;
  let bytes = 131072;
  if (isBash) {
    if (turnNum % 10 === 0) bytes = SPIKE_2_4_MIB;
    else if (turnNum % 10 === 5) bytes = BURST_512_KIB;
  }
  return {
    name: isBash ? "bash" : "grep",
    effect: isBash ? "external" : "none",
    bytes,
    kind: "mixed_entropy",
    input: isBash
      ? { cmd: "cargo test --package nanocode-gates -- turn_" + turn + "_r" + round }
      : { pattern: "trace_t" + turn + "_r" + round, path: "logs/" },
  };
}

export function toolOutputT(turn, round, callIdx) {
  const spec = toolSpecT(turn, round, callIdx);
  const seed = mix64(0x545f574f524b4c4fn ^ (BigInt(turn) << 32n) ^ (BigInt(round) << 16n) ^ BigInt(callIdx));
  const tag = hex16(mix64(seed ^ 0xcafebabe12345678n));
  const header = "[wt:t=" + turn + ":r=" + round + ":c=" + callIdx + ":kind=" + spec.kind + ":bytes=" + spec.bytes + "]\n";
  const footer = "\n[wt:end:" + turn + ":" + round + ":" + callIdx + ":" + tag + "]";
  const bodyLen = spec.bytes - header.length - footer.length;
  let body;
  if (spec.kind === "structured_code") {
    body = genStructured(seed, bodyLen);
  } else if (spec.kind === "mutated_shared") {
    body = genMutatedShared(seed, turn, round, callIdx, bodyLen);
  } else {
    body = genMixedEntropy(seed, bodyLen);
  }
  return header + body + footer;
}

export function promptTextT(turn) {
  const prefix = "Turn " + turn + ": run 3-round parallel audit (24 tools: grep, read, edit, bash) for batch " + turn + ". ";
  const body = genStructured(mix64(0x50524f4d50545f54n ^ BigInt(turn)), Math.max(0, PROMPT_BYTES_T - prefix.length));
  return (prefix + body).slice(0, PROMPT_BYTES_T);
}

export function answerTextT(turn) {
  const prefix = "Summary turn " + turn + ": completed 24 parallel tool calls across 3 rounds and verified state. ";
  const body = genStructured(mix64(0x414e535745525f54n ^ BigInt(turn)), Math.max(0, ANSWER_BYTES_T - prefix.length));
  return (prefix + body).slice(0, ANSWER_BYTES_T);
}

export function rawToolBytesForTurnT(turn) {
  let sum = 0;
  for (let r = 0; r < ROUNDS_PER_TURN; r++) {
    for (let c = 0; c < CALLS_PER_ROUND; c++) {
      sum += toolSpecT(turn, r, c).bytes;
    }
  }
  return sum;
}

export function rawToolBytesT(turns) {
  let sum = 0;
  for (let t = 0; t < turns; t++) sum += rawToolBytesForTurnT(t);
  return sum;
}

export function semanticPayloadBytesT(turns) {
  return rawToolBytesT(turns) + (PROMPT_BYTES_T + ANSWER_BYTES_T) * turns;
}

// Verify lossless post-resume tool-output retention directly from a resumed model request JSON/text.
// Extracts every [wt:t=T:r=R:c=C:kind=K:bytes=B] ... [wt:end:T:R:C:TAG] block and computes retained bytes vs expected.
export function verifyRetentionT(text, expectedTurns) {
  const expectedTotalBytes = rawToolBytesT(expectedTurns);
  const expectedTotalOutputs = expectedTurns * CALLS_PER_TURN;
  // Unescape JSON string escapes minimally if raw JSON was passed: count matches via regex on start/end sentinels
  // Even better: parse JSON if possible to get exact unescaped tool_result text strings!
  const toolTexts = [];
  let parsed = null;
  try { parsed = JSON.parse(text); } catch {}
  if (parsed && typeof parsed === "object") {
    const walk = (node) => {
      if (!node) return;
      if (typeof node === "string") {
        if (node.includes("[wt:t=")) toolTexts.push(node);
        return;
      }
      if (Array.isArray(node)) {
        for (const item of node) walk(item);
        return;
      }
      if (typeof node === "object") {
        // Anthropic tool_result or OpenAI function_call_output or generic content
        for (const v of Object.values(node)) walk(v);
      }
    };
    walk(parsed);
  } else {
    toolTexts.push(text);
  }

  const seen = new Map(); // "t:r:c" -> { retainedBytes, intact, expectedBytes }
  const startRe = /\[wt:t=(\d+):r=(\d+):c=(\d+):kind=([a-z_]+):bytes=(\d+)\]/g;
  for (const s of toolTexts) {
    startRe.lastIndex = 0;
    let m;
    while ((m = startRe.exec(s)) !== null) {
      const t = Number(m[1]), r = Number(m[2]), c = Number(m[3]), expectedBytes = Number(m[5]);
      if (t >= expectedTurns) continue;
      const key = t + ":" + r + ":" + c;
      const seed = mix64(0x545f574f524b4c4fn ^ (BigInt(t) << 32n) ^ (BigInt(r) << 16n) ^ BigInt(c));
      const tag = hex16(mix64(seed ^ 0xcafebabe12345678n));
      const endMarker = "[wt:end:" + t + ":" + r + ":" + c + ":" + tag + "]";
      const endIdx = s.indexOf(endMarker, m.index);
      let retainedBytes = 0;
      let intact = false;
      if (endIdx >= 0) {
        retainedBytes = (endIdx + endMarker.length) - m.index;
        intact = retainedBytes === expectedBytes;
      } else {
        // Truncated: count how many bytes of this tool output survived in this string
        retainedBytes = Math.min(expectedBytes, s.length - m.index);
      }
      const prev = seen.get(key);
      if (!prev || retainedBytes > prev.retainedBytes) {
        seen.set(key, { retainedBytes, intact, expectedBytes });
      }
    }
  }

  let retainedBytes = 0;
  let heldBytes = 0;
  let intactOutputs = 0;
  let truncatedOutputs = 0;
  for (const v of seen.values()) {
    retainedBytes += v.retainedBytes;
    heldBytes += v.expectedBytes;
    if (v.intact) intactOutputs++;
    else truncatedOutputs++;
  }
  // An output the resumed request doesn't carry was summarized away by compaction, as the harness compacts by design.
  const compactedOutputs = Math.max(0, expectedTotalOutputs - seen.size);
  return {
    expected_outputs: expectedTotalOutputs,
    present_outputs: seen.size,
    intact_outputs: intactOutputs,
    truncated_outputs: truncatedOutputs,
    compacted_outputs: compactedOutputs,
    expected_tool_bytes: expectedTotalBytes,
    held_tool_bytes: heldBytes,
    retained_tool_bytes: retainedBytes,
    // Of the outputs the resumed context holds, the share of their bytes that is intact; null when it holds none.
    output_retention_ratio: heldBytes > 0 ? Math.round((retainedBytes / heldBytes) * 10000) / 10000 : null,
    // The share of every output the run produced that the resumed context carries intact (small by design under compaction).
    context_output_share: expectedTotalBytes > 0 ? Math.round((retainedBytes / expectedTotalBytes) * 10000) / 10000 : 1,
  };
}

/**
 * Unified Workload T mid-turn crash-recovery parity evaluator shared across all drivers.
 *
 * state_parity verifies execution completeness and external side-effect safety:
 *   turn2_completed && turn3_completed && missing_tool_calls === 0 && duplicate_external_executions === 0
 * Output retention (output_retention_ratio) is tracked separately on the first resumed request
 * against the 2 completed pre-crash turns.
 */
export function evaluateCrashParity({ turn2Completed, turn3Completed, records, expectedTurns = 4 }) {
  const counts = new Map();
  const externalCounts = new Map();
  for (const rec of records) {
    const t = Number(rec.turn);
    const r = Number(rec.round);
    const c = Number(rec.call);
    const key = t + ":" + r + ":" + c;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const isExt = rec.effect === "external" || rec.external === true || toolSpecT(t, r, c).effect === "external";
    if (isExt) externalCounts.set(key, (externalCounts.get(key) ?? 0) + 1);
  }
  let dupTotal = 0;
  for (const n of counts.values()) if (n > 1) dupTotal += n - 1;
  let dupExternal = 0;
  for (const n of externalCounts.values()) if (n > 1) dupExternal += n - 1;
  let missing = 0;
  for (let t = 0; t < expectedTurns; t++) {
    for (let r = 0; r < ROUNDS_PER_TURN; r++) {
      for (let c = 0; c < CALLS_PER_ROUND; c++) {
        if (!counts.has(t + ":" + r + ":" + c)) missing++;
      }
    }
  }
  const t2 = Boolean(turn2Completed);
  const t3 = Boolean(turn3Completed);
  const stateParity = t2 && t3 && missing === 0 && dupExternal === 0;
  let behavior;
  if (stateParity && dupTotal === 0) {
    behavior = "exact_mid_turn_resume_zero_dupes";
  } else if (stateParity && dupTotal > 0) {
    behavior = "mid_turn_resume_replayed_safe_tools";
  } else if (t2 && t3 && dupExternal > 0) {
    behavior = "replayed_external_side_effect";
  } else if (!t2 && t3 && dupTotal === 0) {
    behavior = "abandoned_inflight_turn_idle_on_resume";
  } else if (!t2 && t3 && dupTotal > 0) {
    behavior = "abandoned_inflight_turn_with_duplicates";
  } else {
    behavior = "failed_resume_after_crash";
  }
  return {
    total_tool_executions: records.length,
    unique_tool_executions: counts.size,
    expected_tool_executions: expectedTurns * CALLS_PER_TURN,
    missing_tool_calls: missing,
    duplicate_tool_executions: dupTotal,
    duplicate_external_executions: dupExternal,
    turn2_completed: t2,
    turn3_completed: t3,
    state_parity: stateParity,
    crash_recovery_behavior: behavior,
  };
}
