//! Canonical Workload T (Heavy / Massive Parallel Tool-Calling Durability) generator.
//! Byte-for-byte identical to workload-t/workload_t.mjs and workload-t/wt_emit.c.

use std::sync::OnceLock;
use std::collections::HashMap;

pub const PROMPT_BYTES_T: usize = 200;
pub const ANSWER_BYTES_T: usize = 300;
pub const ROUNDS_PER_TURN: u64 = 3;
pub const CALLS_PER_ROUND: u64 = 8;
pub const CALLS_PER_TURN: u64 = ROUNDS_PER_TURN * CALLS_PER_ROUND;
pub const SPIKE_2_4_MIB: usize = 2_516_582;
pub const BURST_512_KIB: usize = 524_288;

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

pub const VOCAB: [&str; 256] = [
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

#[inline]
pub fn next_u64(state: &mut u64) -> u64 {
    *state = state.wrapping_add(0x9e37_79b9_7f4a_7c15);
    let mut z = *state;
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

#[inline]
pub fn mix64(x: u64) -> u64 {
    let mut s = x;
    next_u64(&mut s)
}

fn hex16(v: u64) -> String {
    format!("{v:016x}")
}

fn push_b64_32(state: &mut u64, out: &mut String) {
    let a = next_u64(state);
    let b = next_u64(state);
    let c = next_u64(state);
    for i in 0..11 {
        out.push(B64[((a >> (i * 5)) & 63) as usize] as char);
    }
    for i in 0..11 {
        out.push(B64[((b >> (i * 5)) & 63) as usize] as char);
    }
    for i in 0..10 {
        out.push(B64[((c >> (i * 5)) & 63) as usize] as char);
    }
}

fn gen_structured(seed: u64, len: usize) -> String {
    let mut state = seed;
    let mut out = String::with_capacity(len + 64);
    let mut tok: usize = 0;
    while out.len() < len {
        let w = VOCAB[(next_u64(&mut state) & 255) as usize];
        if tok > 0 {
            out.push(if tok % 12 == 0 { '\n' } else { ' ' });
        }
        out.push_str(w);
        tok += 1;
    }
    out.truncate(len);
    while out.len() < len {
        out.push('.');
    }
    out
}

fn shared_base_64kib() -> &'static str {
    static BASE: OnceLock<String> = OnceLock::new();
    BASE.get_or_init(|| gen_structured(0x5348_4152_4544_5f42, 65_536))
}

fn gen_mutated_shared(seed: u64, turn: u64, round: u64, call_idx: u64, len: usize) -> String {
    let base = shared_base_64kib();
    let base_off = ((round as usize) * 16_384) % 32_768;
    let slice = &base[base_off..base_off + len];
    let patch_len = 4096usize.min(len);
    let max_off = (len - patch_len).max(1);
    let patch_off = ((turn as usize) * 4096 + (round as usize) * 1024 + (call_idx as usize) * 128) % max_off;
    let patch = gen_structured(seed, patch_len);
    let mut out = String::with_capacity(len);
    out.push_str(&slice[..patch_off]);
    out.push_str(&patch);
    out.push_str(&slice[patch_off + patch_len..]);
    out
}

fn gen_mixed_entropy(seed: u64, len: usize) -> String {
    let mut state = seed;
    let mut out = String::with_capacity(len + 128);
    let mut line_idx: usize = 0;
    while out.len() < len {
        if line_idx % 10 < 7 {
            for i in 0..10 {
                if i > 0 {
                    out.push(' ');
                }
                out.push_str(VOCAB[(next_u64(&mut state) & 255) as usize]);
            }
            out.push('\n');
        } else {
            let h1 = next_u64(&mut state);
            let h2 = next_u64(&mut state);
            out.push_str(&format!("trace={h1:016x}:{h2:016x} b64="));
            push_b64_32(&mut state, &mut out);
            out.push('\n');
        }
        line_idx += 1;
    }
    out.truncate(len);
    while out.len() < len {
        out.push('.');
    }
    out
}

#[derive(Clone, Copy)]
pub struct ToolSpecT {
    pub name: &'static str,
    pub external: bool,
    pub bytes: usize,
    pub kind: &'static str,
}

pub fn tool_spec_t(turn: u64, round: u64, call_idx: u64) -> ToolSpecT {
    let turn_num = turn + 1;
    if call_idx < 6 {
        let name = if call_idx % 2 == 0 { "read" } else { "grep" };
        return ToolSpecT { name, external: false, bytes: 8192, kind: "structured_code" };
    }
    if call_idx == 6 {
        let is_edit = round == 1;
        return ToolSpecT {
            name: if is_edit { "edit" } else { "read" },
            external: is_edit,
            bytes: 32_768,
            kind: "mutated_shared",
        };
    }
    let is_bash = round == 2;
    let bytes = if is_bash {
        if turn_num % 10 == 0 {
            SPIKE_2_4_MIB
        } else if turn_num % 10 == 5 {
            BURST_512_KIB
        } else {
            131_072
        }
    } else {
        131_072
    };
    ToolSpecT {
        name: if is_bash { "bash" } else { "grep" },
        external: is_bash,
        bytes,
        kind: "mixed_entropy",
    }
}

pub fn tool_output_t(turn: u64, round: u64, call_idx: u64) -> String {
    let spec = tool_spec_t(turn, round, call_idx);
    let seed = mix64(0x545f_574f_524b_4c4f ^ (turn << 32) ^ (round << 16) ^ call_idx);
    let tag = hex16(mix64(seed ^ 0xcafe_babe_1234_5678));
    let header = format!("[wt:t={turn}:r={round}:c={call_idx}:kind={}:bytes={}]\n", spec.kind, spec.bytes);
    let footer = format!("\n[wt:end:{turn}:{round}:{call_idx}:{tag}]");
    let body_len = spec.bytes - header.len() - footer.len();
    let body = match spec.kind {
        "structured_code" => gen_structured(seed, body_len),
        "mutated_shared" => gen_mutated_shared(seed, turn, round, call_idx, body_len),
        _ => gen_mixed_entropy(seed, body_len),
    };
    let mut out = String::with_capacity(spec.bytes);
    out.push_str(&header);
    out.push_str(&body);
    out.push_str(&footer);
    out
}

pub fn prompt_text_t(turn: u64) -> String {
    let prefix = format!("Turn {turn}: run 3-round parallel audit (24 tools: grep, read, edit, bash) for batch {turn}. ");
    let rem = PROMPT_BYTES_T.saturating_sub(prefix.len());
    let body = gen_structured(mix64(0x5052_4f4d_5054_5f54 ^ turn), rem);
    let mut s = prefix;
    s.push_str(&body);
    s.truncate(PROMPT_BYTES_T);
    s
}

pub fn answer_text_t(turn: u64) -> String {
    let prefix = format!("Summary turn {turn}: completed 24 parallel tool calls across 3 rounds and verified state. ");
    let rem = ANSWER_BYTES_T.saturating_sub(prefix.len());
    let body = gen_structured(mix64(0x414e_5357_4552_5f54 ^ turn), rem);
    let mut s = prefix;
    s.push_str(&body);
    s.truncate(ANSWER_BYTES_T);
    s
}

pub fn raw_tool_bytes_for_turn_t(turn: u64) -> u64 {
    let mut sum = 0u64;
    for r in 0..ROUNDS_PER_TURN {
        for c in 0..CALLS_PER_ROUND {
            sum += tool_spec_t(turn, r, c).bytes as u64;
        }
    }
    sum
}

pub fn raw_tool_bytes_t(turns: u64) -> u64 {
    (0..turns).map(raw_tool_bytes_for_turn_t).sum()
}

pub fn semantic_payload_bytes_t(turns: u64) -> u64 {
    raw_tool_bytes_t(turns) + (PROMPT_BYTES_T + ANSWER_BYTES_T) as u64 * turns
}

pub struct RetentionStats {
    pub expected_outputs: u64,
    pub present_outputs: u64,
    pub intact_outputs: u64,
    pub truncated_outputs: u64,
    pub compacted_outputs: u64,
    pub expected_tool_bytes: u64,
    pub held_tool_bytes: u64,
    pub retained_tool_bytes: u64,
    pub output_retention_ratio: Option<f64>,
    pub context_output_share: f64,
}

fn collect_wt_strings<'a>(val: &'a serde_json::Value, out: &mut Vec<&'a str>) {
    match val {
        serde_json::Value::String(s) => {
            if s.contains("[wt:t=") {
                out.push(s.as_str());
            }
        }
        serde_json::Value::Array(arr) => {
            for v in arr {
                collect_wt_strings(v, out);
            }
        }
        serde_json::Value::Object(map) => {
            for v in map.values() {
                collect_wt_strings(v, out);
            }
        }
        _ => {}
    }
}

pub fn verify_retention_t(body: &[u8], expected_turns: u64) -> RetentionStats {
    let expected_total_bytes = raw_tool_bytes_t(expected_turns);
    let expected_total_outputs = expected_turns * CALLS_PER_TURN;
    let text = String::from_utf8_lossy(body);
    let parsed: Option<serde_json::Value> = serde_json::from_str(&text).ok();
    let mut tool_texts: Vec<&str> = Vec::new();
    if let Some(ref v) = parsed {
        collect_wt_strings(v, &mut tool_texts);
    } else {
        tool_texts.push(&text);
    }

    let mut seen: std::collections::HashMap<(u64, u64, u64), (usize, bool, usize)> = std::collections::HashMap::new();
    for s in tool_texts {
        let mut pos = 0usize;
        while let Some(rel) = s[pos..].find("[wt:t=") {
            let start = pos + rel;
            let Some(close_rel) = s[start..].find(']') else { break };
            let header = &s[start + 1..start + close_rel];
            pos = start + close_rel + 1;
            let mut t_opt = None;
            let mut r_opt = None;
            let mut c_opt = None;
            let mut b_opt = None;
            for part in header.split(':') {
                if let Some(v) = part.strip_prefix("t=") { t_opt = v.parse::<u64>().ok(); }
                else if let Some(v) = part.strip_prefix("r=") { r_opt = v.parse::<u64>().ok(); }
                else if let Some(v) = part.strip_prefix("c=") { c_opt = v.parse::<u64>().ok(); }
                else if let Some(v) = part.strip_prefix("bytes=") { b_opt = v.parse::<usize>().ok(); }
            }
            let (Some(t), Some(r), Some(c), Some(exp_b)) = (t_opt, r_opt, c_opt, b_opt) else { continue };
            if t >= expected_turns { continue; }
            let seed = mix64(0x545f_574f_524b_4c4f ^ (t << 32) ^ (r << 16) ^ c);
            let tag = hex16(mix64(seed ^ 0xcafe_babe_1234_5678));
            let end_marker = format!("[wt:end:{t}:{r}:{c}:{tag}]");
            let (ret_bytes, intact) = if let Some(end_rel) = s[start..].find(&end_marker) {
                let len = end_rel + end_marker.len();
                (len, len == exp_b)
            } else {
                (exp_b.min(s.len() - start), false)
            };
            let entry = seen.entry((t, r, c)).or_insert((0, false, exp_b));
            if ret_bytes > entry.0 {
                *entry = (ret_bytes, intact, exp_b);
            }
        }
    }

    let mut retained_bytes = 0u64;
    let mut held_bytes = 0u64;
    let mut intact_outputs = 0u64;
    let mut truncated_outputs = 0u64;
    for &(rb, intact, eb) in seen.values() {
        retained_bytes += rb as u64;
        held_bytes += eb as u64;
        if intact { intact_outputs += 1; } else { truncated_outputs += 1; }
    }
    let present_outputs = seen.len() as u64;
    // An output the resumed request doesn't carry was summarized away by compaction, as the harness compacts by design.
    let compacted_outputs = expected_total_outputs.saturating_sub(present_outputs);
    // Of the outputs the resumed context holds, the share of their bytes that is intact; none when it holds none.
    let ratio = (held_bytes > 0)
        .then(|| ((retained_bytes as f64 / held_bytes as f64) * 10000.0).round() / 10000.0);
    // The share of every output the run produced that the resumed context carries intact (small by design under compaction).
    let share = if expected_total_bytes > 0 {
        ((retained_bytes as f64 / expected_total_bytes as f64) * 10000.0).round() / 10000.0
    } else {
        1.0
    };
    RetentionStats {
        expected_outputs: expected_total_outputs,
        present_outputs,
        intact_outputs,
        truncated_outputs,
        compacted_outputs,
        expected_tool_bytes: expected_total_bytes,
        held_tool_bytes: held_bytes,
        retained_tool_bytes: retained_bytes,
        output_retention_ratio: ratio,
        context_output_share: share,
    }
}

#[derive(Debug, Clone)]
pub struct CrashRecord {
    pub turn: u64,
    pub round: u64,
    pub call: u64,
    pub external: bool,
}

#[derive(Debug, Clone)]
pub struct CrashParity {
    pub total_tool_executions: u64,
    pub unique_tool_executions: u64,
    pub expected_tool_executions: u64,
    pub missing_tool_calls: u64,
    pub duplicate_tool_executions: u64,
    pub duplicate_external_executions: u64,
    pub turn2_completed: bool,
    pub turn3_completed: bool,
    pub state_parity: bool,
    pub crash_recovery_behavior: &'static str,
}

pub fn evaluate_crash_parity(
    turn2_completed: bool,
    turn3_completed: bool,
    records: &[CrashRecord],
    expected_turns: u64,
) -> CrashParity {
    let mut counts: HashMap<(u64, u64, u64), u64> = HashMap::new();
    let mut ext_counts: HashMap<(u64, u64, u64), u64> = HashMap::new();
    for rec in records {
        let key = (rec.turn, rec.round, rec.call);
        *counts.entry(key).or_insert(0) += 1;
        let is_ext = rec.external || tool_spec_t(rec.turn, rec.round, rec.call).external;
        if is_ext {
            *ext_counts.entry(key).or_insert(0) += 1;
        }
    }
    let dup_total: u64 = counts.values().map(|&n| n.saturating_sub(1)).sum();
    let dup_ext: u64 = ext_counts.values().map(|&n| n.saturating_sub(1)).sum();
    let mut missing: u64 = 0;
    for t in 0..expected_turns {
        for r in 0..ROUNDS_PER_TURN {
            for c in 0..CALLS_PER_ROUND {
                if !counts.contains_key(&(t, r, c)) {
                    missing += 1;
                }
            }
        }
    }
    let state_parity = turn2_completed && turn3_completed && missing == 0 && dup_ext == 0;
    let behavior = if state_parity && dup_total == 0 {
        "exact_mid_turn_resume_zero_dupes"
    } else if state_parity && dup_total > 0 {
        "mid_turn_resume_replayed_safe_tools"
    } else if turn2_completed && turn3_completed && dup_ext > 0 {
        "replayed_external_side_effect"
    } else if !turn2_completed && turn3_completed && dup_total == 0 {
        "abandoned_inflight_turn_idle_on_resume"
    } else if !turn2_completed && turn3_completed && dup_total > 0 {
        "abandoned_inflight_turn_with_duplicates"
    } else {
        "failed_resume_after_crash"
    };
    CrashParity {
        total_tool_executions: records.len() as u64,
        unique_tool_executions: counts.len() as u64,
        expected_tool_executions: expected_turns * CALLS_PER_TURN,
        missing_tool_calls: missing,
        duplicate_tool_executions: dup_total,
        duplicate_external_executions: dup_ext,
        turn2_completed,
        turn3_completed,
        state_parity,
        crash_recovery_behavior: behavior,
    }
}
