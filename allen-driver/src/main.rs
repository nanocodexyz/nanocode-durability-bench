//! Allen driver for the nanocode durability bench (SPEC.md, workload W).
//!
//!   allen-driver --arm ARM --mode run|resume|idle|start --turns N --work DIR
//!
//! ARM selects the store: allen-mem (InMemoryStore), allen-sqlite-tmpfs (SqliteAgentStore on /dev/shm, an in-memory
//! floor: InMemoryStore costs O(N) per turn and is slower than SQLite from N = 1,000) or allen-sqlite-strict
//! (SqliteAgentStore with its defaults: WAL, synchronous=FULL). fsync mode is run mode under strace (run.sh wraps it). Prints exactly one JSON line to
//! stdout; diagnostics go to stderr.

use allen_model::provider::{
    CompletionRequest, CompletionResponse, Message, ModelProvider, ProviderError, ProviderErrorKind, Role, StopReason,
    StreamEvent, WireProtocol,
};
use allen_policy::policy::{
    ActionDescriptor, Allowlist, EffectClass, ExecutionRole, Permit, PolicyCeiling, PolicyGate, StaticPolicyGate,
    ToolIdentity,
};
use allen_runtime::{
    CompactionConfig, EventSink, ExecutionMode, PromptPrefix, RuntimeEvent, RuntimeOptions, SessionRuntime,
    StaticToolRegistry, Tool, ToolDescribeError, ToolOutput, TurnStopReason,
};
use allen_store::{AgentStore, InMemoryStore, LeaseStore, OwnerId, SessionStore};
use allen_store_sqlite::{SqliteAgentStore, SqliteStoreConfig};
use allen_types::ids::{CommandId, SessionId, TenantId};
use allen_types::lifecycle::CommandSettlement;
use allen_types::money::{MicroUsd, TokenUsage};
use allen_types::session::{
    ContentBlock, InputBehavior, SessionCommand, SessionCommandBody, SessionEntryPayload, ThinkingLevel,
};
use allen_types::tool::ToolDeclaration;
use futures_util::future::BoxFuture;
use futures_util::stream::{self, BoxStream};
use serde_json::{Value, json};
use std::num::NonZeroU64;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tokio::sync::{mpsc, watch};

type DynErr = Box<dyn std::error::Error + Send + Sync>;
type Res<T> = Result<T, DynErr>;

const HARNESS: &str = "allen";
const COMMIT: &str = env!("ALLEN_COMMIT");
const TENANT: &str = "org:bench";
const SESSION: &str = "sess-bench-0";
const OWNER: &str = "bench-worker";
const MODEL: &str = "claude-sonnet-4-6";
const CONTEXT_WINDOW_TOKENS: u64 = 200_000;
const LEASE_TTL: Duration = Duration::from_secs(24 * 3600);
const PROMPT_BYTES: usize = 200;
const TOOL_OUTPUT_BYTES: usize = 1200;
const ANSWER_BYTES: usize = 300;
const COMPACT_SUMMARY_BYTES: usize = 600;
const DB_FILE: &str = "allen.sqlite";

// ---------------------------------------------------------------- workload W content (SPEC: filler, byte for byte)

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
    static O: OnceLock<String> = OnceLock::new();
    O.get_or_init(|| filler("Settlement notes v1.", TOOL_OUTPUT_BYTES))
}

fn answer() -> &'static str {
    static A: OnceLock<String> = OnceLock::new();
    A.get_or_init(|| filler("Summary: the batch settled on time.", ANSWER_BYTES))
}

fn compact_summary() -> &'static str {
    static C: OnceLock<String> = OnceLock::new();
    C.get_or_init(|| filler("Compaction summary: prior settlement batches reconciled.", COMPACT_SUMMARY_BYTES))
}

// ---------------------------------------------------------------- SQLite statement / row counters

/// Counts statements, rows returned and rows changed on every SQLite connection the process opens, through an
/// auto-extension that installs a trace_v2 hook (the store's own connection included; no store change).
mod sqlstats {
    use libsqlite3_sys as ffi;
    use std::collections::HashMap;
    use std::ffi::{CStr, c_char, c_int, c_uint, c_void};
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicU64, Ordering};

    pub static STATEMENTS: AtomicU64 = AtomicU64::new(0);
    pub static ROWS_READ: AtomicU64 = AtomicU64::new(0);
    static CLOSED_CHANGES: AtomicU64 = AtomicU64::new(0);
    static LIVE: Mutex<Option<HashMap<usize, i64>>> = Mutex::new(None);

    unsafe extern "C" fn trace(mask: c_uint, _ctx: *mut c_void, p: *mut c_void, x: *mut c_void) -> c_int {
        match mask {
            ffi::SQLITE_TRACE_STMT => {
                // Trigger sub-programs report their text as "-- ..."; count top-level statements only.
                let sql = x as *const c_char;
                let top = sql.is_null() || !unsafe { CStr::from_ptr(sql) }.to_bytes().starts_with(b"--");
                if top {
                    STATEMENTS.fetch_add(1, Ordering::Relaxed);
                }
            }
            ffi::SQLITE_TRACE_ROW => {
                ROWS_READ.fetch_add(1, Ordering::Relaxed);
            }
            ffi::SQLITE_TRACE_PROFILE => {
                let db = unsafe { ffi::sqlite3_db_handle(p as *mut ffi::sqlite3_stmt) };
                let tc = unsafe { ffi::sqlite3_total_changes64(db) };
                let mut g = LIVE.lock().unwrap();
                g.get_or_insert_with(HashMap::new).insert(db as usize, tc);
            }
            ffi::SQLITE_TRACE_CLOSE => {
                let db = p as *mut ffi::sqlite3;
                let tc = unsafe { ffi::sqlite3_total_changes64(db) };
                let mut g = LIVE.lock().unwrap();
                g.get_or_insert_with(HashMap::new).remove(&(db as usize));
                CLOSED_CHANGES.fetch_add(tc.max(0) as u64, Ordering::Relaxed);
            }
            _ => {}
        }
        0
    }

    unsafe extern "C" fn entry(
        db: *mut ffi::sqlite3,
        _err: *mut *mut c_char,
        _api: *const ffi::sqlite3_api_routines,
    ) -> c_int {
        let mask = ffi::SQLITE_TRACE_STMT | ffi::SQLITE_TRACE_ROW | ffi::SQLITE_TRACE_PROFILE | ffi::SQLITE_TRACE_CLOSE;
        unsafe { ffi::sqlite3_trace_v2(db, mask as c_uint, Some(trace), std::ptr::null_mut()) };
        ffi::SQLITE_OK
    }

    pub fn install() {
        // SAFETY: registers a process-wide entry point SQLite calls with (db, errmsg, api) for every new connection.
        unsafe {
            let f = entry as *const ();
            ffi::sqlite3_auto_extension(Some(std::mem::transmute(f)));
        }
    }

    /// Rows changed (INSERT/UPDATE/DELETE, sqlite3_total_changes64) across every connection so far.
    pub fn rows_written() -> u64 {
        let live: i64 = LIVE.lock().unwrap().as_ref().map(|m| m.values().sum()).unwrap_or(0);
        CLOSED_CHANGES.load(Ordering::Relaxed) + live.max(0) as u64
    }
}

// ---------------------------------------------------------------- O(1) mock model

#[derive(Default)]
struct SizeCache {
    prefix_len: usize,
    sys_sig: Vec<(usize, String)>,
    first_non_sys_sig: Option<(usize, String)>,
    sys_bytes: usize,
    sys_count: usize,
    msg_bytes: usize,
    msg_count: usize,
    last_wire_role: Option<&'static str>,
    tools_len: usize,
    tools_bytes: usize,
}

fn json_len(v: &Value) -> usize {
    serde_json::to_vec(v).map_or(0, |b| b.len())
}

fn text_sig(m: &Message, from_end: bool) -> (usize, String) {
    let mut total = 0usize;
    let mut sample = String::new();
    for b in &m.content {
        let s = match b {
            ContentBlock::Text { text } => text.as_str(),
            ContentBlock::ToolResult { content, .. } => content.as_str(),
            ContentBlock::ToolCall { id, .. } => id.as_str(),
            _ => "",
        };
        total += s.len();
        if sample.is_empty() && !s.is_empty() {
            sample = if from_end {
                s.chars().rev().take(64).collect::<String>()
            } else {
                s.chars().take(64).collect::<String>()
            };
        }
    }
    (total, sample)
}

fn replay_tool_args_object(arguments: &Value) -> Value {
    match arguments {
        Value::Object(_) => arguments.clone(),
        Value::String(raw) => serde_json::from_str::<Value>(raw)
            .ok()
            .filter(|v| v.is_object())
            .unwrap_or_else(|| json!({})),
        _ => json!({}),
    }
}

fn anthropic_block_bytes(b: &ContentBlock) -> Option<usize> {
    let val = match b {
        ContentBlock::Text { text } => json!({ "type": "text", "text": text }),
        ContentBlock::Thinking { thinking, signature, redacted } => {
            if *redacted {
                let data = signature.as_deref().filter(|s| !s.is_empty())?;
                json!({ "type": "redacted_thinking", "data": data })
            } else {
                let sig = signature.as_deref().filter(|s| !s.is_empty())?;
                json!({ "type": "thinking", "thinking": thinking, "signature": sig })
            }
        }
        ContentBlock::ToolCall { id, name, arguments } => json!({
            "type": "tool_use",
            "id": id,
            "name": name,
            "input": replay_tool_args_object(arguments),
        }),
        ContentBlock::ToolResult { call_id, content, is_error } => json!({
            "type": "tool_result",
            "tool_use_id": call_id,
            "content": content,
            "is_error": is_error,
        }),
        _ => return None,
    };
    Some(json_len(&val))
}

impl SizeCache {
    fn append_message(&mut self, m: &Message) {
        if m.role == Role::System {
            for b in &m.content {
                if let ContentBlock::Text { text } = b {
                    let n = json_len(&json!({ "type": "text", "text": text }));
                    if self.sys_count > 0 {
                        self.sys_bytes += 1;
                    }
                    self.sys_bytes += n;
                    self.sys_count += 1;
                }
            }
            return;
        }
        let role = match m.role {
            Role::Assistant => "assistant",
            _ => "user",
        };
        let mut blocks_bytes = 0usize;
        let mut blocks_count = 0usize;
        for b in &m.content {
            if let Some(n) = anthropic_block_bytes(b) {
                if blocks_count > 0 {
                    blocks_bytes += 1;
                }
                blocks_bytes += n;
                blocks_count += 1;
            }
        }
        if blocks_count == 0 {
            return;
        }
        if self.last_wire_role == Some(role) {
            self.msg_bytes += 1 + blocks_bytes;
        } else {
            if self.msg_count > 0 {
                self.msg_bytes += 1;
            }
            self.msg_bytes += 24 + role.len() + blocks_bytes;
            self.msg_count += 1;
            self.last_wire_role = Some(role);
        }
    }

    fn request_bytes(&mut self, request: &CompletionRequest) -> usize {
        let mut cur_sys_sig = Vec::new();
        let mut cur_first_non_sys = None;
        for m in &request.messages {
            if m.role == Role::System {
                cur_sys_sig.push(text_sig(m, true));
            } else {
                cur_first_non_sys = Some(text_sig(m, false));
                break;
            }
        }
        let can_extend = self.prefix_len > 0
            && request.messages.len() >= self.prefix_len
            && self.sys_sig == cur_sys_sig
            && self.first_non_sys_sig == cur_first_non_sys;
        if can_extend {
            for m in &request.messages[self.prefix_len..] {
                self.append_message(m);
            }
        } else {
            self.sys_bytes = 0;
            self.sys_count = 0;
            self.msg_bytes = 0;
            self.msg_count = 0;
            self.last_wire_role = None;
            self.sys_sig = cur_sys_sig;
            self.first_non_sys_sig = cur_first_non_sys;
            for m in &request.messages {
                self.append_message(m);
            }
        }
        self.prefix_len = request.messages.len();

        if self.tools_len != request.tools.len() || (self.tools_bytes == 0 && !request.tools.is_empty()) {
            let mut tb = 0usize;
            for (i, t) in request.tools.iter().enumerate() {
                if i > 0 {
                    tb += 1;
                }
                tb += json_len(&json!({
                    "name": t.name,
                    "description": t.description,
                    "input_schema": t.parameters,
                }));
            }
            self.tools_len = request.tools.len();
            self.tools_bytes = tb;
        }

        let thinking_budget: Option<u32> = match request.thinking_level {
            ThinkingLevel::Off => None,
            ThinkingLevel::Minimal => Some(1_024),
            ThinkingLevel::Low => Some(2_048),
            ThinkingLevel::Medium => Some(8_192),
            ThinkingLevel::High => Some(16_384),
            ThinkingLevel::Xhigh => Some(32_768),
        };
        let mut max_tokens = request.max_output_tokens.map_or(4096, |n| n.get());
        if let Some(budget) = thinking_budget {
            max_tokens = max_tokens.max(budget.saturating_add(2_048));
        }
        let mut base = json!({
            "model": request.model_id,
            "max_tokens": max_tokens,
            "messages": [],
            "stream": true,
        });
        if let Some(budget) = thinking_budget {
            base["thinking"] = json!({ "type": "enabled", "budget_tokens": budget });
        }
        if self.sys_count > 0 {
            base["system"] = json!([]);
        }
        if !request.tools.is_empty() {
            base["tools"] = json!([]);
        }
        json_len(&base) + self.sys_bytes + self.msg_bytes + self.tools_bytes
    }
}

struct MockModel {
    seq: AtomicU64,
    requests: AtomicU64,
    compact_calls: AtomicU64,
    overflows: AtomicU64,
    size_cache: Mutex<SizeCache>,
    first_request: OnceLock<Instant>,
}

impl MockModel {
    fn new() -> Arc<Self> {
        Arc::new(Self {
            seq: AtomicU64::new(0),
            requests: AtomicU64::new(0),
            compact_calls: AtomicU64::new(0),
            overflows: AtomicU64::new(0),
            size_cache: Mutex::new(SizeCache::default()),
            first_request: OnceLock::new(),
        })
    }
}

impl ModelProvider for MockModel {
    fn stream(&self, request: CompletionRequest) -> BoxStream<'static, StreamEvent> {
        let _ = self.first_request.set(Instant::now());
        self.requests.fetch_add(1, Ordering::Relaxed);
        let req_bytes = self.size_cache.lock().unwrap_or_else(|e| e.into_inner()).request_bytes(&request);
        let input_tokens = (req_bytes as u64).div_ceil(4);
        if input_tokens > CONTEXT_WINDOW_TOKENS {
            self.overflows.fetch_add(1, Ordering::Relaxed);
            return Box::pin(stream::iter(vec![StreamEvent::Error(ProviderError {
                kind: ProviderErrorKind::ContextLengthExceeded,
                http_status: Some(400),
                retry_after: None,
                safe_message: format!("prompt is too long: {input_tokens} tokens > {CONTEXT_WINDOW_TOKENS} maximum"),
            })]));
        }
        let is_compaction = request.tools.is_empty();
        let after_tool = request.messages.last().is_some_and(|m| {
            matches!(m.role, Role::Tool) || matches!(m.content.last(), Some(ContentBlock::ToolResult { .. }))
        });
        drop(request);
        let usage = TokenUsage { input_tokens, output_tokens: 64, cache_read_tokens: 0, cache_write_tokens: 0 };
        let done = |content, stop_reason| {
            StreamEvent::Done(CompletionResponse {
                content,
                stop_reason,
                usage,
                reported_cost: Some(MicroUsd::from_micros_clamped(100)),
                answering_provider: Some("anthropic".to_owned()),
                model_id: MODEL.to_owned(),
            })
        };
        let events = if is_compaction {
            self.compact_calls.fetch_add(1, Ordering::Relaxed);
            vec![
                StreamEvent::Start,
                StreamEvent::TextDelta(compact_summary().to_owned()),
                done(vec![ContentBlock::text(compact_summary().to_owned())], StopReason::Stop),
            ]
        } else if after_tool {
            vec![
                StreamEvent::Start,
                StreamEvent::TextDelta(answer().to_owned()),
                done(vec![ContentBlock::text(answer().to_owned())], StopReason::Stop),
            ]
        } else {
            let n = self.seq.fetch_add(1, Ordering::Relaxed);
            let id = format!("toolu_{n:08}");
            let args = json!({"path": "docs/settlement-notes.txt"});
            vec![
                StreamEvent::Start,
                StreamEvent::ToolCallDelta {
                    index: 0,
                    id: Some(id.clone()),
                    name: Some("read".to_owned()),
                    arguments_delta: args.to_string(),
                },
                done(vec![ContentBlock::ToolCall { id, name: "read".to_owned(), arguments: args }], StopReason::ToolUse),
            ]
        };
        Box::pin(stream::iter(events))
    }
}

// ---------------------------------------------------------------- read tool (fixed 1,200 B output)

struct ReadTool {
    decl: ToolDeclaration,
    ident: ToolIdentity,
}

impl ReadTool {
    fn new() -> Self {
        let decl = ToolDeclaration {
            name: "read".to_owned(),
            description: "Read a text file from the workspace.".to_owned(),
            parameters: json!({"type":"object","properties":{"path":{"type":"string"}},"required":["path"]}),
            strict: None,
        };
        let ident = ToolIdentity {
            name: decl.name.clone(),
            implementation_id: "bench::read".to_owned(),
            schema_sha256: decl.schema_sha256(),
        };
        Self { decl, ident }
    }
}

impl Tool for ReadTool {
    fn declaration(&self) -> &ToolDeclaration {
        &self.decl
    }
    fn identity(&self) -> &ToolIdentity {
        &self.ident
    }
    fn effect_class(&self) -> EffectClass {
        EffectClass::ReadFs
    }
    fn mode(&self) -> ExecutionMode {
        ExecutionMode::Parallel
    }
    fn describe(&self, args: &Value) -> Result<ActionDescriptor, ToolDescribeError> {
        let path = args.get("path").and_then(|v| v.as_str()).ok_or(ToolDescribeError::MissingArgument("path"))?;
        Ok(ActionDescriptor::new(self.ident.clone(), EffectClass::ReadFs, vec![path.to_owned()], args))
    }
    fn execute(
        &self,
        args: Value,
        permit: Permit,
        gate: Arc<dyn PolicyGate>,
        _cancel: watch::Receiver<bool>,
    ) -> BoxFuture<'static, ToolOutput> {
        let desc = self.describe(&args);
        Box::pin(async move {
            let desc = match desc {
                Ok(d) => d,
                Err(e) => return ToolOutput::err(e.to_string()),
            };
            if let Err(e) = gate.verify_permit(&permit, &desc) {
                return ToolOutput::err(e.to_string());
            }
            ToolOutput::ok(tool_output().to_owned(), false)
        })
    }
}

// ---------------------------------------------------------------- events

enum Ev {
    Settled(String, CommandSettlement),
    RunDone(TurnStopReason, u32),
}

struct Sink {
    tx: mpsc::UnboundedSender<Ev>,
    tool_err: AtomicU64,
}

impl EventSink for Sink {
    fn emit(&self, event: RuntimeEvent) {
        match event {
            RuntimeEvent::CommandSettled { command_id, settlement, .. } => {
                let _ = self.tx.send(Ev::Settled(command_id.as_str().to_owned(), settlement));
            }
            RuntimeEvent::RunCompleted { stop_reason, turns, .. } => {
                let _ = self.tx.send(Ev::RunDone(stop_reason, turns));
            }
            RuntimeEvent::ToolFinished { is_error: true, .. } => {
                self.tool_err.fetch_add(1, Ordering::Relaxed);
            }
            _ => {}
        }
    }
}

// ---------------------------------------------------------------- process metrics

#[derive(Clone, Copy, Default)]
struct Io {
    rchar: u64,
    wchar: u64,
    read_bytes: u64,
    write_bytes: u64,
    cancelled_write_bytes: u64,
}

fn read_io() -> Io {
    let mut io = Io::default();
    if let Ok(s) = std::fs::read_to_string("/proc/self/io") {
        for line in s.lines() {
            let Some((k, v)) = line.split_once(':') else { continue };
            let v: u64 = v.trim().parse().unwrap_or(0);
            match k {
                "rchar" => io.rchar = v,
                "wchar" => io.wchar = v,
                "read_bytes" => io.read_bytes = v,
                "write_bytes" => io.write_bytes = v,
                "cancelled_write_bytes" => io.cancelled_write_bytes = v,
                _ => {}
            }
        }
    }
    io
}

fn status_kib(key: &str) -> u64 {
    std::fs::read_to_string("/proc/self/status")
        .ok()
        .and_then(|s| {
            s.lines().find(|l| l.starts_with(key)).and_then(|l| l.split_whitespace().nth(1)).and_then(|v| v.parse().ok())
        })
        .unwrap_or(0)
}

fn peak_rss_mb() -> f64 {
    status_kib("VmHWM:") as f64 / 1024.0
}

static FSYNCS: AtomicU64 = AtomicU64::new(0);

/// In-process fsync counter: these definitions in the executable take precedence over libc's, so SQLite's VFS and
/// std's sync_all land here, then make the real syscall (cross-checked against strace in fsync mode).
#[unsafe(no_mangle)]
pub extern "C" fn fsync(fd: libc::c_int) -> libc::c_int {
    FSYNCS.fetch_add(1, Ordering::Relaxed);
    unsafe { libc::syscall(libc::SYS_fsync, fd) as libc::c_int }
}

#[unsafe(no_mangle)]
pub extern "C" fn fdatasync(fd: libc::c_int) -> libc::c_int {
    FSYNCS.fetch_add(1, Ordering::Relaxed);
    unsafe { libc::syscall(libc::SYS_fdatasync, fd) as libc::c_int }
}

fn syncs() -> u64 {
    FSYNCS.load(Ordering::Relaxed)
}

/// Drops a file's clean pages from the page cache, so hashing it does not warm a cold read.
fn evict(path: &Path) {
    use std::os::fd::AsRawFd;
    if let Ok(file) = std::fs::File::open(path) {
        unsafe { libc::posix_fadvise(file.as_raw_fd(), 0, 0, libc::POSIX_FADV_DONTNEED) };
    }
}

/// sha256 and size of each store file that exists (db, -wal, -shm, -journal); evicts them after hashing.
fn files_sha256(db: &Path) -> Value {
    let mut out = serde_json::Map::new();
    for path in store_files(db).into_iter().filter(|p| p.exists()) {
        let digest = std::process::Command::new("sha256sum")
            .arg(&path)
            .output()
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).split_whitespace().next().unwrap_or("").to_owned())
            .unwrap_or_default();
        evict(&path);
        let size = std::fs::metadata(&path).map_or(0, |m| m.len());
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        out.insert(name, json!({"sha256": digest, "bytes": size}));
    }
    Value::Object(out)
}

/// ms since run.sh's exec (BENCH_T0_NS, CLOCK_REALTIME ns taken right before exec), if set.
fn ms_since_exec() -> Option<f64> {
    let t0: u128 = std::env::var("BENCH_T0_NS").ok()?.parse().ok()?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).ok()?.as_nanos();
    Some(now.checked_sub(t0)? as f64 / 1e6)
}

fn store_files(db: &Path) -> Vec<PathBuf> {
    let s = db.as_os_str().to_string_lossy().into_owned();
    ["", "-wal", "-shm", "-journal"].iter().map(|x| PathBuf::from(format!("{s}{x}"))).collect()
}

fn disk_bytes(db: &Path) -> u64 {
    store_files(db).iter().filter_map(|p| std::fs::metadata(p).ok()).map(|m| m.len()).sum()
}

fn r3(x: f64) -> f64 {
    (x * 1000.0).round() / 1000.0
}

fn ms(d: Duration) -> f64 {
    d.as_secs_f64() * 1000.0
}

// ---------------------------------------------------------------- runtime wiring

fn ids() -> Res<(TenantId, SessionId, OwnerId)> {
    Ok((TenantId::try_new(TENANT)?, SessionId::try_new(SESSION)?, OwnerId::try_new(OWNER)?))
}

fn gate_and_tools() -> Res<(Arc<StaticPolicyGate>, Arc<StaticToolRegistry>)> {
    let ceiling = PolicyCeiling::try_new(
        ExecutionRole::Auditor,
        vec![EffectClass::ReadFs],
        Allowlist::Only(vec!["read".to_owned()]),
        Allowlist::Any,
        Allowlist::deny_all(),
        None,
        0,
    )?;
    let gate = Arc::new(StaticPolicyGate::new(ceiling, 1));
    let tools = Arc::new(StaticToolRegistry::try_new(vec![Arc::new(ReadTool::new()) as Arc<dyn Tool>])?);
    Ok((gate, tools))
}

fn options() -> RuntimeOptions {
    RuntimeOptions::new(MODEL, WireProtocol::AnthropicMessages)
        .with_thinking(ThinkingLevel::Off)
        .with_compaction(CompactionConfig::new(NonZeroU64::new(CONTEXT_WINDOW_TOKENS).unwrap()))
}

fn prompt() -> PromptPrefix {
    PromptPrefix::stable_only("You are a careful assistant. Use the read tool, then answer.")
}

struct Session {
    cmd_tx: mpsc::Sender<SessionCommand>,
    ev_rx: mpsc::UnboundedReceiver<Ev>,
    sink: Arc<Sink>,
    model: Arc<MockModel>,
    handle: tokio::task::JoinHandle<Result<(), allen_store::StoreError>>,
    _cancel_tx: watch::Sender<bool>,
}

/// SessionRuntime on the store, session lease, and the interactive serve_session actor (production command loop).
async fn start_session<S: AgentStore + 'static>(store: Arc<S>, session: &SessionId, create: bool) -> Res<Session> {
    let (tenant, _, owner) = ids()?;
    if create {
        store.create_session(&tenant, session, None).await?;
    }
    let lease = store.acquire_session_lease(&tenant, session, &owner, LEASE_TTL).await?;
    let (gate, tools) = gate_and_tools()?;
    let (tx, ev_rx) = mpsc::unbounded_channel();
    let sink = Arc::new(Sink { tx, tool_err: AtomicU64::new(0) });
    let model = MockModel::new();
    let runtime = SessionRuntime::builder(store, model.clone(), gate, tools).with_events(sink.clone()).build();
    let (cmd_tx, cmd_rx) = mpsc::channel(16);
    let (cancel_tx, cancel_rx) = watch::channel(false);
    let handle =
        tokio::spawn(async move { runtime.serve_session(lease, prompt(), options(), cmd_rx, cancel_rx).await });
    Ok(Session { cmd_tx, ev_rx, sink, model, handle, _cancel_tx: cancel_tx })
}

fn command(id: &str, body: SessionCommandBody) -> Res<SessionCommand> {
    Ok(SessionCommand { command_id: CommandId::try_new(id)?, expected_revision: None, origin: None, body })
}

impl Session {
    async fn send(&self, cmd: SessionCommand) -> Res<()> {
        self.cmd_tx.send(cmd).await.map_err(|_| "session actor closed its command channel")?;
        Ok(())
    }

    async fn wait_settled(&mut self, id: &str) -> Res<CommandSettlement> {
        loop {
            match self.ev_rx.recv().await {
                Some(Ev::Settled(cid, s)) if cid == id => return Ok(s),
                Some(_) => {}
                None => return Err("event channel closed".into()),
            }
        }
    }

    async fn open(&mut self, id: &str) -> Res<()> {
        self.send(command(id, SessionCommandBody::OpenAndConfigure { controls: Vec::new() })?).await?;
        match self.wait_settled(id).await? {
            CommandSettlement::Completed => Ok(()),
            s => Err(format!("open settled as {s:?}").into()),
        }
    }

    /// One turn of W: Submit -> model call #1 (read tool call) -> read tool -> model call #2 (answer).
    async fn turn(&mut self, t: u64) -> Res<()> {
        let id = format!("turn-{t}");
        let blocks = vec![ContentBlock::text(prompt_text(t))];
        self.send(command(&id, SessionCommandBody::Submit { behavior: InputBehavior::Start, blocks })?).await?;
        let s = self.wait_settled(&id).await?;
        if s != CommandSettlement::Completed {
            return Err(format!("turn {t} settled as {s:?}").into());
        }
        loop {
            match self.ev_rx.recv().await {
                Some(Ev::RunDone(r, n)) => {
                    if r != TurnStopReason::Completed || n != 2 {
                        return Err(format!("turn {t}: stop={r:?} model_turns={n}").into());
                    }
                    return Ok(());
                }
                Some(_) => {}
                None => return Err("event channel closed".into()),
            }
        }
    }

    async fn close(mut self) -> Res<()> {
        self.send(command("close", SessionCommandBody::Close)?).await?;
        self.wait_settled("close").await?;
        drop(self.cmd_tx);
        self.handle.await??;
        Ok(())
    }
}

#[derive(Clone)]
enum AnyStore {
    Mem(Arc<InMemoryStore>),
    Sqlite(Arc<SqliteAgentStore>),
}

impl AnyStore {
    async fn open(kind: &str, work: &Path) -> Res<Self> {
        Ok(match kind {
            "memory" => AnyStore::Mem(Arc::new(InMemoryStore::new())),
            "sqlite" => {
                // Production defaults: SqliteStoreConfig::try_new = WAL; the store always applies synchronous=FULL,
                // foreign_keys=ON, busy_timeout=5s (allen-store-sqlite connect_and_migrate).
                let cfg = SqliteStoreConfig::try_new(work.join(DB_FILE))?;
                AnyStore::Sqlite(Arc::new(SqliteAgentStore::connect_and_migrate(cfg).await?))
            }
            other => return Err(format!("unknown backend {other}").into()),
        })
    }

    async fn session(&self, id: &SessionId, create: bool) -> Res<Session> {
        match self {
            AnyStore::Mem(s) => start_session(s.clone(), id, create).await,
            AnyStore::Sqlite(s) => start_session(s.clone(), id, create).await,
        }
    }

    async fn compactions(&self, tenant: &TenantId, id: &SessionId) -> Res<u64> {
        let branch = match self {
            AnyStore::Mem(s) => s.load_branch(tenant, id, None).await?,
            AnyStore::Sqlite(s) => s.load_branch(tenant, id, None).await?,
        };
        Ok(branch
            .entries
            .iter()
            .filter(|e| matches!(e.payload, SessionEntryPayload::CompactionSummary { .. }))
            .count() as u64)
    }
}

// ---------------------------------------------------------------- arms

struct Arm {
    name: String,
    store: &'static str,
    backend: &'static str,
    layout: &'static str,
    guarantee: &'static str,
}

fn arm(name: &str) -> Res<Arm> {
    let (store, backend, layout, guarantee) = match name {
        "allen-mem" => ("memory", "memory", "memory", "none"),
        "allen-sqlite-tmpfs" => ("sqlite", "memory", "allen_store-tmpfs", "none"),
        "allen-sqlite-strict" => ("sqlite", "sqlite", "allen_store", "strict"),
        other => return Err(format!("unknown arm {other}").into()),
    };
    Ok(Arm { name: name.to_owned(), store, backend, layout, guarantee })
}

fn identity(a: &Arm, mode: &str, turns: u64) -> serde_json::Map<String, Value> {
    let v = json!({
        "harness": HARNESS, "version": COMMIT, "arm": a.name, "backend": a.backend, "layout": a.layout,
        "guarantee": a.guarantee, "mode": mode, "turns": turns,
    });
    v.as_object().cloned().unwrap_or_default()
}

// ---------------------------------------------------------------- modes

async fn mode_run(a: &Arm, turns: u64, work: &Path) -> Res<Value> {
    let db = work.join(DB_FILE);
    let io0 = read_io();
    let (st0, rw0) = (sqlstats::STATEMENTS.load(Ordering::Relaxed), sqlstats::rows_written());
    let fs0 = syncs();
    let t_start = Instant::now();
    let store = AnyStore::open(a.store, work).await?;
    let sid = ids()?.1;
    let mut sess = store.session(&sid, true).await?;
    sess.open("open-0").await?;
    let setup_ms = ms(t_start.elapsed());

    let mut turn_ms = Vec::with_capacity(turns as usize);
    let t_loop = Instant::now();
    for t in 0..turns {
        let t0 = Instant::now();
        sess.turn(t).await?;
        turn_ms.push(ms(t0.elapsed()));
    }
    let loop_s = t_loop.elapsed().as_secs_f64();
    let tool_err = sess.sink.tool_err.load(Ordering::Relaxed);
    let requests = sess.model.requests.load(Ordering::Relaxed);
    let compact_calls = sess.model.compact_calls.load(Ordering::Relaxed);
    let overflows = sess.model.overflows.load(Ordering::Relaxed);
    sess.close().await?;
    let (st1, rw1) = (sqlstats::STATEMENTS.load(Ordering::Relaxed), sqlstats::rows_written());
    let compactions = store.compactions(&ids()?.0, &sid).await?;
    // Close the store: drop the last handle so the connection closes (checkpoint, -wal removed), wait <= 3 s.
    drop(store);
    if a.backend == "sqlite" {
        let wal = PathBuf::from(format!("{}-wal", db.display()));
        let deadline = Instant::now() + Duration::from_secs(3);
        while wal.exists() && Instant::now() < deadline {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    }
    let io1 = read_io();
    if tool_err != 0 || requests != 2 * turns + compact_calls + overflows {
        return Err(format!("tool errors {tool_err}, model requests {requests} for {turns} turns").into());
    }

    let mut sorted = turn_ms.clone();
    sorted.sort_by(f64::total_cmp);
    let pct = |p: f64| {
        if sorted.is_empty() {
            0.0
        } else {
            sorted[((p / 100.0 * (sorted.len() as f64 - 1.0)).round() as usize).min(sorted.len() - 1)]
        }
    };
    let mean = if turn_ms.is_empty() { 0.0 } else { turn_ms.iter().sum::<f64>() / turn_ms.len() as f64 };
    let mut o = identity(a, "run", turns);
    let ins = |o: &mut serde_json::Map<String, Value>, k: &str, v: Value| {
        o.insert(k.to_owned(), v);
    };
    ins(&mut o, "turn_ms_mean", json!(r3(mean)));
    ins(&mut o, "turn_ms_p50", json!(r3(pct(50.0))));
    ins(&mut o, "turn_ms_p99", json!(r3(pct(99.0))));
    ins(&mut o, "loop_s", json!(r3(loop_s)));
    ins(&mut o, "setup_ms", json!(r3(setup_ms)));
    ins(&mut o, "peak_rss_mb", json!(r3(peak_rss_mb())));
    if compactions > 0 {
        ins(&mut o, "compactions", json!(compactions));
    }
    if a.backend == "sqlite" {
        ins(&mut o, "write_bytes", json!(io1.write_bytes - io0.write_bytes));
        ins(&mut o, "cancelled_write_bytes", json!(io1.cancelled_write_bytes - io0.cancelled_write_bytes));
        ins(&mut o, "wchar", json!(io1.wchar - io0.wchar));
        ins(&mut o, "rows_written", json!(rw1 - rw0));
        ins(&mut o, "statements", json!(st1 - st0));
        ins(&mut o, "disk_bytes_after_close", json!(disk_bytes(&db)));
        ins(&mut o, "fsyncs_inproc", json!(syncs() - fs0));
    }
    Ok(Value::Object(o))
}

/// One resume: open the store, lease the session (new run), start serve_session, submit turn t and time to its
/// first model request. Returns (ms to first request, io delta over open + whole turn, rows read, session).
async fn resume_once(a: &Arm, work: &Path, t: u64) -> Res<(f64, Io, u64, Instant)> {
    let io0 = read_io();
    let rr0 = sqlstats::ROWS_READ.load(Ordering::Relaxed);
    let t0 = Instant::now();
    let store = AnyStore::open(a.store, work).await?;
    let sid = ids()?.1;
    let mut sess = store.session(&sid, false).await?;
    sess.turn(t).await?;
    let first = *sess.model.first_request.get().ok_or("no model request")?;
    let io1 = read_io();
    let rows = sqlstats::ROWS_READ.load(Ordering::Relaxed) - rr0;
    sess.close().await?;
    drop(store);
    let d = Io {
        rchar: io1.rchar - io0.rchar,
        wchar: io1.wchar - io0.wchar,
        read_bytes: io1.read_bytes - io0.read_bytes,
        write_bytes: io1.write_bytes - io0.write_bytes,
        cancelled_write_bytes: io1.cancelled_write_bytes - io0.cancelled_write_bytes,
    };
    Ok((ms(first.duration_since(t0)), d, rows, first))
}

async fn mode_resume(a: &Arm, turns: u64, work: &Path, t_main: Instant) -> Res<Value> {
    if a.backend != "sqlite" {
        return Err("resume needs a durable arm".into());
    }
    if !work.join(DB_FILE).exists() {
        return Err(format!("no store at {}", work.join(DB_FILE).display()).into());
    }
    let (cold_ms, cold_io, cold_rows, first) = resume_once(a, work, turns).await?;
    let main_to_ready = ms(first.duration_since(t_main));
    let (warm_ms, warm_io, warm_rows, _) = resume_once(a, work, turns + 1).await?;
    let mut o = identity(a, "resume", turns);
    for (k, v) in [
        ("resume_ms", json!(r3(cold_ms))),
        ("main_to_ready_ms", json!(r3(main_to_ready))),
        ("resume_read_bytes", json!(cold_io.read_bytes)),
        ("resume_rchar", json!(cold_io.rchar)),
        ("resume_rows_read", json!(cold_rows)),
        ("resume_warm_ms", json!(r3(warm_ms))),
        ("resume_warm_read_bytes", json!(warm_io.read_bytes)),
        ("resume_warm_rchar", json!(warm_io.rchar)),
        ("resume_warm_rows_read", json!(warm_rows)),
        ("peak_rss_mb", json!(r3(peak_rss_mb()))),
    ] {
        o.insert(k.to_owned(), v);
    }
    Ok(Value::Object(o))
}

/// Read-only open as a viewer would through Allen's public API (not a SPEC mode; run by hand): connect_and_migrate,
/// acquire_session_lease (Allen's SessionRuntime needs one; BENCH_NO_LEASE=1 skips it) and load_branch, no turn.
/// Reports what the open read and wrote, and whether the store files stayed byte-identical.
async fn mode_read_only(a: &Arm, turns: u64, work: &Path, t_main: Instant) -> Res<Value> {
    let db = work.join(DB_FILE);
    if a.backend != "sqlite" || !db.exists() {
        return Err(format!("read_only needs a durable store at {}", db.display()).into());
    }
    let no_lease = std::env::var("BENCH_NO_LEASE").is_ok_and(|v| v == "1");
    let before = files_sha256(&db);
    let (io0, fs0, rr0) = (read_io(), syncs(), sqlstats::ROWS_READ.load(Ordering::Relaxed));
    let t0 = Instant::now();
    let store = SqliteAgentStore::connect_and_migrate(SqliteStoreConfig::try_new(&db)?).await?;
    let (tenant, session, owner) = ids()?;
    let lease =
        if no_lease { None } else { Some(store.acquire_session_lease(&tenant, &session, &owner, LEASE_TTL).await?) };
    let branch = store.load_branch(&tenant, &session, None).await?;
    let ready_ms = ms(t0.elapsed());
    let main_to_ready = ms(t_main.elapsed());
    let io1 = read_io();
    let rows = sqlstats::ROWS_READ.load(Ordering::Relaxed) - rr0;
    let entries = branch.entries.len();
    drop((branch, lease, store));
    let wal = PathBuf::from(format!("{}-wal", db.display()));
    let deadline = Instant::now() + Duration::from_secs(3);
    while wal.exists() && Instant::now() < deadline {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    let io2 = read_io();
    let after = files_sha256(&db);
    let mut o = identity(a, "read_only", turns);
    for (k, v) in [
        ("lease", json!(!no_lease)),
        ("branch_entries", json!(entries)),
        ("resume_ms", json!(r3(ready_ms))),
        ("main_to_ready_ms", json!(r3(main_to_ready))),
        ("resume_read_bytes", json!(io1.read_bytes - io0.read_bytes)),
        ("resume_rchar", json!(io1.rchar - io0.rchar)),
        ("resume_rows_read", json!(rows)),
        ("write_bytes", json!(io2.write_bytes - io0.write_bytes)),
        ("wchar", json!(io2.wchar - io0.wchar)),
        ("fsyncs", json!(syncs() - fs0)),
        ("files_identical", json!(before == after)),
        ("peak_rss_mb", json!(r3(peak_rss_mb()))),
    ] {
        o.insert(k.to_owned(), v);
    }
    Ok(Value::Object(o))
}

/// K idle sessions held open (opened, no turn) on the arm's store in one process.
async fn mode_idle(a: &Arm, turns: u64, work: &Path) -> Res<Value> {
    let k: usize = std::env::var("BENCH_IDLE_K").ok().and_then(|v| v.parse().ok()).unwrap_or(1000);
    let store = AnyStore::open(a.store, work).await?;
    let (rss0, rss1, setup_ms) = match &store {
        AnyStore::Mem(s) => idle_sessions(s.clone(), k).await?,
        AnyStore::Sqlite(s) => idle_sessions(s.clone(), k).await?,
    };
    let mut o = identity(a, "idle", turns);
    for (key, v) in [
        ("idle_sessions", json!(k)),
        ("rss_before_kib", json!(rss0)),
        ("rss_after_kib", json!(rss1)),
        ("idle_kib_per_session", json!(r3((rss1 as f64 - rss0 as f64) / k.max(1) as f64))),
        ("idle_setup_ms", json!(r3(setup_ms))),
        ("peak_rss_mb", json!(r3(peak_rss_mb()))),
    ] {
        o.insert(key.to_owned(), v);
    }
    Ok(Value::Object(o))
}

/// K open, idle sessions on ONE shared SessionRuntime (gate, tools, model and event sink built once), each with its
/// own lease and serve_session actor, as a server hosting many sessions runs them. A throwaway session warms the
/// shared runtime first so its lazily initialised state is not charged to the K sessions.
/// Returns (VmRSS KiB before, VmRSS KiB after, setup ms).
async fn idle_sessions<S: AgentStore + 'static>(store: Arc<S>, k: usize) -> Res<(u64, u64, f64)> {
    let (tenant, _, owner) = ids()?;
    let (gate, tools) = gate_and_tools()?;
    let (tx, mut ev_rx) = mpsc::unbounded_channel();
    let sink = Arc::new(Sink { tx, tool_err: AtomicU64::new(0) });
    let runtime = Arc::new(SessionRuntime::builder(store.clone(), MockModel::new(), gate, tools).with_events(sink).build());
    let mut actors = Vec::with_capacity(k + 1);
    let mut rss0 = 0;
    let mut t0 = Instant::now();
    for i in 0..=k {
        let name = if i == 0 { "warm-0".to_owned() } else { format!("idle-{}", i - 1) };
        let id = SessionId::try_new(name.clone())?;
        store.create_session(&tenant, &id, None).await?;
        let lease = store.acquire_session_lease(&tenant, &id, &owner, LEASE_TTL).await?;
        let (cmd_tx, cmd_rx) = mpsc::channel(16);
        let (cancel_tx, cancel_rx) = watch::channel(false);
        let rt = runtime.clone();
        let handle = tokio::spawn(async move { rt.serve_session(lease, prompt(), options(), cmd_rx, cancel_rx).await });
        let cid = format!("open-{name}");
        cmd_tx
            .send(command(&cid, SessionCommandBody::OpenAndConfigure { controls: Vec::new() })?)
            .await
            .map_err(|_| "session actor closed its command channel")?;
        loop {
            match ev_rx.recv().await {
                Some(Ev::Settled(c, st)) if c == cid => {
                    if st != CommandSettlement::Completed {
                        return Err(format!("open {name} settled as {st:?}").into());
                    }
                    break;
                }
                Some(_) => {}
                None => return Err("event channel closed".into()),
            }
        }
        actors.push((cmd_tx, cancel_tx, handle));
        if i == 0 {
            tokio::time::sleep(Duration::from_millis(50)).await;
            rss0 = status_kib("VmRSS:");
            t0 = Instant::now();
        }
    }
    let setup_ms = ms(t0.elapsed());
    tokio::time::sleep(Duration::from_millis(100)).await;
    let rss1 = status_kib("VmRSS:");
    drop(actors);
    Ok((rss0, rss1, setup_ms))
}

/// Cold start: process exec -> first session (new store) ready to accept a prompt (OpenAndConfigure settled).
async fn mode_start(a: &Arm, turns: u64, work: &Path, t_main: Instant) -> Res<Value> {
    let store = AnyStore::open(a.store, work).await?;
    let mut sess = store.session(&ids()?.1, true).await?;
    sess.open("open-0").await?;
    let main_to_ready = ms(t_main.elapsed());
    let exec_to_ready = ms_since_exec();
    let mut o = identity(a, "start", turns);
    o.insert("main_to_ready_ms".into(), json!(r3(main_to_ready)));
    if let Some(e) = exec_to_ready {
        o.insert("exec_to_ready_ms".into(), json!(r3(e)));
    }
    o.insert("peak_rss_mb".into(), json!(r3(peak_rss_mb())));
    sess.close().await?;
    Ok(Value::Object(o))
}

// ---------------------------------------------------------------- main

fn main() {
    let t_main = Instant::now();
    sqlstats::install();
    let (mut arm_name, mut mode, mut turns, mut work) = (String::new(), "run".to_owned(), 1u64, PathBuf::new());
    let mut it = std::env::args().skip(1);
    while let Some(k) = it.next() {
        let v = it.next().unwrap_or_default();
        match k.as_str() {
            "--arm" => arm_name = v,
            "--mode" => mode = v,
            "--turns" => turns = v.parse().unwrap_or_else(|_| fail(&format!("bad --turns {v}"))),
            "--work" => work = PathBuf::from(v),
            other => fail(&format!("unknown argument {other}")),
        }
    }
    let a = arm(&arm_name).unwrap_or_else(|e| fail(&e.to_string()));
    if work.as_os_str().is_empty() {
        fail("--work DIR is required");
    }
    let tmpfs = a.layout.ends_with("-tmpfs");
    if tmpfs {
        work = PathBuf::from(format!("/dev/shm/allen-driver-{}", std::process::id()));
    }
    std::fs::create_dir_all(&work).unwrap_or_else(|e| fail(&format!("{}: {e}", work.display())));
    let rt = tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap_or_else(|e| fail(&e.to_string()));
    let res = rt.block_on(async {
        match mode.as_str() {
            "run" => mode_run(&a, turns, &work).await,
            "resume" => mode_resume(&a, turns, &work, t_main).await,
            "idle" => mode_idle(&a, turns, &work).await,
            "start" => mode_start(&a, turns, &work, t_main).await,
            "read_only" => mode_read_only(&a, turns, &work, t_main).await,
            m => Err(format!("unknown mode {m}").into()),
        }
    });
    if tmpfs {
        let _ = std::fs::remove_dir_all(&work);
    }
    match res {
        Ok(v) => println!("{v}"),
        Err(e) => fail(&e.to_string()),
    }
}

fn fail(msg: &str) -> ! {
    eprintln!("allen-driver: error: {msg}");
    std::process::exit(1);
}
