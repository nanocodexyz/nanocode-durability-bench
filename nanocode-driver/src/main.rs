//! nanocode driver for the single-source durability bench (SPEC.md): workload W over nanocode's real Claude agent
//! loop, one arm per store.
//!
//!   nanocode-driver --arm ARM --mode run|fsync|resume|idle|start --turns N --dir DIR [--url postgres://...] [--idle K]
//!
//! Arms: nc-mem, nc-gatelog-sqlite-strict, nc-gatelog-sqlite-process, nc-gatelog-pg-strict, nc-gatelog-pg-process.
//! The Postgres guarantee (synchronous_commit) is set on the database by run.py; this
//! binary only connects. fsyncs, WAL bytes, server rows and server memory are measured outside it (run.py).
use std::{
    cell::OnceCell,
    future::poll_fn,
    io::Write as _,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, OnceLock,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

use nanocode::{
    Agent, Claude, ClaudeClient, DurableAgentExt, PromptRequest,
    claude::{
        ClaudeToolReply, ClaudeTools, ToolDefinition, ToolResultContent,
        durability::ClaudeExtract,
        transport::{HttpError, HttpFuture, HttpRequest, HttpResponse, HttpTransport},
    },
    durability::{DurableSession, SharedStore},
    session_host::{Submission, Submitted, TurnLog, TurnState},
};
use nanocode_durability_core::{
    Settle, Sql, SqlAccess, SqlDialect, SqlParam, SqlQuery, SqlRow, SqlSink, SqlStatement, StoreError,
    StoreFuture,
};
use nanocode_gatelog::{AtRisk, Codec, Dictionary, LEVEL_MIN, Level, MemoryGates, SqlGates, ThinkingRetention};
use nanocode_gates::{GateConfig, GateFacts, GateStateStore, Policy, SharedGates, Window};
use nanocode_store_sql::{PgOptions, PgPool, PgSql};
use nanocode_store_sqlite::Synchronous;
use nanocode_sync::oneshot;
use nanocode_tool_host::effects::EffectClass;
use serde_json::{Value, json};

mod workload_t;
mod workload_f;

type Res<T> = Result<T, String>;

const HARNESS: &str = "nanocode";
const COMMIT: &str = match option_env!("NANOCODE_COMMIT") {
    Some(commit) => commit,
    None => "unknown",
};
const MODEL: &str = "claude-sonnet-4-6";
const SESSION: &str = "0190f5a2-7c1e-7000-8000-00000000b001";
const TOOL: &str = "read";
const SQLITE_FILE: &str = "nanocode.sqlite";
const TIMEOUT: Duration = Duration::from_secs(600);
const TOOL_OUTPUT_BYTES: usize = 1200;
const ANSWER_BYTES: usize = 300;
const PROMPT_BYTES: usize = 200;
const COMPACT_SUMMARY_BYTES: usize = 600;
const COMPACT_EVERY_DEFAULT: u64 = 200;
const RAW_HEADER_BYTES: u64 = 4750;
const RAW_TURN_BYTES: u64 = 480;
const RAW_COMPACT_BYTES: u64 = 350;
const CONTEXT_WINDOW_TOKENS: u64 = 200_000;
const SEEN_TURNS: u64 = 64;

static START: OnceLock<Instant> = OnceLock::new();

fn since_main_ms() -> f64 {
    START.get().map_or(0.0, |start| start.elapsed().as_secs_f64() * 1e3)
}

/// ms from BENCH_T0_NS (CLOCK_REALTIME ns, set by run.py right before it spawns this process) to now.
fn exec_ms() -> Option<f64> {
    let t0: u128 = std::env::var("BENCH_T0_NS").ok()?.parse().ok()?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).ok()?.as_nanos();
    Some(now.saturating_sub(t0) as f64 / 1e6)
}

// ---------------------------------------------------------------- workload W text (SPEC.md)

fn filler(seed: &str, bytes: usize) -> String {
    let words = [
        "ledger", "settlement", "payout", "invoice", "batch", "transfer", "account", "routing", "currency", "balance",
        "receipt", "merchant", "network", "fee", "window", "report",
    ];
    let mut text = String::with_capacity(bytes + 16);
    text.push_str(seed);
    let mut at = seed.len();
    while text.len() < bytes {
        text.push(' ');
        text.push_str(words[at % words.len()]);
        at = at.wrapping_mul(31).wrapping_add(7);
    }
    text.truncate(bytes);
    text
}

fn prompt_text(turn: u64) -> String {
    filler(&format!("Turn {turn}: please read the settlement notes for batch {turn} and summarize"), PROMPT_BYTES)
}

fn tool_output() -> &'static str {
    static OUTPUT: OnceLock<String> = OnceLock::new();
    OUTPUT.get_or_init(|| filler("Settlement notes v1.", TOOL_OUTPUT_BYTES))
}

const HETERO_DIRS: &[&str] = &[
    "crates/runtime/gates/src", "crates/core/gatelog/src", "crates/store/sqlite/src", "crates/store/pg/src",
    "services/ledger/internal", "services/settlement/pkg", "services/router/handlers", "packages/worker/src",
    "packages/durable/src", "packages/sync/src", "cmd/sequencer/rpc", "cmd/validator/net",
    "apps/console/server", "apps/gateway/edge", "lib/consensus/wal", "lib/telemetry/export",
];
const HETERO_MODULES: &[&str] = &[
    "checkpoint", "reconciler", "dispatcher", "compactor", "validator", "sequencer", "wal_reader", "snapshot",
    "batcher", "verifier", "router", "scheduler", "journal", "ingestor", "indexer", "flusher",
];
const HETERO_VERBS: &[&str] = &[
    "apply", "verify", "commit", "replay", "flush", "dispatch", "reconcile", "decode",
    "encode", "compact", "promote", "drain", "acquire", "seal", "checkpoint", "recover",
];
const HETERO_NOUNS: &[&str] = &[
    "frame", "segment", "batch", "epoch", "cursor", "envelope", "receipt", "digest",
    "shard", "window", "lease", "manifest", "snapshot", "delta", "record", "cursor_page",
];
const HETERO_SERVICES: &[&str] = &[
    "gate-writer", "wal-sync", "tx-router", "batch-settler", "state-fold", "edge-proxy",
    "rpc-ingest", "pg-pool", "sqlite-host", "blob-store", "event-bus", "lease-mgr",
];
const HETERO_LEVELS: &[&str] = &["INFO", "WARN", "ERROR", "DEBUG"];
const HETERO_ERRORS: &[&str] = &[
    "deadline exceeded waiting for quorum",
    "checksum mismatch on tail frame",
    "busy timeout acquiring write lease",
    "sequence gap detected during replay",
    "connection reset by upstream peer",
    "page cache pressure above watermark",
    "codec dictionary version skew",
    "stale fencing token rejected",
    "wal checkpoint deferred by active reader",
    "backpressure threshold crossed",
    "snapshot header crc verification failed",
    "partial write recovered from journal",
];
const HETERO_REGIONS: &[&str] = &[
    "us-east-1", "us-west-2", "eu-central-1", "eu-west-1",
    "ap-northeast-1", "ap-southeast-1", "us-central-1", "ca-central-1",
];
const HETERO_STATUS: &[u32] = &[200, 201, 202, 204, 409, 429, 502, 503];
const HETERO_EXTS: &[&str] = &["rs", "ts", "go"];

/// Deterministic unique 1,200-byte realistic code + structured log output for Workload H (identical byte-for-byte to JS w.mjs).
fn hetero_tool_output(turn: u64) -> String {
    use std::fmt::Write as _;
    let t = turn as u32;
    let mut state = t.wrapping_mul(0x9e37_79b9).wrapping_add(0x85eb_ca6b);
    if state == 0 {
        state = 0x6d2b_79f5;
    }
    let next_u32 = |s: &mut u32| -> u32 {
        let mut x = *s;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        *s = x;
        x
    };
    let pick_str = |s: &mut u32, arr: &'static [&'static str]| -> &'static str {
        arr[(next_u32(s) as usize) % arr.len()]
    };
    let range = |s: &mut u32, lo: u32, hi: u32| -> u32 {
        lo + (next_u32(s) % (hi - lo))
    };
    let hex8 = |s: &mut u32| -> String {
        format!("{:08x}", next_u32(s))
    };
    let hex_words = |s: &mut u32, n: usize| -> String {
        let mut buf = String::with_capacity(n * 8);
        for _ in 0..n {
            let _ = write!(buf, "{:08x}", next_u32(s));
        }
        buf
    };

    let _ = next_u32(&mut state);
    let _ = next_u32(&mut state);

    let lang = (t % 3) as usize;
    let ext = HETERO_EXTS[lang];
    let dir = pick_str(&mut state, HETERO_DIRS);
    let mod_name = pick_str(&mut state, HETERO_MODULES);
    let verb = pick_str(&mut state, HETERO_VERBS);
    let noun = pick_str(&mut state, HETERO_NOUNS);
    let line_start = range(&mut state, 12, 640);
    let line_end = line_start + range(&mut state, 18, 48);
    let commit = hex_words(&mut state, 5);

    let mut out = String::with_capacity(TOOL_OUTPUT_BYTES + 256);
    let _ = writeln!(out, "// path: {dir}/{mod_name}.{ext}:{line_start}-{line_end} commit={commit} seq={turn}");

    let limit = range(&mut state, 64, 4096);
    let timeout_ms = range(&mut state, 50, 2500);
    let retries = range(&mut state, 1, 8);
    let shard = range(&mut state, 0, 64);
    let tag = hex8(&mut state);
    let err_msg = pick_str(&mut state, HETERO_ERRORS);
    let svc = pick_str(&mut state, HETERO_SERVICES);
    let region = pick_str(&mut state, HETERO_REGIONS);

    if lang == 0 {
        let _ = writeln!(out, "pub async fn {verb}_{noun}(ctx: &mut Context, shard: u16, limit: usize) -> Result<u64, Error> {{");
        let _ = writeln!(out, "    let token = format!(\"{svc}-{region}-{tag}\");");
        let _ = writeln!(out, "    let deadline_ms = {timeout_ms}_u64;");
        let _ = writeln!(out, "    if limit > {limit} || shard == {shard} {{");
        let _ = writeln!(out, "        return Err(Error::new(\"{err_msg}\", token, deadline_ms));");
        let _ = writeln!(out, "    }}");
        let _ = writeln!(out, "    let mut applied = 0_u64;");
        let _ = writeln!(out, "    for attempt in 0..{retries} {{");
        let _ = writeln!(out, "        applied = ctx.commit_frame(shard, attempt, limit).await?;");
        let _ = writeln!(out, "    }}");
        let _ = writeln!(out, "    Ok(applied)");
        let _ = writeln!(out, "}}");
    } else if lang == 1 {
        let _ = writeln!(out, "export async function {verb}_{noun}(ctx: Context, shard: number, limit: number): Promise<number> {{");
        let _ = writeln!(out, "  const token = \"{svc}-{region}-{tag}\";");
        let _ = writeln!(out, "  const deadlineMs = {timeout_ms};");
        let _ = writeln!(out, "  if (limit > {limit} || shard === {shard}) {{");
        let _ = writeln!(out, "    throw new Error(\"{err_msg}: \" + token + \" (\" + deadlineMs + \"ms)\");");
        let _ = writeln!(out, "  }}");
        let _ = writeln!(out, "  let applied = 0;");
        let _ = writeln!(out, "  for (let attempt = 0; attempt < {retries}; attempt++) {{");
        let _ = writeln!(out, "    applied = await ctx.commitFrame(shard, attempt, limit);");
        let _ = writeln!(out, "  }}");
        let _ = writeln!(out, "  return applied;");
        let _ = writeln!(out, "}}");
    } else {
        let _ = writeln!(out, "func (c *Context) {verb}_{noun}(shard uint16, limit int) (uint64, error) {{");
        let _ = writeln!(out, "    token := \"{svc}-{region}-{tag}\"");
        let _ = writeln!(out, "    deadlineMs := {timeout_ms}");
        let _ = writeln!(out, "    if limit > {limit} || shard == {shard} {{");
        let _ = writeln!(out, "        return 0, fmt.Errorf(\"{err_msg}: %s (%dms)\", token, deadlineMs)");
        let _ = writeln!(out, "    }}");
        let _ = writeln!(out, "    var applied uint64");
        let _ = writeln!(out, "    for attempt := 0; attempt < {retries}; attempt++ {{");
        let _ = writeln!(out, "        applied = c.CommitFrame(shard, attempt, limit)");
        let _ = writeln!(out, "    }}");
        let _ = writeln!(out, "    return applied, nil");
        let _ = writeln!(out, "}}");
    }

    let mut iter: u32 = 0;
    while out.len() < TOOL_OUTPUT_BYTES {
        let mon = 1 + (next_u32(&mut state) % 12);
        let day = 1 + (next_u32(&mut state) % 28);
        let hr = next_u32(&mut state) % 24;
        let min = next_u32(&mut state) % 60;
        let sec = next_u32(&mut state) % 60;
        let ms = next_u32(&mut state) % 1000;
        let lvl = pick_str(&mut state, HETERO_LEVELS);
        let req = hex_words(&mut state, 2);
        if iter % 2 == 0 {
            let span = hex8(&mut state);
            let lsvc = pick_str(&mut state, HETERO_SERVICES);
            let lverb = pick_str(&mut state, HETERO_VERBS);
            let lnoun = pick_str(&mut state, HETERO_NOUNS);
            let status = HETERO_STATUS[(next_u32(&mut state) as usize) % HETERO_STATUS.len()];
            let lat_whole = range(&mut state, 0, 450);
            let lat_frac = range(&mut state, 0, 1000);
            let bytes = range(&mut state, 128, 65536);
            let ip3 = range(&mut state, 1, 255);
            let ip4 = range(&mut state, 1, 255);
            let port = range(&mut state, 4000, 9999);
            let _ = writeln!(
                out,
                "2026-{mon:02}-{day:02}T{hr:02}:{min:02}:{sec:02}.{ms:03}Z {lvl} svc={lsvc} op={lverb}_{lnoun} req={req} span={span} status={status} lat_ms={lat_whole}.{lat_frac:03} bytes={bytes} peer=10.42.{ip3}.{ip4}:{port}"
            );
        } else {
            let ldir = pick_str(&mut state, HETERO_DIRS);
            let lmod = pick_str(&mut state, HETERO_MODULES);
            let lline = range(&mut state, 10, 950);
            let lerr = pick_str(&mut state, HETERO_ERRORS);
            let lret = range(&mut state, 0, 6);
            let lshard = range(&mut state, 0, 64);
            let _ = writeln!(
                out,
                "2026-{mon:02}-{day:02}T{hr:02}:{min:02}:{sec:02}.{ms:03}Z {lvl} src={ldir}/{lmod}.{ext}:{lline} req={req} msg=\"{lerr}\" retry={lret} shard={lshard}"
            );
        }
        iter += 1;
    }
    out.truncate(TOOL_OUTPUT_BYTES - 1);
    out.push('\n');
    out
}

fn parse_turn_from_tail(tail: &[u8]) -> Option<u64> {
    let owned;
    let s = match std::str::from_utf8(tail) {
        Ok(s) => s,
        Err(_) => {
            owned = String::from_utf8_lossy(tail);
            owned.as_ref()
        }
    };
    let needle = ": please read the settlement notes for batch ";
    let pos = s.rfind(needle)?;
    let prefix = &s[..pos];
    let start = prefix.rfind("Turn ")?;
    prefix[start + 5..].parse::<u64>().ok()
}

fn answer() -> &'static str {
    static ANSWER: OnceLock<String> = OnceLock::new();
    ANSWER.get_or_init(|| filler("Summary: the batch settled on time.", ANSWER_BYTES))
}

fn compact_summary() -> &'static str {
    static SUMMARY: OnceLock<String> = OnceLock::new();
    SUMMARY.get_or_init(|| filler("Compaction summary: prior settlement batches reconciled.", COMPACT_SUMMARY_BYTES))
}

fn raw_payload_bytes(turns: u64, compactions: u64) -> u64 {
    RAW_HEADER_BYTES + RAW_TURN_BYTES * turns + RAW_COMPACT_BYTES * compactions
}

fn semantic_payload_bytes(turns: u64, compactions: u64) -> u64 {
    (PROMPT_BYTES + TOOL_OUTPUT_BYTES + ANSWER_BYTES) as u64 * turns + COMPACT_SUMMARY_BYTES as u64 * compactions
}

fn has_bytes(haystack: &[u8], needle: &[u8]) -> bool {
    !needle.is_empty() && haystack.windows(needle.len()).any(|window| window == needle)
}

const EDGE: usize = 8192;

/// The first and last EDGE bytes of a request body (the whole body when it is at most 2 x EDGE) and its length.
struct Edges {
    head: Vec<u8>,
    tail: Vec<u8>,
    len: u64,
}

impl Edges {
    fn of(body: &[u8]) -> Self {
        let mut edges = Self { head: Vec::new(), tail: Vec::with_capacity(2 * EDGE), len: 0 };
        edges.push(body);
        edges
    }

    /// Keeps the first 2 x EDGE and the last EDGE bytes with slice copies, so a chunk costs at most one EDGE copy
    /// however long the body is.
    fn push(&mut self, chunk: &[u8]) {
        self.len += chunk.len() as u64;
        let room = (2 * EDGE).saturating_sub(self.head.len()).min(chunk.len());
        self.head.extend_from_slice(&chunk[..room]);
        if chunk.len() >= EDGE {
            self.tail.clear();
            self.tail.extend_from_slice(&chunk[chunk.len() - EDGE..]);
        } else {
            self.tail.extend_from_slice(chunk);
            let over = self.tail.len().saturating_sub(EDGE);
            self.tail.drain(..over);
        }
    }

    /// O(1) check for top-level JSON keys near the start or end of a Messages API request body.
    fn has_key(&mut self, needle: &[u8]) -> bool {
        if self.len <= (2 * EDGE) as u64 {
            return has_bytes(&self.head, needle);
        }
        has_bytes(&self.head[..EDGE], needle) || has_bytes(&self.tail, needle)
    }
}

// ---------------------------------------------------------------- process metrics

#[derive(Clone, Copy, Default, Debug)]
struct Io {
    rchar: u64,
    wchar: u64,
    read_bytes: u64,
    write_bytes: u64,
    cancelled_write_bytes: u64,
}

fn io() -> Io {
    let mut out = Io::default();
    if let Ok(text) = std::fs::read_to_string("/proc/self/io") {
        for line in text.lines() {
            let Some((key, value)) = line.split_once(':') else { continue };
            let value = value.trim().parse().unwrap_or(0);
            match key {
                "rchar" => out.rchar = value,
                "wchar" => out.wchar = value,
                "read_bytes" => out.read_bytes = value,
                "write_bytes" => out.write_bytes = value,
                "cancelled_write_bytes" => out.cancelled_write_bytes = value,
                _ => {}
            }
        }
    }
    out
}

/// On-CPU seconds of every thread, summed from /proc/self/task/*/schedstat's first field (nanoseconds), so short turn
/// loops are not rounded to the 10 ms ticks of /proc/self/stat.
fn self_cpu_s() -> f64 {
    let Ok(tasks) = std::fs::read_dir("/proc/self/task") else { return 0.0 };
    let mut ns: u64 = 0;
    for task in tasks.flatten() {
        if let Ok(text) = std::fs::read_to_string(task.path().join("schedstat")) {
            ns += text.split_whitespace().next().and_then(|v| v.parse::<u64>().ok()).unwrap_or(0);
        }
    }
    ns as f64 / 1e9
}

fn status_kib(field: &str) -> u64 {
    std::fs::read_to_string("/proc/self/status")
        .ok()
        .and_then(|text| {
            text.lines()
                .find(|line| line.starts_with(field))
                .and_then(|line| line.split_whitespace().nth(1))
                .and_then(|value| value.parse().ok())
        })
        .unwrap_or(0)
}

fn dir_bytes(path: &Path) -> u64 {
    let Ok(meta) = std::fs::symlink_metadata(path) else { return 0 };
    if meta.is_file() {
        return meta.len();
    }
    if !meta.is_dir() {
        return 0;
    }
    std::fs::read_dir(path).map(|entries| entries.flatten().map(|entry| dir_bytes(&entry.path())).sum()).unwrap_or(0)
}

fn percentile(sorted: &[f64], fraction: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    let rank = ((sorted.len() as f64) * fraction).ceil() as usize;
    sorted[rank.clamp(1, sorted.len()) - 1]
}

fn r3(value: f64) -> f64 {
    (value * 1000.0).round() / 1000.0
}

// ---------------------------------------------------------------- SQL counters (both hosts)

#[derive(Default)]
struct Counts {
    calls: AtomicU64,
    writes: AtomicU64,
    statements: AtomicU64,
    write_statements: AtomicU64,
    bound_bytes: AtomicU64,
    rows_written: AtomicU64,
    rows_read: AtomicU64,
    bytes_read: AtomicU64,
}

#[derive(Clone, Copy, Default, Debug)]
struct Snap {
    calls: u64,
    writes: u64,
    statements: u64,
    write_statements: u64,
    bound_bytes: u64,
    rows_written: u64,
    rows_read: u64,
    bytes_read: u64,
}

impl Counts {
    fn snap(&self) -> Snap {
        let l = |a: &AtomicU64| a.load(Ordering::Acquire);
        Snap {
            calls: l(&self.calls),
            writes: l(&self.writes),
            statements: l(&self.statements),
            write_statements: l(&self.write_statements),
            bound_bytes: l(&self.bound_bytes),
            rows_written: l(&self.rows_written),
            rows_read: l(&self.rows_read),
            bytes_read: l(&self.bytes_read),
        }
    }

    fn call(&self, write: bool, statements: usize, bound: usize) {
        self.calls.fetch_add(1, Ordering::AcqRel);
        self.statements.fetch_add(statements as u64, Ordering::AcqRel);
        if write {
            self.writes.fetch_add(1, Ordering::AcqRel);
            self.write_statements.fetch_add(statements as u64, Ordering::AcqRel);
            self.bound_bytes.fetch_add(bound as u64, Ordering::AcqRel);
        }
    }

    fn row(&self, bytes: usize) {
        self.rows_read.fetch_add(1, Ordering::AcqRel);
        self.bytes_read.fetch_add(bytes as u64, Ordering::AcqRel);
    }
}

impl Snap {
    fn minus(self, other: Self) -> Self {
        Self {
            calls: self.calls - other.calls,
            writes: self.writes - other.writes,
            statements: self.statements - other.statements,
            write_statements: self.write_statements - other.write_statements,
            bound_bytes: self.bound_bytes - other.bound_bytes,
            rows_written: self.rows_written - other.rows_written,
            rows_read: self.rows_read - other.rows_read,
            bytes_read: self.bytes_read - other.bytes_read,
        }
    }
}

fn param_bytes(param: &SqlParam<'_>) -> usize {
    match param {
        SqlParam::Text(text) => text.len(),
        SqlParam::Int(_) => 8,
        SqlParam::Bytes(bytes) => bytes.len(),
        SqlParam::BytesArray(values) => values.iter().map(|value| value.len()).sum(),
    }
}

// ---------------------------------------------------------------- Postgres host (counted)

struct Counted<H> {
    inner: H,
    counts: Arc<Counts>,
}

struct CountSink<'a> {
    inner: &'a mut dyn SqlSink,
    counts: &'a Counts,
}

impl SqlSink for CountSink<'_> {
    fn row(&mut self, statement: usize, columns: &[Option<&[u8]>]) -> Result<(), StoreError> {
        self.counts.row(columns.iter().map(|c| c.map_or(0, <[u8]>::len)).sum());
        self.inner.row(statement, columns)
    }
}

fn tally(counts: &Counts, out: &Result<Vec<Vec<SqlRow>>, StoreError>) {
    if let Ok(results) = out {
        for rows in results {
            for row in rows {
                counts.row(row.iter().map(|cell| cell.as_ref().map_or(0, String::len)).sum());
            }
        }
    }
}

fn text_bound(statements: &[SqlStatement<'_>]) -> usize {
    statements.iter().flat_map(|s| s.params.iter()).map(|p| p.len()).sum()
}

impl<H: Sql> Sql for Counted<H> {
    fn transaction<'a>(&'a self, operation: &'static str, statements: &'a [SqlStatement<'a>]) -> StoreFuture<'a, Result<Vec<Vec<SqlRow>>, StoreError>> {
        Box::pin(async move {
            self.counts.call(true, statements.len(), text_bound(statements));
            let out = self.inner.transaction(operation, statements).await;
            tally(&self.counts, &out);
            out
        })
    }
    fn call_bound(&self) -> Option<Duration> {
        self.inner.call_bound()
    }
    fn read_capacity(&self) -> u32 {
        self.inner.read_capacity()
    }
    fn row_bytes_max(&self) -> Option<u64> {
        self.inner.row_bytes_max()
    }
    fn run<'a>(&'a self, access: SqlAccess, operation: &'static str, statements: &'a [SqlStatement<'a>]) -> StoreFuture<'a, Result<Vec<Vec<SqlRow>>, StoreError>> {
        Box::pin(async move {
            self.counts.call(access != SqlAccess::Read, statements.len(), text_bound(statements));
            let out = self.inner.run(access, operation, statements).await;
            tally(&self.counts, &out);
            out
        })
    }
    fn write<'a>(&'a self, settle: Settle, operation: &'static str, statements: &'a [SqlStatement<'a>]) -> StoreFuture<'a, Result<Vec<Vec<SqlRow>>, StoreError>> {
        Box::pin(async move {
            self.counts.call(true, statements.len(), text_bound(statements));
            let out = self.inner.write(settle, operation, statements).await;
            tally(&self.counts, &out);
            out
        })
    }
    fn dialect(&self) -> SqlDialect {
        self.inner.dialect()
    }
    fn writers(&self) -> usize {
        self.inner.writers()
    }
    fn readers(&self) -> usize {
        self.inner.readers()
    }
    fn binary_rows(&self) -> bool {
        self.inner.binary_rows()
    }
    fn stream<'a>(&'a self, access: SqlAccess, settle: Settle, operation: &'static str, statements: &'a [SqlQuery<'a>], sink: &'a mut dyn SqlSink) -> StoreFuture<'a, Result<(), StoreError>> {
        Box::pin(async move {
            self.counts.call(access != SqlAccess::Read, statements.len(), statements.iter().flat_map(|s| s.params.iter()).map(param_bytes).sum());
            let mut counting = CountSink { inner: sink, counts: &self.counts };
            self.inner.stream(access, settle, operation, statements, &mut counting).await
        })
    }
}

// ---------------------------------------------------------------- mock model (in-process, O(1))

#[derive(Clone, Copy)]
struct First {
    at: Instant,
    io: Io,
    sql: Snap,
    body_bytes: u64,
}

#[derive(Clone, Copy)]
struct PgReadStats {
    user_bytes: u64,
    db_bytes: u64,
    overhead: Duration,
}

struct Mock {
    workload: String,
    requests: AtomicU64,
    turn_requests: AtomicU64,
    compactions: AtomicU64,
    overflows: AtomicU64,
    max_input_tokens: AtomicU64,
    tool_calls: AtomicU64,
    body_bytes: AtomicU64,
    id_base: u128,
    first: Mutex<Option<First>>,
    pg_stats: Mutex<Option<Arc<Counted<PgSql>>>>,
    first_pg_stats: Mutex<Option<Res<PgReadStats>>>,
    capture_first_body: std::sync::atomic::AtomicBool,
    captured_body: Mutex<Option<Vec<u8>>>,
    kill_on_t_round: Option<(u64, u64)>,
    exec_log_path: Option<PathBuf>,
    tool_exec_mode: String,
    wt_emit_bin: Option<PathBuf>,
    wt_timing_log: Option<PathBuf>,
    tool_spans: Mutex<std::collections::HashMap<(u64, u64), Vec<(Instant, Instant)>>>,
    counts: Arc<Counts>,
    tool_rest: String,
    text_rest: String,
    compact_server_rest: String,
    compact_text_rest: String,
}

fn event(name: &str, value: Value) -> String {
    format!("event: {name}\ndata: {value}\n\n")
}

impl Mock {
    fn new(counts: Arc<Counts>, workload: &str, capture_first_body: bool, kill_on_t_round: Option<(u64, u64)>, exec_log_path: Option<PathBuf>) -> Arc<Self> {
        let rest = |stop: &str, block: Value, delta: Value| {
            [
                event("content_block_start", json!({"type":"content_block_start","index":0,"content_block":block})),
                event("content_block_delta", json!({"type":"content_block_delta","index":0,"delta":delta})),
                event("content_block_stop", json!({"type":"content_block_stop","index":0})),
                event("message_delta", json!({"type":"message_delta","delta":{"stop_reason":stop,"stop_sequence":null},"usage":{"output_tokens":64}})),
                event("message_stop", json!({"type":"message_stop"})),
            ]
            .concat()
        };
        let compact_server_rest = [
            event("content_block_start", json!({"type":"content_block_start","index":0,"content_block":{"type":"compaction","content":compact_summary(),"signature":"sig_compact"}})),
            event("content_block_stop", json!({"type":"content_block_stop","index":0})),
            event("message_delta", json!({"type":"message_delta","delta":{"stop_reason":"compaction","stop_sequence":null},"usage":{"output_tokens":64}})),
            event("message_stop", json!({"type":"message_stop"})),
        ]
        .concat();
        let compact_text_rest = rest("end_turn", json!({"type":"text","text":""}), json!({"type":"text_delta","text":compact_summary()}));
        Arc::new(Self {
            workload: workload.to_owned(),
            requests: AtomicU64::new(0),
            turn_requests: AtomicU64::new(0),
            compactions: AtomicU64::new(0),
            overflows: AtomicU64::new(0),
            max_input_tokens: AtomicU64::new(0),
            tool_calls: AtomicU64::new(0),
            body_bytes: AtomicU64::new(0),
            id_base: std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |e| e.as_nanos()),
            first: Mutex::new(None),
            pg_stats: Mutex::new(None),
            first_pg_stats: Mutex::new(None),
            capture_first_body: std::sync::atomic::AtomicBool::new(capture_first_body),
            captured_body: Mutex::new(None),
            kill_on_t_round,
            exec_log_path,
            tool_exec_mode: std::env::var("BENCH_TOOL_EXEC").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "in_process".into()),
            wt_timing_log: {
                let mode = std::env::var("BENCH_TOOL_EXEC").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "in_process".into());
                if workload == "T" && mode == "wt_emit" {
                    let p = std::env::temp_dir().join(format!("ndb-nc-wt-timing-{}.log", std::process::id()));
                    let _ = std::fs::remove_file(&p);
                    Some(p)
                } else {
                    None
                }
            },
            wt_emit_bin: {
                let explicit = std::env::var("BENCH_WT_EMIT").ok().filter(|s| !s.is_empty()).map(PathBuf::from);
                explicit.or_else(|| {
                    let mut cands = vec![PathBuf::from("workload-t/wt_emit"), PathBuf::from("../workload-t/wt_emit")];
                    if let Ok(exe) = std::env::current_exe() {
                        if let Some(d) = exe.parent() {
                            cands.insert(0, d.join("../../workload-t/wt_emit"));
                            cands.insert(1, d.join("../wt_emit"));
                        }
                    }
                    cands.into_iter().find(|p| p.exists())
                })
            },
            tool_spans: Mutex::new(std::collections::HashMap::new()),
            counts,
            tool_rest: rest(
                "tool_use",
                json!({"type":"tool_use","id":"TOOLID","name":TOOL,"input":{}}),
                json!({"type":"input_json_delta","partial_json":"{\"path\":\"docs/settlement-notes.txt\"}"}),
            ),
            text_rest: rest("end_turn", json!({"type":"text","text":""}), json!({"type":"text_delta","text":answer()})),
            compact_server_rest,
            compact_text_rest,
        })
    }

    fn reply_raw(&self, mut body: Edges) -> (u16, &'static str, &'static str, Vec<u8>) {
        let input_tokens = body.len.div_ceil(4);
        self.max_input_tokens.fetch_max(input_tokens, Ordering::AcqRel);
        if input_tokens > CONTEXT_WINDOW_TOKENS {
            self.overflows.fetch_add(1, Ordering::AcqRel);
            let err_body = json!({
                "type": "error",
                "error": {
                    "type": "invalid_request_error",
                    "message": format!("prompt is too long: {input_tokens} tokens > {CONTEXT_WINDOW_TOKENS} maximum")
                }
            })
            .to_string()
            .into_bytes();
            return (400, "application/json", "req_too_long", err_body);
        }
        {
            let mut first = self.first.lock().unwrap();
            if first.is_none() {
                *first = Some(First { at: Instant::now(), io: io(), sql: self.counts.snap(), body_bytes: body.len });
            }
        }
        let number = self.requests.fetch_add(1, Ordering::AcqRel);
        self.body_bytes.fetch_add(body.len, Ordering::AcqRel);
        let is_server_compact = body.has_key(b"\"compaction\":");
        let is_prompt_compact = !is_server_compact && !body.has_key(b"\"tools\":");
        let mut body_sse = event(
            "message_start",
            json!({"type":"message_start","message":{"id":format!("msg_{:x}_{number}", self.id_base),"type":"message","role":"assistant","model":MODEL,"content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":input_tokens,"output_tokens":0}}}),
        );
        if is_server_compact {
            self.compactions.fetch_add(1, Ordering::AcqRel);
            body_sse.push_str(&self.compact_server_rest);
        } else if is_prompt_compact {
            self.compactions.fetch_add(1, Ordering::AcqRel);
            body_sse.push_str(&self.compact_text_rest);
        } else if self.workload == "T" {
            self.turn_requests.fetch_add(1, Ordering::AcqRel);
            let tail_bytes: Vec<u8> = body.tail.iter().copied().collect();
            let tail_str = String::from_utf8_lossy(&tail_bytes);
            // Parse latest state from the last 8 KiB tail (O(1), stateless across crash/resume!):
            // Either a tool result ending with [wt:end:T:R:C:TAG] or a user prompt "Turn T: run 3-round..."
            let mut next_turn: u64 = 0;
            let mut next_round: u64 = 0;
            let last_end_pos = tail_str.rfind("[wt:end:");
            let last_turn_pos = tail_str.rfind("Turn ");
            let use_end = match (last_end_pos, last_turn_pos) {
                (Some(ep), Some(tp)) => ep > tp,
                (Some(_), None) => true,
                _ => false,
            };
            if use_end {
                let ep = last_end_pos.unwrap();
                let rest = &tail_str[ep + 8..];
                let parts: Vec<&str> = rest.split(':').collect();
                if parts.len() >= 2 {
                    next_turn = parts[0].parse().unwrap_or(0);
                    next_round = parts[1].parse::<u64>().unwrap_or(0) + 1;
                }
            } else if let Some(tp) = last_turn_pos {
                let rest = &tail_str[tp + 5..];
                if let Some(colon) = rest.find(':') {
                    next_turn = rest[..colon].parse().unwrap_or(0);
                    next_round = 0;
                }
            }
            if let Some((kt, kr)) = self.kill_on_t_round {
                if next_turn == kt && next_round == kr {
                    // Hard mid-turn crash right after round kr-1 completed!
                    std::process::exit(137);
                }
            }
            if next_round < workload_t::ROUNDS_PER_TURN {
                for c in 0..workload_t::CALLS_PER_ROUND {
                    let spec = workload_t::tool_spec_t(next_turn, next_round, c);
                    let id = format!("toolu_wt_{next_turn}_{next_round}_{c}");
                    let input_json = json!({
                        "wt_turn": next_turn,
                        "wt_round": next_round,
                        "wt_call": c,
                        "path": format!("src/t{next_turn}_r{next_round}_c{c}.rs")
                    }).to_string();
                    body_sse.push_str(&event("content_block_start", json!({
                        "type":"content_block_start","index":c,
                        "content_block":{"type":"tool_use","id":id,"name":spec.name,"input":{}}
                    })));
                    body_sse.push_str(&event("content_block_delta", json!({
                        "type":"content_block_delta","index":c,
                        "delta":{"type":"input_json_delta","partial_json":input_json}
                    })));
                    body_sse.push_str(&event("content_block_stop", json!({"type":"content_block_stop","index":c})));
                }
                body_sse.push_str(&event("message_delta", json!({"type":"message_delta","delta":{"stop_reason":"tool_use","stop_sequence":null},"usage":{"output_tokens":128}})));
                body_sse.push_str(&event("message_stop", json!({"type":"message_stop"})));
            } else {
                let ans = workload_t::answer_text_t(next_turn);
                body_sse.push_str(&event("content_block_start", json!({"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}})));
                body_sse.push_str(&event("content_block_delta", json!({"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":ans}})));
                body_sse.push_str(&event("content_block_stop", json!({"type":"content_block_stop","index":0})));
                body_sse.push_str(&event("message_delta", json!({"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":64}})));
                body_sse.push_str(&event("message_stop", json!({"type":"message_stop"})));
            }
        } else if self.workload == "H" {
            let turn_req = self.turn_requests.fetch_add(1, Ordering::AcqRel);
            if turn_req % 2 == 0 {
                let turn_num = parse_turn_from_tail(&body.tail).unwrap_or(turn_req / 2);
                let tool_id = format!("toolu_{:x}_{:08}", self.id_base, turn_req / 2);
                let input_json = format!("{{\"path\":\"docs/batch-{turn_num}.log\"}}");
                body_sse.push_str(&event("content_block_start", json!({
                    "type":"content_block_start","index":0,
                    "content_block":{"type":"tool_use","id":tool_id,"name":TOOL,"input":{}}
                })));
                body_sse.push_str(&event("content_block_delta", json!({
                    "type":"content_block_delta","index":0,
                    "delta":{"type":"input_json_delta","partial_json":input_json}
                })));
                body_sse.push_str(&event("content_block_stop", json!({"type":"content_block_stop","index":0})));
                body_sse.push_str(&event("message_delta", json!({"type":"message_delta","delta":{"stop_reason":"tool_use","stop_sequence":null},"usage":{"output_tokens":64}})));
                body_sse.push_str(&event("message_stop", json!({"type":"message_stop"})));
            } else {
                body_sse.push_str(&self.text_rest);
            }
        } else {
            let turn_req = self.turn_requests.fetch_add(1, Ordering::AcqRel);
            if turn_req % 2 == 0 {
                body_sse.push_str(&self.tool_rest.replacen("TOOLID", &format!("toolu_{:x}_{:08}", self.id_base, turn_req / 2), 1));
            } else {
                body_sse.push_str(&self.text_rest);
            }
        }
        (200, "text/event-stream", "req_mock", body_sse.into_bytes())
    }

    fn reply(&self, body: Edges) -> HttpResponse {
        let (status, content_type, req_id, bytes) = self.reply_raw(body);
        if status == 400 {
            let mut headers = nanocode_http::types::HeaderMap::new();
            headers.insert(nanocode_http::types::header::CONTENT_TYPE, nanocode_http::types::HeaderValue::from_static(content_type));
            headers.insert("request-id", nanocode_http::types::HeaderValue::from_static(req_id));
            return HttpResponse::new(
                nanocode_http::types::StatusCode::BAD_REQUEST,
                headers,
                Box::pin(nanocode_sync::stream::once(async move { Ok(bytes) })),
            );
        }
        sse(bytes)
    }

    /// Snapshots Postgres physical page reads (pg_statio_user_tables and pg_stat_database) once per
    /// reopen() right after the first model request is recorded, matching SQLite first-request window.
    async fn snapshot_first_pg(&self) {
        let pg = {
            if self.first.lock().unwrap().is_none() || self.first_pg_stats.lock().unwrap().is_some() {
                return;
            }
            match self.pg_stats.lock().unwrap().clone() {
                Some(pg) => pg,
                None => return,
            }
        };
        let t0 = Instant::now();
        let snap = pg_read_bytes(&pg.inner).await.map(|(user_bytes, db_bytes)| PgReadStats {
            user_bytes,
            db_bytes,
            overhead: t0.elapsed(),
        });
        let mut slot = self.first_pg_stats.lock().unwrap();
        if slot.is_none() {
            *slot = Some(snap);
        }
    }
}

struct InProc(Arc<Mock>);

fn sse_headers() -> nanocode_http::types::HeaderMap {
    let mut headers = nanocode_http::types::HeaderMap::new();
    headers.insert(nanocode_http::types::header::CONTENT_TYPE, nanocode_http::types::HeaderValue::from_static("text/event-stream"));
    headers.insert("request-id", nanocode_http::types::HeaderValue::from_static("req_mock"));
    headers
}

fn sse(body: Vec<u8>) -> HttpResponse {
    HttpResponse::new(
        nanocode_http::types::StatusCode::OK,
        sse_headers(),
        Box::pin(nanocode_sync::stream::once(async move { Ok(body) })),
    )
}



/// Reads a streamed request body chunk by chunk, as a network sender writes it, so the mock holds no copy of it.
impl HttpTransport for InProc {
    fn post(&self, request: HttpRequest) -> HttpFuture<'_, Result<HttpResponse, HttpError>> {
        Box::pin(async move {
            if self.0.capture_first_body.swap(false, Ordering::AcqRel) {
                *self.0.captured_body.lock().unwrap() = Some(request.body.as_bytes().to_vec());
            }
            let response = self.0.reply(Edges::of(request.body.as_bytes()));
            self.0.snapshot_first_pg().await;
            drop(request);
            Ok(response)
        })
    }

    fn send(&self, request: nanocode_http::layer::Request) -> HttpFuture<'_, Result<HttpResponse, HttpError>> {
        Box::pin(async move {
            let capture = self.0.capture_first_body.swap(false, Ordering::AcqRel);
            let mut full = if capture { Some(Vec::new()) } else { None };
            let mut edges = Edges::of(&[]);
            let mut chunks = request.body.open();
            while let Some(chunk) = poll_fn(|context| chunks.as_mut().poll_next(context)).await {
                let c = chunk?;
                if let Some(ref mut buf) = full {
                    buf.extend_from_slice(&c);
                }
                edges.push(&c);
            }
            if let Some(buf) = full {
                *self.0.captured_body.lock().unwrap() = Some(buf);
            }
            drop(chunks);
            drop(request);
            let response = self.0.reply(edges);
            self.0.snapshot_first_pg().await;
            Ok(response)
        })
    }
}

/// The read tool's definition, built once per process: real tool catalogs share static or lazy schemas.
fn definition() -> ToolDefinition {
    static DEFINITION: OnceLock<ToolDefinition> = OnceLock::new();
    DEFINITION
        .get_or_init(|| ToolDefinition {
            name: TOOL.into(),
            description: "Read a text file from the workspace and return its contents".into(),
            input_schema: json!({"type":"object","properties":{"path":{"type":"string"}},"required":["path"]}).into(),
            strict: None,
            defer_loading: false,
            cache_control: None,
        })
        .clone()
}

fn tool_def_named(name: &'static str, desc: &'static str) -> ToolDefinition {
    ToolDefinition {
        name: name.into(),
        description: desc.into(),
        input_schema: json!({
            "type":"object",
            "properties":{
                "path":{"type":"string"},
                "wt_turn":{"type":"integer"},
                "wt_round":{"type":"integer"},
                "wt_call":{"type":"integer"}
            }
        }).into(),
        strict: None,
        defer_loading: false,
        cache_control: None,
    }
}

fn log_tool_exec(path: &Option<PathBuf>, id: &str, tool: &str, turn: u64, round: u64, call: u64, external: bool) {
    if let Some(p) = path {
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(p) {
            let line = json!({"id": id, "tool": tool, "turn": turn, "round": round, "call": call, "external": external}).to_string();
            let _ = writeln!(f, "{line}");
            let _ = f.sync_data();
        }
    }
}

fn catalog(mock: Arc<Mock>) -> ClaudeTools {
    if mock.workload != "T" {
        let is_hetero = mock.workload == "H";
        return ClaudeTools::new().tool_with_context(definition(), move |input: Value, _| {
            let mock = Arc::clone(&mock);
            async move {
                mock.tool_calls.fetch_add(1, Ordering::AcqRel);
                let content = if is_hetero {
                    let path = input.get("path").and_then(Value::as_str).unwrap_or("");
                    let turn = path
                        .strip_prefix("docs/batch-")
                        .and_then(|s| s.strip_suffix(".log"))
                        .and_then(|s| s.parse::<u64>().ok())
                        .unwrap_or(0);
                    hetero_tool_output(turn)
                } else {
                    tool_output().to_owned()
                };
                Ok(ClaudeToolReply::success(ToolResultContent::Text(content)))
            }
        });
    }
    let mut tools = ClaudeTools::new();
    for (name, desc, ext) in [
        ("read", "Read a file from the workspace", false),
        ("grep", "Search workspace files", false),
        ("edit", "Apply a patch to a workspace file", true),
        ("bash", "Execute a shell command in the workspace", true),
    ] {
        let mock = Arc::clone(&mock);
        tools = tools.tool_with_context(tool_def_named(name, desc), move |input: Value, _| {
            let mock = Arc::clone(&mock);
            async move {
                mock.tool_calls.fetch_add(1, Ordering::AcqRel);
                let t = input.get("wt_turn").and_then(Value::as_u64).unwrap_or(0);
                let r = input.get("wt_round").and_then(Value::as_u64).unwrap_or(0);
                let c = input.get("wt_call").and_then(Value::as_u64).unwrap_or(0);
                let id = format!("toolu_wt_{t}_{r}_{c}");
                log_tool_exec(&mock.exec_log_path, &id, name, t, r, c, ext);
                let ts0 = Instant::now();
                let out = if mock.tool_exec_mode == "wt_emit" {
                    let bin = mock.wt_emit_bin.clone().ok_or_else(|| "BENCH_TOOL_EXEC=wt_emit requires wt_emit binary (set BENCH_WT_EMIT)".to_owned())?;
                    let cmd_str = format!("{} {} {} {} {}", bin.display(), t, r, c, id);
                    let timing_log = mock.wt_timing_log.clone();
                    let (tx, rx) = oneshot::channel();
                    std::thread::spawn(move || {
                        let mut cmd = std::process::Command::new("bash");
                        cmd.arg("-c").arg(cmd_str);
                        if let Some(ref p) = timing_log {
                            cmd.env("WT_TIMING_LOG", p);
                        }
                        let _ = tx.send(cmd.output());
                    });
                    let output = rx
                        .await
                        .map_err(|_| "wt_emit thread panicked".to_owned())?
                        .map_err(|e| format!("bash wt_emit: {e}"))?;
                    if !output.status.success() {
                        return Err(format!("wt_emit failed: status={:?}", output.status));
                    }
                    String::from_utf8(output.stdout).map_err(|e| format!("wt_emit utf8: {e}"))?
                } else {
                    workload_t::tool_output_t(t, r, c)
                };
                let ts1 = Instant::now();
                {
                    let mut spans = mock.tool_spans.lock().unwrap();
                    spans.entry((t, r)).or_default().push((ts0, ts1));
                }
                Ok(ClaudeToolReply::success(ToolResultContent::Text(out)))
            }
        });
    }
    tools
}

struct Effects {
    workload_t: bool,
}

impl nanocode_gates::Tools for Effects {
    fn effect(&self, tool: &str) -> EffectClass {
        if self.workload_t && matches!(tool, "edit" | "bash") {
            EffectClass::External
        } else {
            EffectClass::None
        }
    }
}

// ---------------------------------------------------------------- arms

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Kind {
    Mem,
    GateSqlite,
    GatePg,
}

struct Arm {
    name: &'static str,
    kind: Kind,
    backend: &'static str,
    layout: &'static str,
    guarantee: &'static str,
    synchronous: &'static str,
}

const ARMS: &[Arm] = &[
    Arm { name: "nc-mem", kind: Kind::Mem, backend: "memory", layout: "memory", guarantee: "none", synchronous: "" },
    Arm { name: "nc-gatelog-sqlite-strict", kind: Kind::GateSqlite, backend: "sqlite", layout: "gatelog", guarantee: "strict", synchronous: "FULL" },
    Arm { name: "nc-gatelog-sqlite-process", kind: Kind::GateSqlite, backend: "sqlite", layout: "gatelog", guarantee: "process", synchronous: "NORMAL" },
    Arm { name: "nc-gatelog-pg-strict", kind: Kind::GatePg, backend: "postgres", layout: "gatelog_log", guarantee: "strict", synchronous: "" },
    Arm { name: "nc-gatelog-pg-process", kind: Kind::GatePg, backend: "postgres", layout: "gatelog_log", guarantee: "process", synchronous: "" },
];

/// What one process holds open: the store host every session it opens shares.
enum Host {
    Mem(Arc<MemoryGates>),
    Lite(Arc<Counted<nanocode_store_sqlite::Sqlite>>),
    Pg(Arc<Counted<PgSql>>),
}

struct Opened {
    agent: Agent,
    log: nanocode_agent::GateLog,
}

/// What one process shares across the sessions it opens, as a production host does (agent-host gate_sessions,
/// Runtime::gates, ClaudeHarness): one model client, and on gate log arms one SharedGates, one GateFacts and one
/// SharedStore over its GateStateStore. resume mode opens each session over its own stack (Ctx::fresh).
struct Ctx {
    shared: bool,
    client: OnceCell<ClaudeClient>,
    gates: OnceCell<Arc<GateFacts>>,
    store: OnceCell<SharedStore>,
}

impl Ctx {
    const fn shared() -> Self {
        Self { shared: true, client: OnceCell::new(), gates: OnceCell::new(), store: OnceCell::new() }
    }

    const fn fresh() -> Self {
        Self { shared: false, client: OnceCell::new(), gates: OnceCell::new(), store: OnceCell::new() }
    }
}

async fn connect(arm: &Arm, args: &Args, counts: &Arc<Counts>, fresh: bool) -> Res<Host> {
    let dir = &args.dir;
    let check = |path: &Path| -> Res<()> {
        match (fresh, path.exists()) {
            (true, true) => Err(format!("{} exists; give a fresh --dir", path.display())),
            (false, false) => Err(format!("{} does not exist", path.display())),
            _ => Ok(()),
        }
    };
    Ok(match arm.kind {
        Kind::Mem => Host::Mem(Arc::new(MemoryGates::new())),
        Kind::GateSqlite => {
            let path = dir.join(SQLITE_FILE);
            check(&path)?;
            let synchronous = match arm.synchronous {
                "FULL" => Synchronous::Full,
                "NORMAL" => Synchronous::Normal,
                other => return Err(format!("no SQLite synchronous mode {other}")),
            };
            let inner = nanocode_store_sqlite::Sqlite::open(&path, synchronous).map_err(|e| e.to_string())?;
            Host::Lite(Arc::new(Counted { inner, counts: Arc::clone(counts) }))
        }
        Kind::GatePg => {
            let url = args.url.clone().ok_or("the Postgres arms need --url")?;
            let pool = PgPool::new(PgOptions::parse(&url).map_err(|e| e.to_string())?, 2);
            let host = Arc::new(Counted { inner: PgSql::reading(pool.clone(), pool), counts: Arc::clone(counts) });
            let warm = [SqlStatement { sql: "SELECT 1", params: vec![] }];
            host.inner.run(SqlAccess::Read, "warm", &warm).await.map_err(|e| format!("connect: {e}"))?;
            host.inner.run(SqlAccess::Write, "warm", &warm).await.map_err(|e| format!("connect: {e}"))?;
            Host::Pg(host)
        }
    })
}

// Every gate log arm compresses like the CLI's gates.sqlite: zstd with the shipped GATELOG_V1 dictionary.
fn policy() -> Res<Policy> {
    let level = Level::new(LEVEL_MIN).ok_or("level")?;
    Ok(Policy {
        codec: Codec::Zstd { level, dictionary: Dictionary::GATELOG_V1 },
        at_risk: AtRisk { max: None },
        seen: Window::Turns(SEEN_TURNS),
        thinking: ThinkingRetention::Session,
    })
}

fn bench_transport_mode() -> &'static str {
    static MODE: OnceLock<&'static str> = OnceLock::new();
    MODE.get_or_init(|| match std::env::var("BENCH_TRANSPORT").ok().as_deref() {
        Some("loopback") => "loopback",
        _ => "inproc",
    })
}

fn spawn_loopback_server(mock: Arc<Mock>) -> Res<u16> {
    use std::io::{BufRead, BufReader, Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").map_err(|e| format!("bind loopback: {e}"))?;
    let port = listener.local_addr().map_err(|e| format!("local_addr: {e}"))?.port();
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let _ = stream.set_nodelay(true);
            let mock = Arc::clone(&mock);
            std::thread::spawn(move || {
                let Ok(mut writer) = stream.try_clone() else { return };
                let mut reader = BufReader::new(stream);
                loop {
                    let mut req_line = String::new();
                    match reader.read_line(&mut req_line) {
                        Ok(0) | Err(_) => break,
                        Ok(_) => {}
                    }
                    let mut content_length: Option<usize> = None;
                    let mut chunked = false;
                    loop {
                        let mut h = String::new();
                        match reader.read_line(&mut h) {
                            Ok(0) | Err(_) => return,
                            Ok(_) => {}
                        }
                        let trimmed = h.trim();
                        if trimmed.is_empty() {
                            break;
                        }
                        if let Some((k, v)) = trimmed.split_once(':') {
                            let kl = k.trim().to_ascii_lowercase();
                            let vl = v.trim();
                            if kl == "content-length" {
                                content_length = vl.parse::<usize>().ok();
                            } else if kl == "transfer-encoding" && vl.to_ascii_lowercase().contains("chunked") {
                                chunked = true;
                            }
                        }
                    }
                    let mut edges = Edges::of(&[]);
                    let capture = mock.capture_first_body.swap(false, Ordering::AcqRel);
                    let mut full = capture.then(Vec::new);
                    let mut buf = [0u8; 65536];
                    if chunked {
                        loop {
                            let mut sz_line = String::new();
                            if reader.read_line(&mut sz_line).unwrap_or(0) == 0 {
                                return;
                            }
                            let sz_hex = sz_line.trim().split(';').next().unwrap_or("");
                            let Ok(mut rem) = usize::from_str_radix(sz_hex, 16) else { return };
                            if rem == 0 {
                                let mut trailer = String::new();
                                while reader.read_line(&mut trailer).unwrap_or(0) > 0 {
                                    if trailer.trim().is_empty() { break; }
                                    trailer.clear();
                                }
                                break;
                            }
                            while rem > 0 {
                                let want = rem.min(buf.len());
                                if reader.read_exact(&mut buf[..want]).is_err() {
                                    return;
                                }
                                edges.push(&buf[..want]);
                                if let Some(ref mut v) = full {
                                    v.extend_from_slice(&buf[..want]);
                                }
                                rem -= want;
                            }
                            let mut crlf = [0u8; 2];
                            if reader.read_exact(&mut crlf).is_err() {
                                return;
                            }
                        }
                    } else if let Some(mut rem) = content_length {
                        while rem > 0 {
                            let want = rem.min(buf.len());
                            if reader.read_exact(&mut buf[..want]).is_err() {
                                return;
                            }
                            edges.push(&buf[..want]);
                            if let Some(ref mut v) = full {
                                v.extend_from_slice(&buf[..want]);
                            }
                            rem -= want;
                        }
                    }
                    if let Some(v) = full {
                        *mock.captured_body.lock().unwrap() = Some(v);
                    }
                    let (status, content_type, req_id, body) = mock.reply_raw(edges);
                    let reason = if status == 200 { "OK" } else { "Bad Request" };
                    let head = format!(
                        "HTTP/1.1 {status} {reason}\r\nContent-Type: {content_type}\r\nrequest-id: {req_id}\r\nContent-Length: {}\r\nConnection: keep-alive\r\n\r\n",
                        body.len()
                    );
                    if writer.write_all(head.as_bytes()).is_err() || writer.write_all(&body).is_err() || writer.flush().is_err() {
                        break;
                    }
                }
            });
        }
    });
    Ok(port)
}

fn client(mock: &Arc<Mock>) -> Res<ClaudeClient> {
    if bench_transport_mode() == "loopback" {
        let port = spawn_loopback_server(Arc::clone(mock))?;
        return ClaudeClient::messages_api(&format!("http://127.0.0.1:{port}/v1"), "sk-mock", TIMEOUT, TIMEOUT)
            .map_err(|e| e.to_string());
    }
    Ok(ClaudeClient::messages_api("http://model.mock/v1", "sk-mock", TIMEOUT, TIMEOUT)
        .map_err(|e| e.to_string())?
        .with_transport(InProc(Arc::clone(mock))))
}

async fn open(ctx: &Ctx, host: &Host, mock: &Arc<Mock>, session: &str) -> Res<Opened> {
    let client = match (ctx.shared, ctx.client.get()) {
        (true, Some(client)) => client.clone(),
        (true, None) => ctx.client.get_or_init(|| client(mock).expect("the mock client")).clone(),
        (false, _) => client(mock)?,
    };
    let tools = Arc::clone(mock);
    let builder = Claude::builder(client, MODEL).session_id(session.to_owned()).tools_factory(move |_| Ok(catalog(Arc::clone(&tools))));
    let shared = if ctx.shared { ctx.gates.get().cloned() } else { None };
    let facts = match shared {
        Some(facts) => facts,
        None => {
    let gates: SharedGates = match host {
        Host::Mem(mem) => Arc::clone(mem) as SharedGates,
        Host::Lite(lite) => Arc::new(SqlGates::sole(Arc::clone(lite)).await.map_err(|e| format!("gates: {e}"))?),
        Host::Pg(pg) => Arc::new(
            SqlGates::log(Arc::clone(pg))
                .await
                .map_err(|e| format!("gates: {e}"))?,
        ),
    };
    let facts = Arc::new(GateFacts::new(GateConfig {
        store: gates,
        policy: policy()?,
        extract: Arc::new(ClaudeExtract::new(if mock.workload == "T" {
            vec!["read".to_owned(), "grep".to_owned(), "edit".to_owned(), "bash".to_owned()]
        } else {
            vec![TOOL.to_owned()]
        })),
        tools: Arc::new(Effects { workload_t: mock.workload == "T" }),
        workspace: None,
    }));
    if ctx.shared {
        let _ = ctx.gates.set(Arc::clone(&facts));
    }
    facts
        }
    };
    let state = match ctx.store.get() {
        Some(store) => DurableSession::open_shared(store.clone(), session.to_owned(), None).await,
        None => DurableSession::open(GateStateStore::new(Arc::clone(&facts)), session.to_owned()).await,
    }
    .map_err(|e| format!("open the session: {e}"))?;
    if ctx.shared && ctx.store.get().is_none() {
        let _ = ctx.store.set(state.shared_store());
    }
    let (agent, _) = builder.durability(state).await.map_err(|e| format!("durability: {e}"))?.build().map_err(|e| format!("build: {e}"))?;
    let log = nanocode_agent::GateLog::open(facts.log(session), session).await.map_err(|e| format!("gate log: {e}"))?;
    Ok(Opened { agent, log })
}

async fn turn(opened: &Opened, at: u64, workload: &str, resume_existing: bool) -> Res<()> {
    let id = format!("turn-{at}");
    let prompt = if workload == "T" { workload_t::prompt_text_t(at) } else { prompt_text(at) };
    let expected_ans = if workload == "T" { workload_t::answer_text_t(at) } else { answer().to_owned() };
    let log = &opened.log;
    if resume_existing {
        // Pending-only recovery: never re-submit Turn 2; rely strictly on the durable pending turn.
        let _ = log.start(&id).await;
    } else {
        let submission = Submission {
            request_id: id.clone(),
            prompt: nanocode::backend::Prompt::new(prompt.clone()),
            hand: None,
            metadata: serde_json::value::to_raw_value(&json!({})).map_err(|e| e.to_string())?,
        };
        match log.submit(&submission).await {
            Ok(Submitted::Accepted { .. }) => {}
            answer => return Err(format!("submit {at}: {answer:?}")),
        }
        log.start(&id).await.map_err(|e| format!("start {at}: {e}"))?;
    }
    let text = opened
        .agent
        .prompt(PromptRequest::new(prompt).request_id(&id))
        .await
        .map_err(|e| format!("prompt {at}: {e}"))?
        .result()
        .await
        .map(|result| result.final_message().to_owned())
        .map_err(|e| format!("turn {at} result: {e}"))?;
    if text != expected_ans {
        return Err(format!("turn {at} answered {:?}", text.chars().take(80).collect::<String>()));
    }
    match log.finish(&id, TurnState::Completed, &serde_json::Map::new()).await {
        Ok(Some(_)) => {}
        answer => return Err(format!("finish {at}: {answer:?}")),
    }
    Ok(())
}

async fn close_session(opened: Opened) -> Res<()> {
    opened.agent.flush().await.map_err(|e| format!("flush: {e}"))?;
    opened.agent.shutdown().await.map_err(|e| format!("shutdown: {e}"))?;
    drop(opened);
    Ok(())
}

async fn total_changes(host: &Host) -> Res<Option<u64>> {
    let Host::Lite(lite) = host else { return Ok(None) };
    let query = [SqlStatement { sql: "SELECT total_changes()", params: vec![] }];
    let rows = lite.inner.run(SqlAccess::Read, "total_changes", &query).await.map_err(|e| format!("total_changes: {e}"))?;
    let cell = rows.first().and_then(|r| r.first()).and_then(|c| c.first()).cloned().flatten().ok_or("total_changes answered no row")?;
    cell.parse().map(Some).map_err(|e| format!("total_changes {cell}: {e}"))
}

async fn join2<A, B>(a: impl std::future::Future<Output = A>, b: impl std::future::Future<Output = B>) -> (A, B) {
    let mut a = Box::pin(a);
    let mut b = Box::pin(b);
    let mut out_a = None;
    let mut out_b = None;
    poll_fn(|cx| {
        if out_a.is_none() {
            if let std::task::Poll::Ready(v) = a.as_mut().poll(cx) {
                out_a = Some(v);
            }
        }
        if out_b.is_none() {
            if let std::task::Poll::Ready(v) = b.as_mut().poll(cx) {
                out_b = Some(v);
            }
        }
        if out_a.is_some() && out_b.is_some() {
            std::task::Poll::Ready((out_a.take().unwrap(), out_b.take().unwrap()))
        } else {
            std::task::Poll::Pending
        }
    })
    .await
}

/// Flushes pending backend stats via pg_stat_force_next_flush() and reads cumulative physical 8 KiB
/// page reads for the current database: (user_table_bytes, total_db_bytes_incl_catalogs).
/// Runs directly on PgSql (bypassing Counted) so SQL call/row counters stay unaffected.
async fn pg_read_bytes(pg: &PgSql) -> Res<(u64, u64)> {
    let others_q = [SqlStatement {
        sql: "SELECT count(*)::bigint FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()",
        params: vec![],
    }];
    let rows = pg.run(SqlAccess::Read, "pg_stats_check", &others_q).await.map_err(|e| format!("pg_stats_check: {e}"))?;
    let other_count = rows
        .first()
        .and_then(|r| r.first())
        .and_then(|row| row.first())
        .and_then(|c| c.as_deref())
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    let flush = [SqlStatement { sql: "SELECT pg_stat_force_next_flush()", params: vec![] }];
    if other_count > 0 {
        let (a, b) = join2(
            pg.run(SqlAccess::Read, "pg_stats_flush", &flush),
            pg.run(SqlAccess::Read, "pg_stats_flush", &flush),
        )
        .await;
        a.map_err(|e| format!("pg_stats_flush: {e}"))?;
        b.map_err(|e| format!("pg_stats_flush: {e}"))?;
    } else {
        pg.run(SqlAccess::Read, "pg_stats_flush", &flush).await.map_err(|e| format!("pg_stats_flush: {e}"))?;
    }
    let query = [SqlStatement {
        sql: "SELECT current_setting('block_size')::bigint, \
              coalesce((SELECT sum(heap_blks_read + idx_blks_read + toast_blks_read + tidx_blks_read)::bigint FROM pg_statio_user_tables), 0), \
              coalesce((SELECT blks_read::bigint FROM pg_stat_database WHERE datname = current_database()), 0)",
        params: vec![],
    }];
    let rows = pg.run(SqlAccess::Read, "pg_stats_read", &query).await.map_err(|e| format!("pg_stats_read: {e}"))?;
    let row = rows.first().and_then(|r| r.first()).ok_or("pg_stats_read: empty result")?;
    let parse = |idx: usize, name: &str| -> Res<u64> {
        let cell = row.get(idx).and_then(|c| c.as_deref()).ok_or_else(|| format!("pg_stats_read: missing {name}"))?;
        cell.parse::<u64>().map_err(|e| format!("pg_stats_read: {name} {cell}: {e}"))
    };
    let bs = parse(0, "block_size")?;
    let user_blks = parse(1, "user_blks")?;
    let db_blks = parse(2, "db_blks")?;
    Ok((user_blks.saturating_mul(bs), db_blks.saturating_mul(bs)))
}

async fn close_host(host: Host) -> &'static str {
    match host {
        Host::Lite(lite) => match lite.inner.close().await {
            Ok(()) => "closed",
            Err(_) => "sqlite close failed",
        },
        Host::Pg(_) | Host::Mem(_) => "dropped",
    }
}

/// Whether the arm's store goes through the Counted SQL wrapper, so its SQL counters are measurements. The in-memory
/// arm's MemoryGates is no SQL store, so it leaves those fields out rather than report zeros.
fn counted(arm: &Arm) -> bool {
    !matches!(arm.kind, Kind::Mem)
}

fn store_disk(arm: &Arm, dir: &Path) -> Option<u64> {
    match arm.kind {
        Kind::Mem => Some(0),
        Kind::GateSqlite => {
            Some(["", "-wal", "-shm", "-journal"].iter().map(|s| dir_bytes(&dir.join(format!("{SQLITE_FILE}{s}")))).sum())
        }
        Kind::GatePg => None,
    }
}

// ---------------------------------------------------------------- modes

struct Args {
    arm: &'static Arm,
    mode: String,
    turns: u64,
    dir: PathBuf,
    url: Option<String>,
    idle: u64,
    workload: String,
    compact_every: u64,
    crash_phase: Option<String>,
    scenario: Option<String>,
}

fn normalize_workload(raw: &str) -> Res<String> {
    match raw.to_ascii_lowercase().as_str() {
        "w" | "default" | "uncompacted" => Ok("W".to_owned()),
        "h" | "hetero" | "heterogeneous" => Ok("H".to_owned()),
        "compact" | "w-compact" => Ok("compact".to_owned()),
        "t" | "workload-t" | "heavy" => Ok("T".to_owned()),
        "f" | "failure" | "workload-f" => Ok("F".to_owned()),
        _ => Err(format!("unknown --workload {raw} (expected W, H, compact, or T)")),
    }
}

fn parse_args() -> Res<Args> {
    let mut arm = None;
    let mut mode = "run".to_owned();
    let mut turns = 1000;
    let mut dir = PathBuf::from(".");
    let mut url = None;
    let mut idle = std::env::var("BENCH_IDLE_K").ok().and_then(|v| v.parse().ok()).unwrap_or(1000);
    let mut workload = normalize_workload(&std::env::var("BENCH_WORKLOAD").unwrap_or_else(|_| "W".to_owned()))?;
    let mut crash_phase: Option<String> = None;
    let mut scenario: Option<String> = std::env::var("BENCH_SCENARIO").ok();
    let mut compact_every = std::env::var("BENCH_COMPACT_EVERY")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(COMPACT_EVERY_DEFAULT);
    let mut values = std::env::args().skip(1);
    while let Some(flag) = values.next() {
        let mut value = || values.next().ok_or_else(|| format!("{flag} needs a value"));
        match flag.as_str() {
            "--arm" => {
                let name = value()?;
                arm = Some(ARMS.iter().find(|a| a.name == name).ok_or_else(|| format!("unknown arm {name}"))?);
            }
            "--mode" => mode = value()?,
            "--turns" => turns = value()?.parse().map_err(|e| format!("--turns: {e}"))?,
            "--dir" | "--work" => dir = value()?.into(),
            "--url" => url = Some(value()?),
            "--idle" => idle = value()?.parse().map_err(|e| format!("--idle: {e}"))?,
            "--workload" => workload = normalize_workload(&value()?)?,
            "--compact-every" => compact_every = value()?.parse().map_err(|e| format!("--compact-every: {e}"))?,
            "--crash-phase" => crash_phase = Some(value()?),
            "--scenario" => scenario = Some(value()?),
            "--verify-wt-parity" => {
                for &(t, r, c) in &[(0u64,0u64,0u64),(0,0,6),(0,0,7),(4,2,7),(9,2,7)] {
                    let s = workload_t::tool_output_t(t, r, c);
                    println!("{t},{r},{c},{}", s.len());
                    std::fs::write(format!("/tmp/wt_rs_{t}_{r}_{c}.txt"), s.as_bytes()).unwrap();
                }
                std::process::exit(0);
            }
            "--verify-hetero-parity" => {
                for &t in &[0u64, 1, 42, 999, 9999] {
                    let s = hetero_tool_output(t);
                    println!("{t},{}", s.len());
                    std::fs::write(format!("/tmp/hetero_rs_{t}.txt"), s.as_bytes()).unwrap();
                }
                std::process::exit(0);
            }
            "--list" => {
                for a in ARMS {
                    println!("{} {} {} {}", a.name, a.backend, a.layout, a.guarantee);
                }
                std::process::exit(0);
            }
            other => return Err(format!("unknown argument {other}")),
        }
    }
    Ok(Args { arm: arm.ok_or("--arm is required")?, mode, turns, dir, url, idle, workload, compact_every, crash_phase, scenario })
}

/// The gate codec policy() gives the arm, recorded on every result line so rows from before and after a codec change
/// under one arm name stay apart.
fn gate_codec(kind: Kind) -> &'static str {
    match kind {
        Kind::Mem | Kind::GateSqlite | Kind::GatePg => "zstd+GATELOG_V1",
    }
}

fn identity(args: &Args) -> serde_json::Map<String, Value> {
    let arm = args.arm;
    let mut out = serde_json::Map::new();
    out.insert("harness".into(), json!(HARNESS));
    out.insert("version".into(), json!(COMMIT));
    out.insert("arm".into(), json!(arm.name));
    out.insert("backend".into(), json!(arm.backend));
    out.insert("layout".into(), json!(arm.layout));
    out.insert("guarantee".into(), json!(arm.guarantee));
    out.insert("gate_codec".into(), json!(gate_codec(arm.kind)));
    out.insert("allocator".into(), json!(ALLOCATOR_NAME));
    out.insert("mode".into(), json!(args.mode));
    out.insert("turns".into(), json!(args.turns));
    out.insert("workload".into(), json!(args.workload));
    if args.workload == "compact" {
        out.insert("compact_every".into(), json!(args.compact_every));
    }
    out
}

async fn run_mode(args: &Args) -> Res<Value> {
    std::fs::create_dir_all(&args.dir).map_err(|e| e.to_string())?;
    let counts = Arc::new(Counts::default());
    let mock = Mock::new(Arc::clone(&counts), &args.workload, args.mode == "resume" && args.workload == "T", None, None);
    let io0 = io();
    let host = connect(args.arm, args, &counts, true).await?;
    let ctx = Ctx::shared();
    let opened = open(&ctx, &host, &mock, SESSION).await?;
    let ready_ms = since_main_ms();
    let ready_rss_kib = status_kib("VmRSS:");
    let sql0 = counts.snap();
    let changes0 = total_changes(&host).await?;
    let mut times = Vec::with_capacity(args.turns as usize);
    let mut compactions_run: u64 = 0;
    let mut compaction_ms_total: f64 = 0.0;
    let loop_start = Instant::now();
    let cpu0 = self_cpu_s();
    for at in 0..args.turns {
        let started = Instant::now();
        turn(&opened, at, &args.workload, false).await?;
        times.push(started.elapsed().as_secs_f64() * 1e3);
        if args.workload == "compact"
            && args.compact_every > 0
            && (at + 1) % args.compact_every == 0
            && (at + 1) < args.turns
        {
            let c_started = Instant::now();
            opened.agent.compact().await.map_err(|e| format!("compact after turn {at}: {e}"))?;
            compaction_ms_total += c_started.elapsed().as_secs_f64() * 1e3;
            compactions_run += 1;
        }
    }
    let loop_s = loop_start.elapsed().as_secs_f64();
    let loop_cpu_s = (self_cpu_s() - cpu0).max(0.0);
    let loop_peak_kib = status_kib("VmHWM:");
    let close_started = Instant::now();
    close_session(opened).await?;
    let close_ms = close_started.elapsed().as_secs_f64() * 1e3;
    let mut sql = counts.snap().minus(sql0);
    if let (Some(before), Some(after)) = (changes0, total_changes(&host).await?) {
        sql.rows_written = after - before;
    }
    let closed = close_host(host).await;
    let io1 = io();
    let requests = mock.requests.load(Ordering::Acquire);
    let tool_calls = mock.tool_calls.load(Ordering::Acquire);
    let mock_compactions = mock.compactions.load(Ordering::Acquire);
    let expected_reqs = if args.workload == "T" { 4 * args.turns + mock_compactions } else { 2 * args.turns + mock_compactions };
    let expected_tools = if args.workload == "T" { workload_t::CALLS_PER_TURN * args.turns } else { args.turns };
    if requests != expected_reqs || tool_calls != expected_tools {
        return Err(format!("workload drifted: {requests} model requests (expected {expected_reqs}) and {tool_calls} tool calls (expected {expected_tools}) for {} turns", args.turns));
    }
    let mut sorted = times.clone();
    sorted.sort_by(f64::total_cmp);
    let mut out = identity(args);
    let mean = times.iter().sum::<f64>() / times.len().max(1) as f64;
    out.insert("turn_ms_mean".into(), json!(r3(mean)));
    out.insert("turn_ms_p50".into(), json!(r3(percentile(&sorted, 0.50))));
    out.insert("turn_ms_p99".into(), json!(r3(percentile(&sorted, 0.99))));
    out.insert("loop_s".into(), json!(r3(loop_s)));
    // Driver-reported CPU over the turn loop only (every thread of this process: nanocode, its store client and the in-process mock
    // model; not the Postgres server, and none of the probing before and after the loop).
    out.insert("loop_cpu_s".into(), json!(r3(loop_cpu_s)));
    out.insert("turn_cpu_ms".into(), json!(r3(loop_cpu_s * 1e3 / args.turns.max(1) as f64)));
    let write_bytes = io1.write_bytes - io0.write_bytes;
    let compactions = compactions_run.max(mock_compactions);
    let raw_payload = if args.workload == "T" { workload_t::raw_tool_bytes_t(args.turns) } else { raw_payload_bytes(args.turns, compactions) };
    let semantic_payload = if args.workload == "T" { workload_t::semantic_payload_bytes_t(args.turns) } else { semantic_payload_bytes(args.turns, compactions) };
    out.insert("write_bytes".into(), json!(write_bytes));
    out.insert("cancelled_write_bytes".into(), json!(io1.cancelled_write_bytes - io0.cancelled_write_bytes));
    out.insert("wchar".into(), json!(io1.wchar - io0.wchar));
    out.insert("raw_payload_bytes".into(), json!(raw_payload));
    out.insert("semantic_payload_bytes".into(), json!(semantic_payload));
    if args.workload == "T" {
        out.insert("raw_tool_bytes".into(), json!(workload_t::raw_tool_bytes_t(args.turns)));
        out.insert("tool_calls_total".into(), json!(tool_calls));
        let outer_tool_ms: f64 = {
            let guard = mock.tool_spans.lock().unwrap();
            guard
                .values()
                .map(|intervals| {
                    if intervals.is_empty() {
                        return 0.0;
                    }
                    let mut sorted = intervals.clone();
                    sorted.sort_by_key(|&(s, e)| (s, e));
                    let (mut cur_s, mut cur_e) = sorted[0];
                    let mut sum_s = 0.0;
                    for &(s, e) in &sorted[1..] {
                        if s <= cur_e {
                            if e > cur_e { cur_e = e; }
                        } else {
                            sum_s += cur_e.saturating_duration_since(cur_s).as_secs_f64();
                            cur_s = s;
                            cur_e = e;
                        }
                    }
                    sum_s += cur_e.saturating_duration_since(cur_s).as_secs_f64();
                    sum_s * 1e3
                })
                .sum()
        };
        let outer_tool_ms_per_turn = outer_tool_ms / args.turns.max(1) as f64;
        let mut wt_timing_res: Option<(f64, usize)> = None;
        if let Some(ref p) = mock.wt_timing_log {
            if let Ok(contents) = std::fs::read_to_string(p) {
                let mut by_round: std::collections::HashMap<(u64, u64), Vec<(u64, u64)>> = std::collections::HashMap::new();
                for ln in contents.lines() {
                    let parts: Vec<&str> = ln.split_whitespace().collect();
                    if parts.len() < 5 { continue; }
                    if let (Ok(t), Ok(r), Ok(s), Ok(e)) = (
                        parts[0].parse::<u64>(),
                        parts[1].parse::<u64>(),
                        parts[3].parse::<u64>(),
                        parts[4].parse::<u64>(),
                    ) {
                        by_round.entry((t, r)).or_default().push((s, e.max(s)));
                    }
                }
                let mut total_ns: u128 = 0;
                let mut max_par: usize = 0;
                for mut spans in by_round.into_values() {
                    if spans.is_empty() { continue; }
                    spans.sort_unstable();
                    let (mut cur_s, mut cur_e) = spans[0];
                    let mut events: Vec<(u64, i32)> = Vec::with_capacity(spans.len() * 2);
                    for (i, &(s, e)) in spans.iter().enumerate() {
                        events.push((s, 1));
                        events.push((e, -1));
                        if i == 0 { continue; }
                        if s <= cur_e {
                            if e > cur_e { cur_e = e; }
                        } else {
                            total_ns += (cur_e - cur_s) as u128;
                            cur_s = s;
                            cur_e = e;
                        }
                    }
                    total_ns += (cur_e - cur_s) as u128;
                    events.sort_unstable();
                    let mut cur: i32 = 0;
                    for &(_, d) in &events {
                        cur += d;
                        if cur > max_par as i32 { max_par = cur as usize; }
                    }
                }
                let per_turn = (total_ns as f64 / 1e6) / args.turns.max(1) as f64;
                wt_timing_res = Some((per_turn, max_par));
            }
            let _ = std::fs::remove_file(p);
        }
        let tool_exec_ms_per_turn = wt_timing_res.map(|(v, _)| v).unwrap_or(outer_tool_ms_per_turn);
        let harness_ms_per_turn = (mean - tool_exec_ms_per_turn).max(0.0);
        out.insert("tool_exec_mode".into(), json!(mock.tool_exec_mode));
        out.insert("tool_exec_ms_per_turn".into(), json!(r3(tool_exec_ms_per_turn)));
        out.insert("harness_ms_per_turn".into(), json!(r3(harness_ms_per_turn)));
        if let Some((_, max_par)) = wt_timing_res {
            out.insert("tool_parallelism_max".into(), json!(max_par));
            out.insert("tool_spawn_wall_ms_per_turn".into(), json!(r3(outer_tool_ms_per_turn)));
        }
        if args.arm.kind != Kind::Mem && args.arm.kind != Kind::GatePg && semantic_payload > 0 {
            out.insert("written_over_raw".into(), json!(r3(write_bytes as f64 / semantic_payload as f64)));
        }
    }
    if args.arm.kind != Kind::Mem && args.arm.kind != Kind::GatePg && raw_payload > 0 {
        out.insert("write_amp".into(), json!(r3(write_bytes as f64 / raw_payload as f64)));
    }
    if args.workload == "compact" || compactions > 0 {
        out.insert("compactions".into(), json!(compactions));
        if args.workload == "compact" || compactions_run > 0 {
            out.insert("compaction_ms_total".into(), json!(r3(compaction_ms_total)));
        }
    }
    if counted(args.arm) {
        out.insert("bound_bytes".into(), json!(sql.bound_bytes));
        out.insert("statements".into(), json!(sql.write_statements));
        out.insert("sql_calls".into(), json!(sql.calls));
        out.insert("sql_writes".into(), json!(sql.writes));
        out.insert("sql_rows_read".into(), json!(sql.rows_read));
        if args.arm.kind != Kind::GatePg {
            out.insert("rows_written".into(), json!(sql.rows_written));
        }
    }
    if let Some(disk) = store_disk(args.arm, &args.dir) {
        out.insert("disk_bytes_after_close".into(), json!(disk));
    }
    out.insert("ready_rss_mb".into(), json!(r3(ready_rss_kib as f64 / 1024.0)));
    out.insert("loop_peak_rss_mb".into(), json!(r3(loop_peak_kib as f64 / 1024.0)));
    out.insert("close_ms".into(), json!(r3(close_ms)));
    out.insert("peak_rss_mb".into(), json!(r3(status_kib("VmHWM:") as f64 / 1024.0)));
    out.insert("main_to_ready_ms".into(), json!(r3(ready_ms)));
    out.insert("first_turn_ms".into(), json!(r3(times.first().copied().unwrap_or(0.0))));
    out.insert("model_requests".into(), json!(requests));
    out.insert("overflows".into(), json!(mock.overflows.load(Ordering::Acquire)));
    out.insert("max_input_tokens".into(), json!(mock.max_input_tokens.load(Ordering::Acquire)));
    out.insert("transport".into(), json!(bench_transport_mode()));
    out.insert("request_body_bytes".into(), json!(mock.body_bytes.load(Ordering::Acquire)));
    out.insert("tool_calls".into(), json!(tool_calls));
    out.insert("store_close".into(), json!(closed));
    Ok(Value::Object(out))
}

struct Reopened {
    open_ms: f64,
    /// Baseline to open() returned: store connect (cold) plus the session restore open() does.
    session_open_ms: f64,
    /// open() returned to the resumed turn's first model request: submit, the rest of the restore, and the request render.
    first_request_ms: f64,
    first_request_bytes: u64,
    turn_ms: f64,
    close_ms: f64,
    close_wchar: u64,
    close_bound_bytes: u64,
    close_rows_written: u64,
    close_write_statements: u64,
    read_bytes: u64,
    rchar: u64,
    pg_read: Option<(u64, u64)>,
    sql: Snap,
    first: Instant,
}

/// Opens the session, runs turn at, closes it. Clock, io and SQL counters start at the given baseline
/// (before the store was opened, for the cold reopen) and stop at the turn's first model request.
async fn reopen(host: &Host, mock: &Arc<Mock>, counts: &Counts, at: u64, workload: &str, base: (Instant, Io, Snap)) -> Res<Reopened> {
    *mock.first.lock().unwrap() = None;
    *mock.first_pg_stats.lock().unwrap() = None;
    let opened = open(&Ctx::fresh(), host, mock, SESSION).await?;
    let session_open = Instant::now();
    turn(&opened, at, workload, false).await?;
    let pg_first = match mock.first_pg_stats.lock().unwrap().take() {
        Some(res) => Some(res?),
        None => None,
    };
    let stats_overhead = pg_first.map_or(Duration::ZERO, |s| s.overhead);
    let turn_ms = base.0.elapsed().saturating_sub(stats_overhead).as_secs_f64() * 1e3;
    let close_base = (Instant::now(), io(), counts.snap());
    close_session(opened).await?;
    let close_ms = close_base.0.elapsed().as_secs_f64() * 1e3;
    let close_io = io();
    let close_sql = counts.snap().minus(close_base.2);
    let first = mock.first.lock().unwrap().ok_or("the resumed turn sent no request")?;
    Ok(Reopened {
        open_ms: (first.at - base.0).as_secs_f64() * 1e3,
        session_open_ms: (session_open - base.0).as_secs_f64() * 1e3,
        first_request_ms: (first.at.saturating_duration_since(session_open)).as_secs_f64() * 1e3,
        first_request_bytes: first.body_bytes,
        turn_ms,
        close_ms,
        close_wchar: close_io.wchar - close_base.1.wchar,
        close_bound_bytes: close_sql.bound_bytes,
        close_rows_written: close_sql.rows_written,
        close_write_statements: close_sql.write_statements,
        read_bytes: first.io.read_bytes - base.1.read_bytes,
        rchar: first.io.rchar - base.1.rchar,
        pg_read: pg_first.map(|s| (s.user_bytes, s.db_bytes)),
        sql: first.sql.minus(base.2),
        first: first.at,
    })
}

async fn resume_mode(args: &Args) -> Res<Value> {
    if args.arm.kind == Kind::Mem {
        return Err("the in-memory arm has nothing to resume".into());
    }
    let counts = Arc::new(Counts::default());
    let mock = Mock::new(Arc::clone(&counts), &args.workload, args.mode == "resume" && args.workload == "T", None, None);
    // Postgres: the client connects before the clock (the server stays up).
    let pre = if args.arm.kind == Kind::GatePg { Some(connect(args.arm, args, &counts, false).await?) } else { None };
    let base = (Instant::now(), io(), counts.snap());
    let host = match pre {
        Some(host) => host,
        None => connect(args.arm, args, &counts, false).await?,
    };
    let connect_ms = base.0.elapsed().as_secs_f64() * 1e3;
    // Fresh Postgres clone starts at zero cumulative stats; do not query pg_statio before cold reopen
    // so we never pre-warm system catalogs between drop_caches() and the cold resume.
    if let Host::Pg(pg) = &host {
        *mock.pg_stats.lock().unwrap() = Some(Arc::clone(pg));
    }
    let cold = reopen(&host, &mock, &counts, args.turns, &args.workload, base).await?;
    let exec_cold = exec_ms().map(|now| now - cold.first.elapsed().as_secs_f64() * 1e3);
    let main_cold = START.get().map_or(0.0, |s| (cold.first - *s).as_secs_f64() * 1e3);
    let warm_base_pg = match &host {
        Host::Pg(pg) => Some(pg_read_bytes(&pg.inner).await?),
        _ => None,
    };
    let warm = reopen(&host, &mock, &counts, args.turns + 1, &args.workload, (Instant::now(), io(), counts.snap())).await?;
    *mock.pg_stats.lock().unwrap() = None;
    let closed = close_host(host).await;
    let mut out = identity(args);
    out.insert("resume_ms".into(), json!(r3(cold.open_ms)));
    out.insert("main_to_ready_ms".into(), json!(r3(main_cold)));
    if let Some(ms) = exec_cold {
        out.insert("exec_to_ready_ms".into(), json!(r3(ms)));
    }
    if let (Some((cold_user, cold_db)), Some((warm_u0, warm_d0)), Some((warm_u1, warm_d1))) = (cold.pg_read, warm_base_pg, warm.pg_read) {
        out.insert("client_resume_read_bytes".into(), json!(cold.read_bytes));
        out.insert("resume_read_bytes".into(), json!(cold_user));
        out.insert("pg_resume_db_read_bytes".into(), json!(cold_db));
        out.insert("client_resume_warm_read_bytes".into(), json!(warm.read_bytes));
        out.insert("resume_warm_read_bytes".into(), json!(warm_u1.saturating_sub(warm_u0)));
        out.insert("pg_resume_warm_db_read_bytes".into(), json!(warm_d1.saturating_sub(warm_d0)));
        out.insert("resume_read_source".into(), json!("server pg_statio_user_tables blks_read * block_size (8 KiB pages, first-request window)"));
    } else {
        out.insert("resume_read_bytes".into(), json!(cold.read_bytes));
        out.insert("resume_warm_read_bytes".into(), json!(warm.read_bytes));
    }
    out.insert("resume_rchar".into(), json!(cold.rchar));
    if counted(args.arm) {
        out.insert("resume_rows_read".into(), json!(cold.sql.rows_read));
        out.insert("resume_sql_bytes_read".into(), json!(cold.sql.bytes_read));
        out.insert("resume_sql_calls".into(), json!(cold.sql.calls));
        out.insert("resume_warm_rows_read".into(), json!(warm.sql.rows_read));
        out.insert("resume_warm_sql_bytes_read".into(), json!(warm.sql.bytes_read));
    }
    out.insert("resume_store_open_ms".into(), json!(r3(connect_ms)));
    // resume_ms = resume_session_open_ms + resume_first_request_ms (the first includes resume_store_open_ms).
    out.insert("resume_session_open_ms".into(), json!(r3(cold.session_open_ms)));
    out.insert("resume_first_request_ms".into(), json!(r3(cold.first_request_ms)));
    out.insert("resume_first_request_bytes".into(), json!(cold.first_request_bytes));
    out.insert("resume_warm_session_open_ms".into(), json!(r3(warm.session_open_ms)));
    out.insert("resume_warm_first_request_ms".into(), json!(r3(warm.first_request_ms)));
    out.insert("resume_turn_ms".into(), json!(r3(cold.turn_ms)));
    out.insert("resume_warm_ms".into(), json!(r3(warm.open_ms)));
    out.insert("resume_warm_rchar".into(), json!(warm.rchar));
    out.insert("resume_warm_turn_ms".into(), json!(r3(warm.turn_ms)));
    out.insert("resume_close_ms".into(), json!(r3(cold.close_ms)));
    out.insert("resume_warm_close_ms".into(), json!(r3(warm.close_ms)));
    out.insert("resume_close_wchar".into(), json!(cold.close_wchar));
    out.insert("resume_close_bound_bytes".into(), json!(cold.close_bound_bytes));
    out.insert("resume_close_rows_written".into(), json!(cold.close_rows_written));
    out.insert("resume_close_write_statements".into(), json!(cold.close_write_statements));
    out.insert("resume_warm_close_write_statements".into(), json!(warm.close_write_statements));
    out.insert("resume_warm_close_bound_bytes".into(), json!(warm.close_bound_bytes));
    out.insert("peak_rss_mb".into(), json!(r3(status_kib("VmHWM:") as f64 / 1024.0)));
    out.insert("store_close".into(), json!(closed));
    if args.workload == "T" {
        if let Some(ref buf) = *mock.captured_body.lock().unwrap() {
            let ret = workload_t::verify_retention_t(buf, args.turns);
            out.insert("expected_outputs".into(), json!(ret.expected_outputs));
            out.insert("present_outputs".into(), json!(ret.present_outputs));
            out.insert("intact_outputs".into(), json!(ret.intact_outputs));
            out.insert("truncated_outputs".into(), json!(ret.truncated_outputs));
            out.insert("compacted_outputs".into(), json!(ret.compacted_outputs));
            out.insert("expected_tool_bytes".into(), json!(ret.expected_tool_bytes));
            out.insert("retained_tool_bytes".into(), json!(ret.retained_tool_bytes));
            out.insert("output_retention_ratio".into(), json!(ret.output_retention_ratio));
            out.insert("context_output_share".into(), json!(ret.context_output_share));
        }
    }
    out.insert("verified_turns".into(), json!([args.turns, args.turns + 1]));
    Ok(Value::Object(out))
}

async fn idle_mode(args: &Args) -> Res<Value> {
    std::fs::create_dir_all(&args.dir).map_err(|e| e.to_string())?;
    let counts = Arc::new(Counts::default());
    let mock = Mock::new(Arc::clone(&counts), &args.workload, args.mode == "resume" && args.workload == "T", None, None);
    let host = connect(args.arm, args, &counts, true).await?;
    let ctx = Ctx::shared();
    let first = open(&ctx, &host, &mock, SESSION).await?;
    let rss0 = status_kib("VmRSS:");
    let started = Instant::now();
    let mut held = Vec::with_capacity(args.idle as usize);
    for index in 0..args.idle {
        held.push(open(&ctx, &host, &mock, &format!("0190f5a2-7c1e-7000-8000-{index:012x}")).await?);
    }
    let open_ms = started.elapsed().as_secs_f64() * 1e3;
    let rss1 = status_kib("VmRSS:");
    let mut out = identity(args);
    out.insert("idle_sessions".into(), json!(args.idle));
    out.insert("idle_kib_per_session".into(), json!(r3((rss1 as f64 - rss0 as f64) / args.idle.max(1) as f64)));
    out.insert("rss_before_mb".into(), json!(r3(rss0 as f64 / 1024.0)));
    out.insert("rss_after_mb".into(), json!(r3(rss1 as f64 / 1024.0)));
    out.insert("idle_open_ms_total".into(), json!(r3(open_ms)));
    out.insert("peak_rss_mb".into(), json!(r3(status_kib("VmHWM:") as f64 / 1024.0)));
    drop(held);
    drop(first);
    let _ = close_host(host).await;
    Ok(Value::Object(out))
}

async fn start_mode(args: &Args) -> Res<Value> {
    std::fs::create_dir_all(&args.dir).map_err(|e| e.to_string())?;
    let counts = Arc::new(Counts::default());
    let mock = Mock::new(Arc::clone(&counts), &args.workload, args.mode == "resume" && args.workload == "T", None, None);
    let host = connect(args.arm, args, &counts, true).await?;
    let opened = open(&Ctx::shared(), &host, &mock, SESSION).await?;
    let ready = since_main_ms();
    let exec = exec_ms();
    let mut out = identity(args);
    out.insert("main_to_ready_ms".into(), json!(r3(ready)));
    if let Some(ms) = exec {
        out.insert("exec_to_ready_ms".into(), json!(r3(ms)));
    }
    out.insert("peak_rss_mb".into(), json!(r3(status_kib("VmHWM:") as f64 / 1024.0)));
    drop(opened);
    let _ = close_host(host).await;
    Ok(Value::Object(out))
}

async fn crash_mode(args: &Args) -> Res<Value> {
    if args.arm.kind == Kind::Mem {
        return Err(format!("arm {} cannot run crash mode (requires a GateLog-backed arm)", args.arm.name));
    }
    std::fs::create_dir_all(&args.dir).map_err(|e| e.to_string())?;
    let log_path = args.dir.join("tool-exec-log.jsonl");
    let phase = args.crash_phase.as_deref().unwrap_or("kill");
    let counts = Arc::new(Counts::default());
    if phase == "kill" {
        let _ = std::fs::remove_file(&log_path);
        // Kill right after Turn 2 Round 1 completes (post-edit External call, when mock sees turn=2, next_round=2)
        let mock = Mock::new(Arc::clone(&counts), "T", false, Some((2, 2)), Some(log_path));
        let host = connect(args.arm, args, &counts, true).await?;
        let ctx = Ctx::shared();
        let opened = open(&ctx, &host, &mock, SESSION).await?;
        turn(&opened, 0, "T", false).await?;
        turn(&opened, 1, "T", false).await?;
        // Turn 2 will hard-exit(137) inside Mock::reply right after Round 1 (edit) finishes!
        let _ = turn(&opened, 2, "T", false).await;
        return Err("crash kill phase did not exit as expected".into());
    }
    // Recover phase: reopen store in fresh process, inspect pending turns, complete turn 2 + turn 3
    let mock = Mock::new(Arc::clone(&counts), "T", true, None, Some(log_path.clone()));
    let t0 = Instant::now();
    let host = connect(args.arm, args, &counts, false).await?;
    let opened = open(&Ctx::fresh(), &host, &mock, SESSION).await?;
    let pending_before = opened.log.pending().await.map_err(|e| format!("pending: {e}"))?.len();
    // Pending-only recovery: only drive Turn 2 if the reopened store actually retained it as pending.
    let t2_res = if pending_before > 0 {
        turn(&opened, 2, "T", true).await
    } else {
        Err("no pending turn on reopen (store lost in-flight turn 2)".into())
    };
    let t2_ok = t2_res.is_ok();
    let t3_res = turn(&opened, 3, "T", false).await;
    let t3_ok = t3_res.is_ok();
    let resume_ms = mock.first.lock().unwrap().map(|f| (f.at - t0).as_secs_f64() * 1e3).unwrap_or(0.0);
    close_session(opened).await?;
    let _ = close_host(host).await;

    // Count executions and duplicates from tool-exec-log.jsonl via unified evaluator
    let mut records: Vec<workload_t::CrashRecord> = Vec::new();
    if let Ok(text) = std::fs::read_to_string(&log_path) {
        for line in text.lines() {
            if let Ok(v) = serde_json::from_str::<Value>(line) {
                let turn = v.get("turn").and_then(Value::as_u64).unwrap_or(0);
                let round = v.get("round").and_then(Value::as_u64).unwrap_or(0);
                let call = v.get("call").and_then(Value::as_u64).unwrap_or(0);
                let external = v.get("external").and_then(Value::as_bool).unwrap_or(false);
                records.push(workload_t::CrashRecord { turn, round, call, external });
            }
        }
    }
    let parity = workload_t::evaluate_crash_parity(t2_ok, t3_ok, &records, 4);

    let mut out = identity(args);
    out.insert("workload".into(), json!("T"));
    out.insert("resume_ms".into(), json!(r3(resume_ms)));
    out.insert("pending_turns_on_reopen".into(), json!(pending_before));
    out.insert("total_tool_executions".into(), json!(parity.total_tool_executions));
    out.insert("unique_tool_executions".into(), json!(parity.unique_tool_executions));
    out.insert("expected_tool_executions".into(), json!(parity.expected_tool_executions));
    out.insert("missing_tool_calls".into(), json!(parity.missing_tool_calls));
    out.insert("duplicate_tool_executions".into(), json!(parity.duplicate_tool_executions));
    out.insert("duplicate_external_executions".into(), json!(parity.duplicate_external_executions));
    out.insert("turn2_completed".into(), json!(parity.turn2_completed));
    out.insert("turn3_completed".into(), json!(parity.turn3_completed));
    out.insert("state_parity".into(), json!(parity.state_parity));
    out.insert("crash_recovery_behavior".into(), json!(parity.crash_recovery_behavior));
    if let Err(e) = &t2_res { out.insert("turn2_err".into(), json!(e)); }
    if let Err(e) = &t3_res { out.insert("turn3_err".into(), json!(e)); }
    if let Some(ref buf) = *mock.captured_body.lock().unwrap() {
        let ret = workload_t::verify_retention_t(buf, 2);
        out.insert("output_retention_ratio".into(), json!(ret.output_retention_ratio));
        out.insert("context_output_share".into(), json!(ret.context_output_share));
        out.insert("intact_outputs".into(), json!(ret.intact_outputs));
        out.insert("expected_outputs".into(), json!(ret.expected_outputs));
        out.insert("truncated_outputs".into(), json!(ret.truncated_outputs));
        out.insert("compacted_outputs".into(), json!(ret.compacted_outputs));
    }
    Ok(Value::Object(out))
}

async fn main_async() -> Res<()> {
    let args = parse_args()?;
    let value = if args.workload == "F" {
        workload_f::run(&args).await?
    } else {
        match args.mode.as_str() {
        "run" | "fsync" => run_mode(&args).await?,
        "resume" => resume_mode(&args).await?,
        "chain" => chain_mode(&args).await?,
        "crash" => crash_mode(&args).await?,
        "idle" => idle_mode(&args).await?,
        "start" => start_mode(&args).await?,
            other => return Err(format!("unknown mode {other}")),
        }
    };
    let mut stdout = std::io::stdout().lock();
    writeln!(stdout, "{value}").map_err(|e| e.to_string())?;
    stdout.flush().map_err(|e| e.to_string())
}

fn main() -> std::process::ExitCode {
    START.get_or_init(Instant::now);
    let runtime = match nanocode_executor::Builder::new_current_thread().enable_all().build() {
        Ok(runtime) => runtime,
        Err(error) => {
            eprintln!("nanocode-driver: runtime: {error}");
            return std::process::ExitCode::FAILURE;
        }
    };
    match runtime.block_on(main_async()) {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("nanocode-driver: {error}");
            std::process::ExitCode::FAILURE
        }
    }
}

#[cfg(feature = "heap")]
#[global_allocator]
static ALLOCATOR: nanocode_sys::alloc::Heap = nanocode_sys::alloc::Heap;

const ALLOCATOR_NAME: &str = if cfg!(feature = "heap") { "nanocode-heap" } else { "system" };

struct ChainSink(usize);

impl nanocode_gatelog::LiveSink for ChainSink {
    fn head(&mut self, _head: nanocode_gatelog::Head) -> Result<(), StoreError> {
        Ok(())
    }

    fn gate(&mut self, _seq: u64, record: &[u8]) -> Result<(), StoreError> {
        self.0 += record.len();
        Ok(())
    }
}

async fn chain_mode(args: &Args) -> Res<Value> {
    use nanocode_gatelog::GateStore;
    let inner = nanocode_store_sqlite::Sqlite::open(&args.dir.join(SQLITE_FILE), Synchronous::Full).map_err(|e| e.to_string())?;
    let gates = SqlGates::sole(Arc::new(inner)).await.map_err(|e| format!("gates: {e}"))?;
    let session = nanocode_gatelog::Session::new(SESSION);
    let tip = gates.tip(&session).await.map_err(|e| e.to_string())?.ok_or("no tip")?.head.last;
    let mut out = serde_json::Map::new();
    for (name, offset) in [("keyframe", 1_u64), ("chain_end", 32_u64)] {
        let seqs: Vec<u64> = (0..).map(|k| k * 32 + offset).take_while(|seq| *seq <= tip).collect();
        let mut passes = Vec::new();
        for _ in 0..5 {
            let started = Instant::now();
            let mut sink = ChainSink(0);
            for seq in &seqs {
                gates.gates_after(&session, seq - 1, 1, &mut sink).await.map_err(|e| e.to_string())?;
            }
            passes.push(started.elapsed().as_secs_f64() * 1e6 / seqs.len() as f64);
        }
        passes.sort_by(f64::total_cmp);
        out.insert(format!("{name}_us_per_gate"), json!(passes[2]));
        out.insert(format!("{name}_gates"), json!(seqs.len()));
    }
    Ok(Value::Object(out))
}
