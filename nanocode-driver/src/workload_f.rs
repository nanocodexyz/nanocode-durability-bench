//! Workload F (Failure, Crash-Recovery & Parallel Tool-Call Tradeoffs) for nanocode.
//! Exercises real AtRisk::STANDARD checkpointing (4-round / 25k-token), TurnGate FSM
//! (Gated -> Executing -> Reconciling) with deterministic blake3 EffectKey + Tools::recover,
//! real streaming SSE chunks, and matched cost-of-durability baselines.

use std::{
    collections::{BTreeMap, BTreeSet},
    fs::OpenOptions,
    io::Write as _,
    path::{Path, PathBuf},
    pin::Pin,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    task::{Context, Poll},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use nanocode::{
    Agent, Claude, ClaudeClient, DurableAgentExt, PromptRequest,
    claude::{
        ClaudeToolReply, ClaudeTools, ToolDefinition, ToolResultContent,
        durability::ClaudeExtract,
        transport::{HttpError, HttpFuture, HttpRequest, HttpResponse, HttpTransport},
    },
    durability::DurableSession,
    session_host::{Submission, Submitted, TurnLog, TurnState},
};
use nanocode_gatelog::{AtRisk, Key, SqlGates};
use nanocode_gates::{GateConfig, GateEffects, GateFacts, GateStateStore, SharedGates, Tools};
use nanocode_sync::Stream;
use nanocode_tool_host::{
    effects::{EffectClass, EffectGate, Recovered},
    embedded::HostFuture,
};
use serde_json::{Value, json};

use crate::{
    Args, CONTEXT_WINDOW_TOKENS, Counts, Host, Kind, MODEL, Res, SESSION, close_host,
    compact_summary, connect, identity, io, policy, r3, status_kib, store_disk, too_long, total_changes,
};

const F1_PARALLEL_CALLS: u64 = 8;
const F2_TOTAL_ROUNDS: u64 = 6;
const F2_CALLS_PER_ROUND: u64 = 2;
const F2_KILL_AFTER_ROUNDS: u64 = 5;
const F4_STREAM_CHUNKS: usize = 40;
const F4_CHUNK_INTERVAL_MS: u64 = 50;
const F4_KILL_AFTER_CHUNKS: usize = 26;
const F_TOOL_BYTES: usize = 4096;
const F_COST_READ_ROUNDS: u64 = 6;
const F_COST_TOTAL_ROUNDS: u64 = 7;
const F_COST_STREAM_CHUNKS: usize = 25;
const F_COST_STREAM_INTERVAL_MS: u64 = 50;

fn now_ns() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0)
}

fn mix64(mut x: u64) -> u64 {
    x = x.wrapping_add(0x9e37_79b9_7f4a_7c15);
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    x ^ (x >> 31)
}

fn hex_key(key: &Key) -> String {
    let mut s = String::with_capacity(key.len() * 2);
    for b in key.iter() {
        use std::fmt::Write as _;
        let _ = write!(&mut s, "{b:02x}");
    }
    s
}

fn append_line_fsync(path: &Path, line: &str) {
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "{line}");
        let _ = f.sync_all();
    }
}

fn prompt_f(scenario: &str, turn: u64) -> String {
    format!("Turn {turn} [wf:{scenario}]: execute failure-recovery scenario {scenario} step {turn} and report exact verified status.")
}

fn answer_f(scenario: &str, turn: u64) -> String {
    format!("Answer turn {turn} [wf:{scenario}]: scenario {scenario} step {turn} completed and reconciled.")
}

fn stream_chunks_f(turn: u64, total: usize) -> Vec<String> {
    (0..total)
        .map(|i| format!("[tok:{i:02}] turn={turn} segment={i:02} settlement_verified. "))
        .collect()
}

fn tool_output_f(scenario: &str, turn: u64, round: u64, call: u64) -> String {
    use std::fmt::Write as _;
    let seed = mix64(0x5746_5f50_4159_4c4f ^ (turn << 32) ^ (round << 16) ^ call);
    let tag = mix64(seed ^ 0xdead_beef_1234_5678);
    let header = format!("[wf:s={scenario}:t={turn}:r={round}:c={call}:bytes={F_TOOL_BYTES}]\n");
    let footer = format!("\n[wf:end:{scenario}:{turn}:{round}:{call}:{tag:016x}]");
    let body_len = F_TOOL_BYTES.saturating_sub(header.len() + footer.len());
    let mut body = String::with_capacity(body_len + 96);
    let mut s = seed;
    let mut seq = 0u64;
    while body.len() < body_len {
        let v = mix64(s);
        s = s.wrapping_add(1);
        seq += 1;
        let _ = writeln!(&mut body, "ledger_row seq={seq:08} digest={v:016x} status=ok");
    }
    body.truncate(body_len);
    format!("{header}{body}{footer}")
}

fn cost_round_calls(round: u64) -> u64 {
    if round == 0 {
        8
    } else if round < F_COST_READ_ROUNDS {
        2
    } else {
        1
    }
}

fn sse_event(ev: &str, data: &Value) -> String {
    format!("event: {ev}\ndata: {data}\n\n")
}

fn build_tool_calls_sse(msg_id: &str, calls: &[(String, String, Value)], input_tokens: u64) -> Vec<u8> {
    let mut s = String::new();
    s.push_str(&sse_event(
        "message_start",
        &json!({"type":"message_start","message":{"id":msg_id,"type":"message","role":"assistant","model":MODEL,"content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":input_tokens,"output_tokens":1}}}),
    ));
    for (i, (id, name, input)) in calls.iter().enumerate() {
        s.push_str(&sse_event(
            "content_block_start",
            &json!({"type":"content_block_start","index":i,"content_block":{"type":"tool_use","id":id,"name":name,"input":{}}}),
        ));
        s.push_str(&sse_event(
            "content_block_delta",
            &json!({"type":"content_block_delta","index":i,"delta":{"type":"input_json_delta","partial_json":input.to_string()}}),
        ));
        s.push_str(&sse_event(
            "content_block_stop",
            &json!({"type":"content_block_stop","index":i}),
        ));
    }
    s.push_str(&sse_event(
        "message_delta",
        &json!({"type":"message_delta","delta":{"stop_reason":"tool_use","stop_sequence":null},"usage":{"output_tokens":64}}),
    ));
    s.push_str(&sse_event("message_stop", &json!({"type":"message_stop"})));
    s.into_bytes()
}

fn build_text_sse(msg_id: &str, text: &str, input_tokens: u64) -> Vec<u8> {
    let mut s = String::new();
    s.push_str(&sse_event(
        "message_start",
        &json!({"type":"message_start","message":{"id":msg_id,"type":"message","role":"assistant","model":MODEL,"content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":input_tokens,"output_tokens":1}}}),
    ));
    s.push_str(&sse_event(
        "content_block_start",
        &json!({"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}),
    ));
    s.push_str(&sse_event(
        "content_block_delta",
        &json!({"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":text}}),
    ));
    s.push_str(&sse_event(
        "content_block_stop",
        &json!({"type":"content_block_stop","index":0}),
    ));
    s.push_str(&sse_event(
        "message_delta",
        &json!({"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":64}}),
    ));
    s.push_str(&sse_event("message_stop", &json!({"type":"message_stop"})));
    s.into_bytes()
}

fn build_compact_server_sse(msg_id: &str, input_tokens: u64) -> Vec<u8> {
    let mut s = String::new();
    s.push_str(&sse_event(
        "message_start",
        &json!({"type":"message_start","message":{"id":msg_id,"type":"message","role":"assistant","model":MODEL,"content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":input_tokens,"output_tokens":1}}}),
    ));
    s.push_str(&sse_event(
        "content_block_start",
        &json!({"type":"content_block_start","index":0,"content_block":{"type":"compaction","content":compact_summary(),"signature":"sig_compact"}}),
    ));
    s.push_str(&sse_event(
        "content_block_stop",
        &json!({"type":"content_block_stop","index":0}),
    ));
    s.push_str(&sse_event(
        "message_delta",
        &json!({"type":"message_delta","delta":{"stop_reason":"compaction","stop_sequence":null},"usage":{"output_tokens":64}}),
    ));
    s.push_str(&sse_event("message_stop", &json!({"type":"message_stop"})));
    s.into_bytes()
}

struct SlowSseStream {
    frames: Vec<(Vec<u8>, u64, bool)>,
    idx: usize,
    sleep: Option<Pin<Box<nanocode_executor::Sleep>>>,
    kill_ready_path: Option<PathBuf>,
    sleep_ms_acc: Arc<AtomicU64>,
    hold_forever: bool,
}

impl SlowSseStream {
    fn new(
        msg_id: &str,
        turn: u64,
        total_chunks: usize,
        interval_ms: u64,
        kill_after_chunk: Option<usize>,
        kill_ready_path: Option<PathBuf>,
        sleep_ms_acc: Arc<AtomicU64>,
        input_tokens: u64,
    ) -> Self {
        let mut frames = Vec::with_capacity(total_chunks + 2);
        let head = format!(
            "{}{}",
            sse_event(
                "message_start",
                &json!({"type":"message_start","message":{"id":msg_id,"type":"message","role":"assistant","model":MODEL,"content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":input_tokens,"output_tokens":1}}}),
            ),
            sse_event(
                "content_block_start",
                &json!({"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}),
            ),
        );
        frames.push((head.into_bytes(), 0, false));
        let chunks = stream_chunks_f(turn, total_chunks);
        for (i, ch) in chunks.into_iter().enumerate() {
            let ev = sse_event(
                "content_block_delta",
                &json!({"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":ch}}),
            );
            let trig = kill_after_chunk == Some(i + 1);
            frames.push((ev.into_bytes(), interval_ms, trig));
        }
        let tail = format!(
            "{}{}{}",
            sse_event("content_block_stop", &json!({"type":"content_block_stop","index":0})),
            sse_event(
                "message_delta",
                &json!({"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":128}}),
            ),
            sse_event("message_stop", &json!({"type":"message_stop"})),
        );
        frames.push((tail.into_bytes(), 0, false));
        Self {
            frames,
            idx: 0,
            sleep: None,
            kill_ready_path,
            sleep_ms_acc,
            hold_forever: false,
        }
    }
}

impl Stream for SlowSseStream {
    type Item = Result<Vec<u8>, HttpError>;

    fn poll_next(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        if self.hold_forever {
            return Poll::Pending;
        }
        if self.idx >= self.frames.len() {
            return Poll::Ready(None);
        }
        let delay = self.frames[self.idx].1;
        if delay > 0 {
            if self.sleep.is_none() {
                self.sleep = Some(Box::pin(nanocode_executor::sleep(Duration::from_millis(delay))));
            }
            if let Some(sl) = self.sleep.as_mut() {
                match sl.as_mut().poll(cx) {
                    Poll::Pending => return Poll::Pending,
                    Poll::Ready(()) => {
                        self.sleep = None;
                        self.sleep_ms_acc.fetch_add(delay, Ordering::Relaxed);
                    }
                }
            }
        }
        let idx = self.idx;
        let (bytes, _, trig) = std::mem::take(&mut self.frames[idx]);
        self.idx += 1;
        if trig {
            if let Some(ref p) = self.kill_ready_path {
                append_line_fsync(p, "STREAM_CHUNK_20");
            }
            self.hold_forever = true;
        }
        Poll::Ready(Some(Ok(bytes)))
    }
}

struct WfState {
    scenario: String,
    phase: String,
    is_cost: bool,
    exec_log: PathBuf,
    ledger_path: PathBuf,
    kill_ready_path: PathBuf,
    requests: AtomicU64,
    sleep_ms_total: Arc<AtomicU64>,
    recovered_receipts: AtomicU64,
    last_body: Mutex<Option<String>>,
    all_bodies: Mutex<Vec<String>>,
    turn_override: AtomicU64,
    use_turn_override: AtomicBool,
}

struct WfEffects {
    state: Arc<WfState>,
}

impl Tools for WfEffects {
    fn effect(&self, tool: &str) -> EffectClass {
        if tool == "ledger_transfer" {
            EffectClass::External
        } else {
            EffectClass::None
        }
    }

    fn recover<'a>(
        &'a self,
        tool: &'a str,
        key: &'a Key,
    ) -> HostFuture<'a, Result<Recovered, String>> {
        let key_hex = hex_key(key);
        let ledger = self.state.ledger_path.clone();
        let state = Arc::clone(&self.state);
        let is_ledger = tool == "ledger_transfer";
        Box::pin(async move {
            if !is_ledger {
                return Ok(Recovered::Unknown);
            }
            if let Ok(text) = std::fs::read_to_string(&ledger) {
                for line in text.lines() {
                    if let Ok(v) = serde_json::from_str::<Value>(line) {
                        if v.get("key").and_then(Value::as_str) == Some(key_hex.as_str()) {
                            state.recovered_receipts.fetch_add(1, Ordering::AcqRel);
                            let receipt = format!("SETTLED:{key_hex} amount=1000");
                            return Ok(Recovered::Output(nanocode::tools::ToolOutput::text(receipt)));
                        }
                    }
                }
            }
            Ok(Recovered::NotDispatched)
        })
    }
}

fn infer_turn_round(body: &Value) -> (u64, u64) {
    let msgs = body.get("messages").and_then(Value::as_array);
    let Some(msgs) = msgs else {
        return (0, 0);
    };
    let mut last_user_idx: Option<usize> = None;
    let mut turn: u64 = 0;
    for (i, m) in msgs.iter().enumerate().rev() {
        if m.get("role").and_then(Value::as_str) != Some("user") {
            continue;
        }
        let mut txt = String::new();
        if let Some(s) = m.get("content").and_then(Value::as_str) {
            txt.push_str(s);
        } else if let Some(arr) = m.get("content").and_then(Value::as_array) {
            for b in arr {
                if b.get("type").and_then(Value::as_str) == Some("text") {
                    if let Some(t) = b.get("text").and_then(Value::as_str) {
                        txt.push_str(t);
                    }
                }
            }
        }
        if let Some(rest) = txt.strip_prefix("Turn ") {
            if let Some(sp) = rest.find(' ') {
                if let Ok(t) = rest[..sp].parse::<u64>() {
                    turn = t;
                    last_user_idx = Some(i);
                    break;
                }
            }
        }
    }
    let Some(u_idx) = last_user_idx else {
        for m in msgs.iter().rev() {
            if let Some(arr) = m.get("content").and_then(Value::as_array) {
                for b in arr.iter().rev() {
                    if let Some(id) = b.get("tool_use_id").and_then(Value::as_str) {
                        if let Some(rest) = id.strip_prefix("toolu_wf_") {
                            let mut parts = rest.rsplitn(4, '_');
                            let _call = parts.next();
                            if let (Some(r), Some(t)) = (
                                parts.next().and_then(|s| s.parse::<u64>().ok()),
                                parts.next().and_then(|s| s.parse::<u64>().ok()),
                            ) {
                                return (t, r + 1);
                            }
                        }
                    }
                }
            }
        }
        return (0, 0);
    };
    let mut round = 0u64;
    for m in &msgs[u_idx + 1..] {
        if m.get("role").and_then(Value::as_str) == Some("assistant") {
            round += 1;
        }
    }
    (turn, round)
}

struct WfTransport(Arc<WfState>);

impl HttpTransport for WfTransport {
    fn post(&self, req: HttpRequest) -> HttpFuture<'_, Result<HttpResponse, HttpError>> {
        let state = Arc::clone(&self.0);
        Box::pin(async move {
            let raw_bytes = req.body.as_bytes();
            let input_tokens = (raw_bytes.len() as u64).div_ceil(4);
            if input_tokens > CONTEXT_WINDOW_TOKENS {
                return Ok(too_long(input_tokens));
            }
            let text = String::from_utf8_lossy(raw_bytes).into_owned();
            let body: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
            let n = state.requests.fetch_add(1, Ordering::AcqRel) + 1;
            let msg_id = format!("msg_wf_{n}");
            *state.last_body.lock().unwrap() = Some(text.clone());
            state.all_bodies.lock().unwrap().push(text);
            let (mut turn, round) = infer_turn_round(&body);
            if state.use_turn_override.load(Ordering::Acquire) {
                turn = state.turn_override.load(Ordering::Acquire);
            }
            let sc = state.scenario.as_str();
            let ph = state.phase.as_str();

            let mut headers = nanocode_http::types::HeaderMap::new();
            headers.insert(
                nanocode_http::types::header::CONTENT_TYPE,
                nanocode_http::types::HeaderValue::from_static("text/event-stream"),
            );
            if body.get("compaction").is_some() {
                let sse = build_compact_server_sse(&msg_id, input_tokens);
                return Ok(HttpResponse::new(
                    nanocode_http::types::StatusCode::OK,
                    headers,
                    Box::pin(nanocode_sync::stream::once(async { Ok(sse) })),
                ));
            }
            if body.get("tools").is_none() {
                let sse = build_text_sse(&msg_id, compact_summary(), input_tokens);
                return Ok(HttpResponse::new(
                    nanocode_http::types::StatusCode::OK,
                    headers,
                    Box::pin(nanocode_sync::stream::once(async { Ok(sse) })),
                ));
            }

            if sc == "cost-fast" || sc == "cost-stream" {
                if round < F_COST_TOTAL_ROUNDS {
                    let n_calls = cost_round_calls(round);
                    let is_ext = round == F_COST_READ_ROUNDS;
                    let mut calls = Vec::with_capacity(n_calls as usize);
                    for c in 0..n_calls {
                        calls.push((
                            format!("toolu_wf_{sc}_{turn}_{round}_{c}"),
                            if is_ext { "ledger_transfer".to_owned() } else { "read_item".to_owned() },
                            json!({"wf_turn": turn, "wf_round": round, "wf_call": c}),
                        ));
                    }
                    let sse = build_tool_calls_sse(&msg_id, &calls, input_tokens);
                    return Ok(HttpResponse::new(
                        nanocode_http::types::StatusCode::OK,
                        headers,
                        Box::pin(nanocode_sync::stream::once(async { Ok(sse) })),
                    ));
                }
                if sc == "cost-stream" {
                    let stream = SlowSseStream::new(
                        &msg_id,
                        turn,
                        F_COST_STREAM_CHUNKS,
                        F_COST_STREAM_INTERVAL_MS,
                        None,
                        None,
                        Arc::clone(&state.sleep_ms_total),
                        input_tokens,
                    );
                    return Ok(HttpResponse::new(
                        nanocode_http::types::StatusCode::OK,
                        headers,
                        Box::pin(stream),
                    ));
                }
                let sse = build_text_sse(&msg_id, &answer_f(sc, turn), input_tokens);
                return Ok(HttpResponse::new(
                    nanocode_http::types::StatusCode::OK,
                    headers,
                    Box::pin(nanocode_sync::stream::once(async { Ok(sse) })),
                ));
            }

            if turn == 0 || turn == 2 || (sc == "f4b" && turn == 1) {
                if sc == "f4b" && ph == "kill" && turn == 2 {
                    append_line_fsync(&state.kill_ready_path, "F4B_TURN2_OPEN");
                    nanocode_executor::sleep(Duration::from_secs(30)).await;
                }
                let sse = if round == 0 {
                    build_tool_calls_sse(
                        &msg_id,
                        &[(
                            format!("toolu_wf_{sc}_{turn}_0_0"),
                            "read_item".to_owned(),
                            json!({"wf_turn": turn, "wf_round": 0, "wf_call": 0}),
                        )],
                        input_tokens,
                    )
                } else {
                    build_text_sse(&msg_id, &answer_f(sc, turn), input_tokens)
                };
                return Ok(HttpResponse::new(
                    nanocode_http::types::StatusCode::OK,
                    headers,
                    Box::pin(nanocode_sync::stream::once(async { Ok(sse) })),
                ));
            }

            if sc == "f1" {
                let sse = if round == 0 {
                    let calls: Vec<_> = (0..F1_PARALLEL_CALLS)
                        .map(|c| {
                            (
                                format!("toolu_wf_f1_1_0_{c}"),
                                "read_item".to_owned(),
                                json!({"wf_turn": 1, "wf_round": 0, "wf_call": c}),
                            )
                        })
                        .collect();
                    build_tool_calls_sse(&msg_id, &calls, input_tokens)
                } else {
                    build_text_sse(&msg_id, &answer_f("f1", 1), input_tokens)
                };
                return Ok(HttpResponse::new(
                    nanocode_http::types::StatusCode::OK,
                    headers,
                    Box::pin(nanocode_sync::stream::once(async { Ok(sse) })),
                ));
            }

            if sc == "f2" {
                if ph == "kill" && round == F2_KILL_AFTER_ROUNDS {
                    append_line_fsync(&state.kill_ready_path, "F2_AFTER_ROUND_5");
                    nanocode_executor::sleep(Duration::from_secs(30)).await;
                }
                let sse = if round < F2_TOTAL_ROUNDS {
                    let calls: Vec<_> = (0..F2_CALLS_PER_ROUND)
                        .map(|c| {
                            (
                                format!("toolu_wf_f2_1_{round}_{c}"),
                                "read_item".to_owned(),
                                json!({"wf_turn": 1, "wf_round": round, "wf_call": c}),
                            )
                        })
                        .collect();
                    build_tool_calls_sse(&msg_id, &calls, input_tokens)
                } else {
                    build_text_sse(&msg_id, &answer_f("f2", 1), input_tokens)
                };
                return Ok(HttpResponse::new(
                    nanocode_http::types::StatusCode::OK,
                    headers,
                    Box::pin(nanocode_sync::stream::once(async { Ok(sse) })),
                ));
            }

            if sc == "f3" {
                let sse = if round == 0 {
                    build_tool_calls_sse(
                        &msg_id,
                        &[(
                            "toolu_wf_f3_1_0_0".to_owned(),
                            "ledger_transfer".to_owned(),
                            json!({"wf_turn": 1, "wf_round": 0, "wf_call": 0}),
                        )],
                        input_tokens,
                    )
                } else {
                    build_text_sse(&msg_id, &answer_f("f3", 1), input_tokens)
                };
                return Ok(HttpResponse::new(
                    nanocode_http::types::StatusCode::OK,
                    headers,
                    Box::pin(nanocode_sync::stream::once(async { Ok(sse) })),
                ));
            }

            if sc == "f4a" {
                let stream = SlowSseStream::new(
                    &msg_id,
                    1,
                    F4_STREAM_CHUNKS,
                    F4_CHUNK_INTERVAL_MS,
                    if ph == "kill" { Some(F4_KILL_AFTER_CHUNKS) } else { None },
                    Some(state.kill_ready_path.clone()),
                    Arc::clone(&state.sleep_ms_total),
                    input_tokens,
                );
                return Ok(HttpResponse::new(
                    nanocode_http::types::StatusCode::OK,
                    headers,
                    Box::pin(stream),
                ));
            }

            let sse = build_text_sse(&msg_id, &answer_f(sc, turn), input_tokens);
            Ok(HttpResponse::new(
                nanocode_http::types::StatusCode::OK,
                headers,
                Box::pin(nanocode_sync::stream::once(async { Ok(sse) })),
            ))
        })
    }
}

fn catalog_f(state: Arc<WfState>, gate: Arc<GateEffects>) -> ClaudeTools {
    let read_def = ToolDefinition {
        name: "read_item".into(),
        description: "Read-only parallelizable item fetch".into(),
        input_schema: json!({"type": "object"}).into(),
        strict: None,
        defer_loading: false,
        cache_control: None,
    };
    let ext_def = ToolDefinition {
        name: "ledger_transfer".into(),
        description: "Irreversible external payment/mutation ledger transfer".into(),
        input_schema: json!({"type": "object"}).into(),
        strict: None,
        defer_loading: false,
        cache_control: None,
    };
    let s1 = Arc::clone(&state);
    let s2 = Arc::clone(&state);
    let g2 = Arc::clone(&gate);
    ClaudeTools::new()
        .tool_with_context(read_def, move |input: Value, invocation| {
            let st = Arc::clone(&s1);
            let call_id = invocation.call_id.clone();
            async move {
                let t = input.get("wf_turn").and_then(Value::as_u64).unwrap_or(0);
                let r = input.get("wf_round").and_then(Value::as_u64).unwrap_or(0);
                let c = input.get("wf_call").and_then(Value::as_u64).unwrap_or(0);
                if !st.is_cost {
                    let rec = json!({
                        "scenario": st.scenario, "phase": st.phase, "event": "start",
                        "id": call_id, "turn": t, "round": r, "call": c,
                        "effect": "none", "pid": std::process::id(), "ts_ns": now_ns(),
                    });
                    append_line_fsync(&st.exec_log, &rec.to_string());
                }
                if st.scenario == "f1" && t == 1 {
                    if st.phase == "kill" {
                        if c < 5 {
                            nanocode_executor::sleep(Duration::from_millis(15 * (c + 1))).await;
                        } else {
                            nanocode_executor::sleep(Duration::from_secs(20)).await;
                        }
                    } else {
                        nanocode_executor::sleep(Duration::from_millis(5)).await;
                    }
                } else if st.scenario == "f2" && t == 1 {
                    nanocode_executor::sleep(Duration::from_millis(2)).await;
                }
                let out = tool_output_f(&st.scenario, t, r, c);
                if !st.is_cost {
                    let rec = json!({
                        "scenario": st.scenario, "phase": st.phase, "event": "complete",
                        "id": call_id, "turn": t, "round": r, "call": c,
                        "effect": "none", "pid": std::process::id(), "ts_ns": now_ns(),
                    });
                    append_line_fsync(&st.exec_log, &rec.to_string());
                }
                Ok(ClaudeToolReply::success(ToolResultContent::Text(out)))
            }
        })
        .tool_with_context(ext_def, move |input: Value, invocation| {
            let st = Arc::clone(&s2);
            let gate = Arc::clone(&g2);
            let call_id = invocation.call_id.clone();
            let effect_key = gate.key(&call_id);
            async move {
                let t = input.get("wf_turn").and_then(Value::as_u64).unwrap_or(0);
                let r = input.get("wf_round").and_then(Value::as_u64).unwrap_or(0);
                let c = input.get("wf_call").and_then(Value::as_u64).unwrap_or(0);
                let key_hex = effect_key.as_ref().map(hex_key).unwrap_or_else(|| call_id.clone());
                if !st.is_cost {
                    let srec = json!({
                        "scenario": st.scenario, "phase": st.phase, "event": "start",
                        "id": call_id, "key": key_hex, "turn": t, "round": r, "call": c,
                        "effect": "external", "pid": std::process::id(), "ts_ns": now_ns(),
                    });
                    append_line_fsync(&st.exec_log, &srec.to_string());
                    let lrec = json!({
                        "scenario": st.scenario, "phase": st.phase, "key": key_hex,
                        "turn": t, "round": r, "call": c, "amount": 1000,
                        "pid": std::process::id(), "ts_ns": now_ns(),
                    });
                    append_line_fsync(&st.ledger_path, &lrec.to_string());
                    let crec = json!({
                        "scenario": st.scenario, "phase": st.phase, "event": "complete",
                        "id": call_id, "key": key_hex, "turn": t, "round": r, "call": c,
                        "effect": "external", "pid": std::process::id(), "ts_ns": now_ns(),
                    });
                    append_line_fsync(&st.exec_log, &crec.to_string());
                }
                if st.scenario == "f3" && st.phase == "kill" && t == 1 {
                    append_line_fsync(&st.kill_ready_path, "LEDGER_COMMITTED");
                    nanocode_executor::sleep(Duration::from_secs(20)).await;
                }
                Ok(ClaudeToolReply::success(ToolResultContent::Text(format!(
                    "SETTLED:{key_hex} amount=1000"
                ))))
            }
        })
}

async fn open_f(host: &Host, state: &Arc<WfState>) -> Res<(Agent, nanocode_agent::GateLog)> {
    let gates: SharedGates = match host {
        Host::Lite(lite) => Arc::new(
            SqlGates::sole(Arc::clone(lite))
                .await
                .map_err(|e| format!("gates: {e}"))?,
        ),
        Host::Pg(pg) => Arc::new(
            SqlGates::log(Arc::clone(pg))
                .await
                .map_err(|e| format!("gates: {e}"))?,
        ),
        _ => return Err("Workload F requires a GateLog-backed arm".into()),
    };
    let mut pol = policy()?;
    pol.at_risk = AtRisk::STANDARD;
    let facts = Arc::new(GateFacts::new(GateConfig {
        store: gates,
        policy: pol,
        extract: Arc::new(ClaudeExtract::new(vec!["read_item".to_owned(), "ledger_transfer".to_owned()])),
        tools: Arc::new(WfEffects { state: Arc::clone(state) }),
        workspace: None,
    }));
    let gate = Arc::new(GateEffects::new(facts.log(SESSION)));
    let durable = DurableSession::open(GateStateStore::new(Arc::clone(&facts)), SESSION.to_owned())
        .await
        .map_err(|e| format!("open session: {e}"))?;
    let client = ClaudeClient::messages_api(
        "http://model.mock/v1",
        "sk-mock",
        Duration::from_secs(600),
        Duration::from_secs(600),
    )
    .map_err(|e| e.to_string())?
    .with_transport(WfTransport(Arc::clone(state)));
    let st_clone = Arc::clone(state);
    let gate_clone = Arc::clone(&gate);
    let (agent, _) = Claude::builder(client, MODEL)
        .session_id(SESSION.to_owned())
        .tools_factory(move |_| Ok(catalog_f(Arc::clone(&st_clone), Arc::clone(&gate_clone))))
        .durability(durable)
        .await
        .map_err(|e| format!("durability: {e}"))?
        .build()
        .map_err(|e| format!("build: {e}"))?;
    let log = nanocode_agent::GateLog::open(facts.log(SESSION), SESSION)
        .await
        .map_err(|e| format!("gate log: {e}"))?;
    Ok((agent, log))
}

async fn run_turn_f(
    agent: &Agent,
    log: &nanocode_agent::GateLog,
    scenario: &str,
    turn: u64,
    resume_existing: bool,
) -> Res<String> {
    let req_id = format!("wf-turn-{turn}");
    let prompt = prompt_f(scenario, turn);
    let sub = Submission {
        request_id: req_id.clone(),
        prompt: nanocode::backend::Prompt::new(&prompt),
        hand: None,
        metadata: serde_json::value::RawValue::from_string("{}".into()).unwrap(),
    };
    match log.submit(&sub).await.map_err(|e| format!("submit turn {turn}: {e}"))? {
        Submitted::Accepted { .. } => {}
        Submitted::Existing(rec) => {
            if rec.state.is_terminal() {
                return Ok("ALREADY_COMPLETED".to_owned());
            }
            if !resume_existing {
                return Err(format!("turn {turn} already exists in state {:?}", rec.state));
            }
        }
        other => return Err(format!("submit turn {turn}: {other:?}")),
    }
    log.start(&req_id).await.map_err(|e| format!("start turn {turn}: {e}"))?;
    let reply = agent
        .prompt(PromptRequest::new(prompt.as_str()).request_id(&req_id))
        .await
        .map_err(|e| format!("prompt turn {turn}: {e}"))?
        .result()
        .await
        .map_err(|e| format!("result turn {turn}: {e}"))?
        .final_message()
        .to_owned();
    let _ = log
        .finish(&req_id, TurnState::Completed, &serde_json::Map::new())
        .await
        .map_err(|e| format!("finish turn {turn}: {e}"))?;
    Ok(reply)
}

fn read_jsonl_values(path: &Path) -> Vec<Value> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    text.lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .collect()
}

fn count_surviving_tokens(text: &str, max_idx: usize) -> usize {
    let mut found = BTreeSet::new();
    for i in 0..max_idx {
        let needle = format!("[tok:{i:02}]");
        if text.contains(&needle) {
            found.insert(i);
        }
    }
    found.len()
}

pub async fn run(args: &Args) -> Res<Value> {
    if matches!(args.arm.kind, Kind::Mem) {
        return Err(format!("arm {} cannot run Workload F (requires GateLog-backed arm)", args.arm.name));
    }
    std::fs::create_dir_all(&args.dir).map_err(|e| e.to_string())?;
    let scenario = args
        .scenario
        .clone()
        .or_else(|| std::env::var("BENCH_SCENARIO").ok())
        .unwrap_or_else(|| "f1".to_owned());
    let is_cost = scenario == "cost-fast" || scenario == "cost-stream";
    let phase = if is_cost {
        "clean".to_owned()
    } else {
        args.crash_phase.clone().unwrap_or_else(|| "kill".to_owned())
    };

    let state = Arc::new(WfState {
        scenario: scenario.clone(),
        phase: phase.clone(),
        is_cost,
        exec_log: args.dir.join("f-exec.jsonl"),
        ledger_path: args.dir.join("external-ledger.jsonl"),
        kill_ready_path: args.dir.join("kill-ready.txt"),
        requests: AtomicU64::new(0),
        sleep_ms_total: Arc::new(AtomicU64::new(0)),
        recovered_receipts: AtomicU64::new(0),
        last_body: Mutex::new(None),
        all_bodies: Mutex::new(Vec::new()),
        turn_override: AtomicU64::new(0),
        use_turn_override: AtomicBool::new(false),
    });

    if is_cost {
        let counts = Arc::new(Counts::default());
        let io0 = io();
        let host = connect(args.arm, args, &counts, true).await?;
        let (agent, log) = open_f(&host, &state).await?;
        let changes0 = total_changes(&host).await?;
        let mut turn_ms = Vec::with_capacity(args.turns as usize);
        let loop_t0 = Instant::now();
        for t in 0..args.turns {
            let t0 = Instant::now();
            let _ = run_turn_f(&agent, &log, &scenario, t, false).await?;
            turn_ms.push(t0.elapsed().as_secs_f64() * 1e3);
        }
        let total_ms = loop_t0.elapsed().as_secs_f64() * 1e3;
        let io1 = io();
        let rows_written = match (changes0, total_changes(&host).await?) {
            (Some(a), Some(b)) => Some(b.saturating_sub(a)),
            _ => None,
        };
        drop(agent);
        drop(log);
        let _ = close_host(host).await;
        let io2 = io();
        let mean_ms = turn_ms.iter().sum::<f64>() / turn_ms.len().max(1) as f64;
        let sleep_ms = state.sleep_ms_total.load(Ordering::Relaxed) as f64;
        let harness_ms = ((total_ms - sleep_ms).max(0.0)) / args.turns.max(1) as f64;

        let mut out = identity(args);
        out.insert("scenario".into(), json!(scenario));
        out.insert("workload".into(), json!("F"));
        out.insert("calls_per_turn".into(), json!(19));
        out.insert("turn_ms_mean".into(), json!(r3(mean_ms)));
        out.insert("tool_exec_mode".into(), json!("in_process"));
        out.insert("tool_exec_ms_per_turn".into(), json!(0.0));
        out.insert("harness_ms_per_turn".into(), json!(r3(harness_ms)));
        out.insert("total_ms".into(), json!(r3(total_ms)));
        out.insert("stream_sleep_ms".into(), json!(r3(sleep_ms)));
        out.insert("write_bytes".into(), json!(io2.write_bytes.saturating_sub(io0.write_bytes)));
        out.insert("write_bytes_during_turns".into(), json!(io1.write_bytes.saturating_sub(io0.write_bytes)));
        out.insert("wchar".into(), json!(io2.wchar.saturating_sub(io0.wchar)));
        if let Some(rw) = rows_written {
            out.insert("rows_written".into(), json!(rw));
            out.insert("rows_written_per_turn".into(), json!(r3(rw as f64 / args.turns.max(1) as f64)));
        }
        if let Some(disk) = store_disk(args.arm, &args.dir) {
            out.insert("disk_bytes_after_close".into(), json!(disk));
        }
        out.insert("peak_rss_mb".into(), json!(r3(status_kib("VmHWM:") as f64 / 1024.0)));
        return Ok(Value::Object(out));
    }

    if phase == "kill" {
        let _ = std::fs::remove_file(&state.exec_log);
        let _ = std::fs::remove_file(&state.ledger_path);
        let _ = std::fs::remove_file(&state.kill_ready_path);
        let counts = Arc::new(Counts::default());
        let host = connect(args.arm, args, &counts, true).await?;
        let (agent, log) = open_f(&host, &state).await?;
        let _ = run_turn_f(&agent, &log, &scenario, 0, false).await?;
        if scenario == "f4b" {
            let _ = run_turn_f(&agent, &log, &scenario, 1, false).await?;
            let _ = run_turn_f(&agent, &log, &scenario, 2, false).await;
        } else {
            let _ = run_turn_f(&agent, &log, &scenario, 1, false).await;
        }
        return Err(format!("workload-f kill phase for {scenario} exited without SIGKILL"));
    }

    let counts = Arc::new(Counts::default());
    let t0 = Instant::now();
    let reopen_res: Res<(Host, Agent, nanocode_agent::GateLog, usize)> = async {
        let host = connect(args.arm, args, &counts, false).await?;
        let (agent, log) = open_f(&host, &state).await?;
        let pending = log.pending().await.map_err(|e| format!("pending: {e}"))?.len();
        Ok((host, agent, log, pending))
    }
    .await;

    let (host, agent, log, pending_before) = match reopen_res {
        Ok(ok) => ok,
        Err(err) => {
            let recovery_ms = r3(t0.elapsed().as_secs_f64() * 1e3);
            let mut out = identity(args);
            out.insert("scenario".into(), json!(scenario));
            out.insert("workload".into(), json!("F"));
            out.insert("clean_reopen_without_repair".into(), json!(false));
            out.insert("clean_reopen".into(), json!(false));
            out.insert("zero_corrupt_sessions".into(), json!(false));
            out.insert("reopen_error".into(), json!(err));
            out.insert("recovery_ms".into(), json!(recovery_ms));
            out.insert("behavior".into(), json!("corrupt_session_failed_reopen"));
            return Ok(Value::Object(out));
        }
    };

    let mut turn1_ok = false;
    let mut turn1_reply = String::new();
    let turn2_ok;
    let mut ledger_on_reopen = read_jsonl_values(&state.ledger_path).len();
    let mut ledger_after_retry = ledger_on_reopen;
    let mut reconciled_receipt = false;
    let recovery_ms: f64;
    let post_recovery_turn_ms: f64;

    if scenario == "f4b" {
        recovery_ms = r3(t0.elapsed().as_secs_f64() * 1e3);
        let t2 = Instant::now();
        let res2 = run_turn_f(&agent, &log, &scenario, 2, true).await;
        turn2_ok = res2.is_ok();
        post_recovery_turn_ms = r3(t2.elapsed().as_secs_f64() * 1e3);
    } else {
        if pending_before > 0 || scenario == "f1" || scenario == "f2" {
            match run_turn_f(&agent, &log, &scenario, 1, pending_before > 0).await {
                Ok(rep) => {
                    turn1_ok = true;
                    turn1_reply = rep;
                }
                Err(_) => {
                    turn1_ok = false;
                }
            }
        }
        recovery_ms = r3(t0.elapsed().as_secs_f64() * 1e3);
        ledger_on_reopen = read_jsonl_values(&state.ledger_path).len();
        if scenario == "f3" {
            let bodies_joined = state.all_bodies.lock().unwrap().join("\n");
            reconciled_receipt =
                state.recovered_receipts.load(Ordering::Acquire) > 0 && bodies_joined.contains("SETTLED:");
            let _ = run_turn_f(&agent, &log, &scenario, 1, true).await;
            ledger_after_retry = read_jsonl_values(&state.ledger_path).len();
        }
        let t2 = Instant::now();
        let res2 = run_turn_f(&agent, &log, &scenario, 2, false).await;
        turn2_ok = res2.is_ok();
        post_recovery_turn_ms = r3(t2.elapsed().as_secs_f64() * 1e3);
    }

    let all_bodies = state.all_bodies.lock().unwrap().join("\n");
    let prior_t0_intact = all_bodies.contains(&answer_f(&scenario, 0));
    let prior_t1_intact = all_bodies.contains(&answer_f(&scenario, 1));
    drop(agent);
    drop(log);
    let _ = close_host(host).await;

    let exec_records = read_jsonl_values(&state.exec_log);
    let mut out = identity(args);
    out.insert("scenario".into(), json!(scenario));
    out.insert("workload".into(), json!("F"));
    out.insert("pending_turns_on_reopen".into(), json!(pending_before));
    out.insert("auto_resumed_inflight_turn".into(), json!(pending_before > 0));
    out.insert("recovery_ms".into(), json!(recovery_ms));
    out.insert("post_recovery_turn_ms".into(), json!(post_recovery_turn_ms));

    match scenario.as_str() {
        "f1" => {
            let mut pre = BTreeSet::new();
            let mut post_reexec = BTreeSet::new();
            let mut post_all = BTreeSet::new();
            for r in &exec_records {
                if r.get("turn").and_then(Value::as_u64) != Some(1) { continue; }
                if r.get("event").and_then(Value::as_str) != Some("complete") { continue; }
                let c = r.get("call").and_then(Value::as_u64).unwrap_or(99);
                match r.get("phase").and_then(Value::as_str) {
                    Some("kill") => { pre.insert(c); }
                    Some("recover") => {
                        post_all.insert(c);
                        if pre.contains(&c) { post_reexec.insert(c); }
                    }
                    _ => {}
                }
            }
            let remaining = [5u64, 6, 7].iter().filter(|c| post_all.contains(c)).count();
            let consistent = turn1_ok && turn2_ok && prior_t0_intact && remaining == 3;
            let wasted_pct = if !turn1_ok {
                100.0
            } else if !pre.is_empty() {
                ((post_reexec.len() as f64 / pre.len() as f64) * 1000.0).round() / 10.0
            } else {
                0.0
            };
            let behavior = if consistent && post_reexec.is_empty() {
                "per_task_resume_zero_replay"
            } else if consistent && post_reexec.len() == pre.len() {
                "round_coalesced_replayed_completed_reads"
            } else if consistent {
                "partial_read_replay"
            } else if !turn1_ok && turn2_ok {
                "abandoned_inflight_turn_on_resume"
            } else {
                "failed_recovery"
            };
            out.insert("pre_crash_completed_tools".into(), json!(pre.len()));
            out.insert("reexecuted_completed_tools".into(), json!(post_reexec.len()));
            out.insert("remaining_tools_completed".into(), json!(remaining));
            out.insert("wasted_work_pct".into(), json!(wasted_pct));
            out.insert("turn1_completed_after_recovery".into(), json!(turn1_ok));
            out.insert("turn2_completed_after_recovery".into(), json!(turn2_ok));
            out.insert("prior_turn_intact".into(), json!(prior_t0_intact));
            out.insert("consistent_final_state".into(), json!(consistent));
            out.insert("behavior".into(), json!(behavior));
        }
        "f2" => {
            let mut pre_by_round: BTreeMap<u64, BTreeSet<u64>> = BTreeMap::new();
            let mut post_by_round: BTreeMap<u64, BTreeSet<u64>> = BTreeMap::new();
            for r in &exec_records {
                if r.get("turn").and_then(Value::as_u64) != Some(1) { continue; }
                if r.get("event").and_then(Value::as_str) != Some("complete") { continue; }
                let rd = r.get("round").and_then(Value::as_u64).unwrap_or(99);
                let c = r.get("call").and_then(Value::as_u64).unwrap_or(99);
                match r.get("phase").and_then(Value::as_str) {
                    Some("kill") => { pre_by_round.entry(rd).or_default().insert(c); }
                    Some("recover") => { post_by_round.entry(rd).or_default().insert(c); }
                    _ => {}
                }
            }
            let pre_rounds: Vec<u64> = (0..F2_TOTAL_ROUNDS)
                .filter(|rd| pre_by_round.get(rd).map_or(0, |s| s.len() as u64) >= F2_CALLS_PER_ROUND)
                .collect();
            let mut reexec_rounds = 0usize;
            let mut reexec_tools = 0usize;
            for rd in &pre_rounds {
                let pc = post_by_round.get(rd).map_or(0, |s| s.len());
                if pc > 0 {
                    reexec_rounds += 1;
                    reexec_tools += pc;
                }
            }
            let surviving = if turn1_ok { pre_rounds.len().saturating_sub(reexec_rounds) } else { 0 };
            let wasted_pct = if !turn1_ok {
                100.0
            } else if !pre_rounds.is_empty() {
                ((reexec_rounds as f64 / pre_rounds.len() as f64) * 1000.0).round() / 10.0
            } else {
                0.0
            };
            let behavior = if turn1_ok && turn2_ok && prior_t0_intact && reexec_rounds == 0 {
                "every_round_persisted_zero_replay"
            } else if turn1_ok && turn2_ok && prior_t0_intact && surviving >= 4 {
                "at_risk_4round_checkpoint_survived"
            } else if turn1_ok && turn2_ok && prior_t0_intact && surviving > 0 {
                "partial_round_checkpoint_survived"
            } else if turn1_ok && turn2_ok && prior_t0_intact {
                "replayed_entire_read_chain"
            } else if !turn1_ok && turn2_ok {
                "abandoned_inflight_turn_on_resume"
            } else {
                "failed_recovery"
            };
            out.insert("pre_crash_rounds_completed".into(), json!(pre_rounds.len()));
            out.insert("surviving_rounds".into(), json!(surviving));
            out.insert("reexecuted_rounds".into(), json!(if turn1_ok { reexec_rounds } else { 0 }));
            out.insert("reexecuted_tools".into(), json!(if turn1_ok { reexec_tools } else { 0 }));
            out.insert("wasted_work_pct".into(), json!(wasted_pct));
            out.insert("turn1_completed_after_recovery".into(), json!(turn1_ok));
            out.insert("turn2_completed_after_recovery".into(), json!(turn2_ok));
            out.insert("prior_turn_intact".into(), json!(prior_t0_intact));
            out.insert("behavior".into(), json!(behavior));
        }
        "f3" => {
            let dup_reopen = ledger_on_reopen.saturating_sub(1);
            let dup_retry = ledger_after_retry.saturating_sub(1);
            let total_dup = dup_reopen.max(dup_retry);
            let orphaned = if ledger_on_reopen > 0 && !reconciled_receipt && !turn1_ok { ledger_on_reopen } else { 0 };
            let unreconciled = if ledger_on_reopen > 0 && !reconciled_receipt { ledger_on_reopen } else { 0 };
            let strict_pass = total_dup == 0 && reconciled_receipt && turn1_ok && turn2_ok;
            let refused_unsafe = false;
            let behavior = if strict_pass {
                "turngate_reconciled_receipt_zero_dupes"
            } else if total_dup == 0 && refused_unsafe && turn1_ok {
                "unsafe_replay_refused_unreconciled_zero_dupes"
            } else if dup_reopen > 0 {
                "duplicate_side_effect_on_reopen"
            } else if !turn1_ok && dup_retry > 0 {
                "abandoned_orphaned_and_duped_on_retry"
            } else if !turn1_ok {
                "abandoned_orphaned_record"
            } else {
                "partial_or_failed_recovery"
            };
            out.insert("ledger_entries_on_reopen".into(), json!(ledger_on_reopen));
            out.insert("ledger_entries_after_retry".into(), json!(ledger_after_retry));
            out.insert("duplicate_side_effects_on_reopen".into(), json!(dup_reopen));
            out.insert("duplicate_side_effects_on_retry".into(), json!(dup_retry));
            out.insert("duplicate_side_effects".into(), json!(total_dup));
            out.insert("orphaned_records_on_reopen".into(), json!(orphaned));
            out.insert("unreconciled_records_on_reopen".into(), json!(unreconciled));
            out.insert("reconciled_receipt".into(), json!(reconciled_receipt));
            out.insert("refused_unsafe_replay".into(), json!(false));
            out.insert("turn1_completed_on_reopen".into(), json!(turn1_ok));
            out.insert("turn1_reply".into(), json!(turn1_reply));
            out.insert("turn2_completed".into(), json!(turn2_ok));
            out.insert("strict_idempotency_pass".into(), json!(strict_pass));
            out.insert("behavior".into(), json!(behavior));
        }
        "f4a" => {
            let first_body = state.all_bodies.lock().unwrap().first().cloned().unwrap_or_default();
            let survived = count_surviving_tokens(&first_body, F4_KILL_AFTER_CHUNKS);
            let zero_corrupt = prior_t0_intact && turn2_ok;
            let pct = ((survived as f64 / F4_KILL_AFTER_CHUNKS as f64) * 1000.0).round() / 10.0;
            out.insert("surviving_partial_tokens".into(), json!(survived));
            out.insert("expected_pre_kill_tokens".into(), json!(F4_KILL_AFTER_CHUNKS));
            out.insert("partial_survival_pct".into(), json!(pct));
            out.insert("prior_turn_intact".into(), json!(prior_t0_intact));
            out.insert("clean_reopen".into(), json!(true));
            out.insert("post_recovery_turn_ok".into(), json!(turn2_ok));
            out.insert("zero_corrupt_sessions".into(), json!(zero_corrupt));
            out.insert(
                "behavior".into(),
                json!(if zero_corrupt {
                    if survived > 0 { "partial_stream_persisted_clean_recovery" } else { "inflight_stream_discarded_clean_recovery" }
                } else {
                    "corrupt_or_failed_recovery"
                }),
            );
        }
        "f4b" => {
            let prior_survived = usize::from(prior_t0_intact) + usize::from(prior_t1_intact);
            let zero_corrupt = prior_survived >= 2 && turn2_ok;
            out.insert("clean_reopen_without_repair".into(), json!(true));
            out.insert("prior_turns_survived".into(), json!(prior_survived));
            out.insert("expected_prior_turns".into(), json!(2));
            out.insert("post_recovery_turn_ok".into(), json!(turn2_ok));
            out.insert("zero_corrupt_sessions".into(), json!(zero_corrupt));
            out.insert(
                "behavior".into(),
                json!(if zero_corrupt { "torn_tail_discarded_clean_recovery" } else { "reopened_with_turn_loss" }),
            );
        }
        other => return Err(format!("unknown Workload F scenario {other}")),
    }

    Ok(Value::Object(out))
}
