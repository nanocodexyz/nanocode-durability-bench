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

// The generators below write ASCII straight into a reused byte buffer with a 32-bit SplitMix64, so a 2.4 MiB tool
// output costs one string of its own size rather than megabytes of BigInts, token strings and joined arrays in the
// isolate the run measures. Output bytes are unchanged (the BigInt nextU64 above is the reference).
const VOCAB_BYTES = VOCAB.map((word) => Uint8Array.from(word, (ch) => ch.charCodeAt(0)));
const B64_BYTES = Uint8Array.from(B64, (ch) => ch.charCodeAt(0));
const HEX_BYTES = Uint8Array.from("0123456789abcdef", (ch) => ch.charCodeAt(0));
const NL = 10, SP = 32, DOT = 46;
const TRACE = Uint8Array.from("trace=", (ch) => ch.charCodeAt(0));
const B64_TAG = Uint8Array.from(" b64=", (ch) => ch.charCodeAt(0));
const TEXT = new TextDecoder();
const TWO32 = 4294967296;

class Mix {
  constructor(seed) {
    this.sh = Number((seed >> 32n) & 0xffffffffn);
    this.sl = Number(seed & 0xffffffffn);
    this.hi = 0;
    this.lo = 0;
  }
  next() {
    const sl = this.sl + 0x7f4a7c15;
    this.sl = sl >>> 0;
    this.sh = (this.sh + 0x9e3779b9 + (sl >= TWO32 ? 1 : 0)) >>> 0;
    let h = this.sh, l = this.sl;
    l = (l ^ ((l >>> 30) | (h << 2))) >>> 0; h = (h ^ (h >>> 30)) >>> 0;
    this.mul(h, l, 0xbf58476d, 0x1ce4e5b9); h = this.hi; l = this.lo;
    l = (l ^ ((l >>> 27) | (h << 5))) >>> 0; h = (h ^ (h >>> 27)) >>> 0;
    this.mul(h, l, 0x94d049bb, 0x133111eb); h = this.hi; l = this.lo;
    this.lo = (l ^ ((l >>> 31) | (h << 1))) >>> 0;
    this.hi = (h ^ (h >>> 31)) >>> 0;
  }
  mul(h, l, ch, cl) {
    const a0 = l & 0xffff, a1 = l >>> 16, b0 = cl & 0xffff, b1 = cl >>> 16;
    const mid = a0 * b1 + a1 * b0;
    const low = a0 * b0 + (mid % 65536) * 65536;
    const carry = Math.floor(low / TWO32);
    this.lo = low >>> 0;
    this.hi = (a1 * b1 + Math.floor(mid / 65536) + carry + Math.imul(h, cl) + Math.imul(l, ch)) >>> 0;
  }
  bits6(word, at) {
    const h = word === 0 ? this.ah : word === 1 ? this.bh : this.chh;
    const l = word === 0 ? this.al : word === 1 ? this.bl : this.cl;
    if (at + 6 <= 32) return (l >>> at) & 63;
    if (at >= 32) return (h >>> (at - 32)) & 63;
    return ((l >>> at) | (h << (32 - at))) & 63;
  }
}

let SCRATCH = new Uint8Array(1 << 16);
function scratch(bytes) {
  if (SCRATCH.length < bytes) SCRATCH = new Uint8Array(Math.max(bytes, SCRATCH.length * 2));
  return SCRATCH;
}

function putAscii(buf, at, text) {
  for (let i = 0; i < text.length; i++) buf[at + i] = text.charCodeAt(i);
  return at + text.length;
}

function put(buf, at, end, bytes) {
  const n = Math.min(bytes.length, end - at);
  if (n === bytes.length) buf.set(bytes, at);
  else buf.set(bytes.subarray(0, n), at);
  return at + n;
}

function hexInto(buf, at, end, h, l) {
  for (let i = 7; i >= 0 && at < end; i--) buf[at++] = HEX_BYTES[(h >>> (i * 4)) & 15];
  for (let i = 7; i >= 0 && at < end; i--) buf[at++] = HEX_BYTES[(l >>> (i * 4)) & 15];
  return at;
}

function structuredInto(buf, at, len, seed) {
  const mix = new Mix(seed & MASK64);
  const end = at + len;
  let tok = 0;
  while (at < end) {
    mix.next();
    const word = VOCAB_BYTES[mix.lo & 255];
    if (tok !== 0) buf[at++] = tok % 12 === 0 ? NL : SP;
    if (at < end) at = put(buf, at, end, word);
    tok++;
  }
}

function mixedInto(buf, at, len, seed) {
  const mix = new Mix(seed & MASK64);
  const end = at + len;
  let line = 0;
  while (at < end) {
    if (line % 10 < 7) {
      for (let i = 0; i < 10 && at < end; i++) {
        if (i > 0) buf[at++] = SP;
        mix.next();
        if (at < end) at = put(buf, at, end, VOCAB_BYTES[mix.lo & 255]);
      }
      if (at < end) buf[at++] = NL;
    } else {
      at = put(buf, at, end, TRACE);
      mix.next();
      at = hexInto(buf, at, end, mix.hi, mix.lo);
      if (at < end) buf[at++] = 58;
      mix.next();
      at = hexInto(buf, at, end, mix.hi, mix.lo);
      at = put(buf, at, end, B64_TAG);
      mix.next(); mix.ah = mix.hi; mix.al = mix.lo;
      mix.next(); mix.bh = mix.hi; mix.bl = mix.lo;
      mix.next(); mix.chh = mix.hi; mix.cl = mix.lo;
      for (let i = 0; i < 11 && at < end; i++) buf[at++] = B64_BYTES[mix.bits6(0, i * 5)];
      for (let i = 0; i < 11 && at < end; i++) buf[at++] = B64_BYTES[mix.bits6(1, i * 5)];
      for (let i = 0; i < 10 && at < end; i++) buf[at++] = B64_BYTES[mix.bits6(2, i * 5)];
      if (at < end) buf[at++] = NL;
    }
    line++;
  }
}

let SHARED_BASE = null;
function sharedBase64KiB() {
  if (SHARED_BASE === null) {
    SHARED_BASE = new Uint8Array(65536);
    structuredInto(SHARED_BASE, 0, 65536, 0x5348415245445f42n);
  }
  return SHARED_BASE;
}

function mutatedInto(buf, at, len, seed, turn, round, callIdx) {
  const base = sharedBase64KiB();
  const baseOff = (round * 16384) % 32768;
  const patchLen = Math.min(4096, len);
  const maxOff = Math.max(1, len - patchLen);
  const patchOff = ((turn * 4096 + round * 1024 + callIdx * 128) % maxOff);
  buf.set(base.subarray(baseOff, baseOff + patchOff), at);
  structuredInto(buf, at + patchOff, patchLen, seed);
  buf.set(base.subarray(baseOff + patchOff + patchLen, baseOff + len), at + patchOff + patchLen);
}

function genStructured(seed, len) {
  const buf = scratch(len);
  structuredInto(buf, 0, len, seed);
  return TEXT.decode(buf.subarray(0, len));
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

function endTag(seed) {
  return mix64(seed ^ 0xcafebabe12345678n).toString(16).padStart(16, "0");
}

export function toolOutputT(turn, round, callIdx) {
  const spec = toolSpecT(turn, round, callIdx);
  const seed = mix64(0x545f574f524b4c4fn ^ (BigInt(turn) << 32n) ^ (BigInt(round) << 16n) ^ BigInt(callIdx));
  const tag = endTag(seed);
  const header = "[wt:t=" + turn + ":r=" + round + ":c=" + callIdx + ":kind=" + spec.kind + ":bytes=" + spec.bytes + "]\n";
  const footer = "\n[wt:end:" + turn + ":" + round + ":" + callIdx + ":" + tag + "]";
  const bodyLen = spec.bytes - header.length - footer.length;
  const buf = scratch(spec.bytes);
  const at = putAscii(buf, 0, header);
  if (spec.kind === "structured_code") {
    structuredInto(buf, at, bodyLen, seed);
  } else if (spec.kind === "mutated_shared") {
    mutatedInto(buf, at, bodyLen, seed, turn, round, callIdx);
  } else {
    mixedInto(buf, at, bodyLen, seed);
  }
  putAscii(buf, at + bodyLen, footer);
  return TEXT.decode(buf.subarray(0, spec.bytes));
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

export const RETENTION_DECODE_MAX = 150_000_000;
const RETENTION_TD = new TextDecoder();

export function verifyRetentionBytesT(bytes, expectedTurns) {
  if (bytes.length > RETENTION_DECODE_MAX) return { skipped: "body_too_large", bytes: bytes.length };
  return verifyRetentionT(RETENTION_TD.decode(bytes), expectedTurns);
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
      const tag = endTag(seed);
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
