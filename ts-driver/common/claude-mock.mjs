// O(1) in-process mock of the Anthropic Messages stream:
// - Workload W / compact: call #1 of a turn returns one read tool call, call #2 returns the 300 B answer.
// - Workload T: 3 sequential rounds x 8 parallel tool calls (24/turn) from workload-t.mjs, round 3 returns answerTextT(turn).
// Compaction requests return ContentBlock::Compaction (server-side) or an end_turn summary text (fallback). Usage reports the
// request's input tokens (4 bytes a token), and a request past the model's context window gets the API's 400 invalid_request_error.
import { answerText, compactSummary } from "./workload.mjs";
import { CALLS_PER_ROUND, ROUNDS_PER_TURN, answerTextT, toolSpecT } from "./workload-t.mjs";

const MODEL = "claude-sonnet-4-6";
const CONTEXT_WINDOW_TOKENS = 200000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const RESULT = encoder.encode('"tool_use_id":"toolu_w');
const PROMPT = encoder.encode("Turn ");
const WT_END = encoder.encode("[wt:end:");
const TOOLU_WT = encoder.encode('"tool_use_id":"toolu_wt_');
const PROMPT_T_SUFFIX = encoder.encode(": run 3-round");
const COMPACTION_KEY = encoder.encode('"compaction":');
const TOOLS_KEY = encoder.encode('"tools":');
const TAIL_WINDOW = 4096;
const TAIL_WINDOW_T = 32768;
const EDGE_WINDOW = 8192;

function lastAtIn(bytes, needle, from, stop) {
  for (let i = from < 0 ? -1 : bytes.lastIndexOf(needle[0], from); i >= stop; i = i > 0 ? bytes.lastIndexOf(needle[0], i - 1) : -1) {
    let k = 1;
    while (k < needle.length && bytes[i + k] === needle[k]) k++;
    if (k === needle.length) return i;
  }
  return -1;
}
function lastAt(bytes, needle) {
  const tail = bytes.length > TAIL_WINDOW ? bytes.length - TAIL_WINDOW : 0;
  const hit = lastAtIn(bytes, needle, bytes.length - needle.length, tail);
  if (hit >= 0) return hit;
  return tail > 0 ? lastAtIn(bytes, needle, Math.min(tail + needle.length - 1, bytes.length - needle.length), 0) : -1;
}
function hasKeyEdge(bytes, needle) {
  if (bytes.length <= EDGE_WINDOW * 2) return lastAtIn(bytes, needle, bytes.length - needle.length, 0) >= 0;
  if (lastAtIn(bytes, needle, EDGE_WINDOW - needle.length, 0) >= 0) return true;
  return lastAtIn(bytes, needle, bytes.length - needle.length, bytes.length - EDGE_WINDOW) >= 0;
}

// The newest message is either the user's prompt (call #1) or the tool result (call #2). A tool result id written
// after the last prompt's text means call #2. Prompts never contain the result needle.
export function round(bytes) {
  const r = lastAt(bytes, RESULT);
  if (r < 0) return 0;
  return r > lastAt(bytes, PROMPT) ? 1 : 0;
}

function lastRegexMatch(str, re) {
  let last = null;
  let m;
  re.lastIndex = 0;
  while ((m = re.exec(str)) !== null) last = m;
  return last;
}

// O(1) tail-window parser for Workload T: determines exact { turn, round } from the newest message without decoding
// the full request history.
export function parseRoundT(bytes) {
  const start = bytes.length > TAIL_WINDOW_T ? bytes.length - TAIL_WINDOW_T : 0;
  const tail = decoder.decode(bytes.subarray(start));
  const mPrompt = lastRegexMatch(tail, /Turn (\d+): run 3-round/g);
  const mEnd = lastRegexMatch(tail, /\[wt:end:(\d+):(\d+):\d+:[0-9a-f]+\]/g);
  const mTool = lastRegexMatch(tail, /"tool_use_id":"toolu_wt_(\d+)_(\d+)_\d+"/g);

  let best = null;
  const consider = (idx, turn, roundNum) => {
    if (best === null || idx > best.idx) best = { idx, turn, round: roundNum };
  };
  if (mPrompt) consider(mPrompt.index, Number(mPrompt[1]), 0);
  if (mEnd) consider(mEnd.index, Number(mEnd[1]), Number(mEnd[2]) + 1);
  if (mTool) consider(mTool.index, Number(mTool[1]), Number(mTool[2]) + 1);
  if (best) return { turn: best.turn, round: best.round };

  // Fallback for unusually large trailing JSON fields: binary backwards search over full buffer, decoding <=96 bytes.
  const idxEnd = lastAt(bytes, WT_END);
  const idxTool = lastAt(bytes, TOOLU_WT);
  const idxPromptSuffix = lastAt(bytes, PROMPT_T_SUFFIX);
  const maxIdx = Math.max(idxEnd, idxTool, idxPromptSuffix);
  if (maxIdx < 0) return { turn: 0, round: 0 };
  if (maxIdx === idxPromptSuffix) {
    const slice = decoder.decode(bytes.subarray(Math.max(0, idxPromptSuffix - 32), Math.min(bytes.length, idxPromptSuffix + 16)));
    const m = /Turn (\d+): run 3-round/.exec(slice);
    return { turn: m ? Number(m[1]) : 0, round: 0 };
  }
  if (maxIdx === idxEnd) {
    const slice = decoder.decode(bytes.subarray(idxEnd, Math.min(bytes.length, idxEnd + 64)));
    const m = /\[wt:end:(\d+):(\d+):/.exec(slice);
    return { turn: m ? Number(m[1]) : 0, round: m ? Number(m[2]) + 1 : 1 };
  }
  const slice = decoder.decode(bytes.subarray(idxTool, Math.min(bytes.length, idxTool + 64)));
  const m = /"tool_use_id":"toolu_wt_(\d+)_(\d+)_/.exec(slice);
  return { turn: m ? Number(m[1]) : 0, round: m ? Number(m[2]) + 1 : 1 };
}

let n = 0;
let INPUT_TOKENS = 0;
let COMPACTIONS = 0;
let OVERFLOWS = 0;
let MAX_INPUT_TOKENS = 0;

export function resetMockStats() {
  COMPACTIONS = 0;
  OVERFLOWS = 0;
  MAX_INPUT_TOKENS = 0;
}

export function mockStats() {
  return {
    compactions: COMPACTIONS,
    overflows: OVERFLOWS,
    max_input_tokens: MAX_INPUT_TOKENS,
  };
}

function tooLong(bytes) {
  INPUT_TOKENS = Math.ceil(bytes.length / 4);
  if (INPUT_TOKENS > MAX_INPUT_TOKENS) MAX_INPUT_TOKENS = INPUT_TOKENS;
  if (INPUT_TOKENS <= CONTEXT_WINDOW_TOKENS) return null;
  OVERFLOWS++;
  const error = { type: "error", error: { type: "invalid_request_error", message: "prompt is too long: " + INPUT_TOKENS + " tokens > " + CONTEXT_WINDOW_TOKENS + " maximum" } };
  return new Response(JSON.stringify(error), { status: 400, headers: { "content-type": "application/json", "request-id": "req_too_long" } });
}

function compactResponse(bytes, call) {
  const isServerCompact = hasKeyEdge(bytes, COMPACTION_KEY);
  const isPromptCompact = !isServerCompact && !hasKeyEdge(bytes, TOOLS_KEY);
  if (isServerCompact) {
    COMPACTIONS++;
    const events = [
      ["message_start", { type: "message_start", message: { id: "msg_w" + call, type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: INPUT_TOKENS, output_tokens: 0 } } }],
      ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "compaction", content: compactSummary(), signature: "sig_compact" } }],
      ["content_block_stop", { type: "content_block_stop", index: 0 }],
      ["message_delta", { type: "message_delta", delta: { stop_reason: "compaction", stop_sequence: null }, usage: { output_tokens: 1 } }],
      ["message_stop", { type: "message_stop" }],
    ];
    return new Response(encoder.encode(events.map(([e, d]) => "event: " + e + "\ndata: " + JSON.stringify(d) + "\n\n").join("")), {
      headers: { "content-type": "text/event-stream", "request-id": "req_w" },
    });
  }
  if (isPromptCompact) {
    COMPACTIONS++;
    const events = [
      ["message_start", { type: "message_start", message: { id: "msg_w" + call, type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: INPUT_TOKENS, output_tokens: 0 } } }],
      ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: compactSummary() } }],
      ["content_block_stop", { type: "content_block_stop", index: 0 }],
      ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }],
      ["message_stop", { type: "message_stop" }],
    ];
    return new Response(encoder.encode(events.map(([e, d]) => "event: " + e + "\ndata: " + JSON.stringify(d) + "\n\n").join("")), {
      headers: { "content-type": "text/event-stream", "request-id": "req_w" },
    });
  }
  return null;
}

export function respond(bytes) {
  const refused = tooLong(bytes);
  if (refused) return refused;
  const call = n++;
  const compact = compactResponse(bytes, call);
  if (compact) return compact;
  const tool = round(bytes) === 0;
  const block = tool
    ? [{ type: "tool_use", id: "toolu_w" + call, name: "read", input: {} }, { type: "input_json_delta", partial_json: '{"path":"notes.txt"}' }]
    : [{ type: "text", text: "" }, { type: "text_delta", text: answerText() }];
  const events = [
    ["message_start", { type: "message_start", message: { id: "msg_w" + call, type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: INPUT_TOKENS, output_tokens: 0 } } }],
    ["content_block_start", { type: "content_block_start", index: 0, content_block: block[0] }],
    ["content_block_delta", { type: "content_block_delta", index: 0, delta: block[1] }],
    ["content_block_stop", { type: "content_block_stop", index: 0 }],
    ["message_delta", { type: "message_delta", delta: { stop_reason: tool ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }],
    ["message_stop", { type: "message_stop" }],
  ];
  return new Response(encoder.encode(events.map(([e, d]) => "event: " + e + "\ndata: " + JSON.stringify(d) + "\n\n").join("")), {
    headers: { "content-type": "text/event-stream", "request-id": "req_w" },
  });
}

export function respondT(bytes, preParsed) {
  const refused = tooLong(bytes);
  if (refused) return refused;
  const call = n++;
  const compact = compactResponse(bytes, call);
  if (compact) return compact;
  const { turn, round: r } = preParsed ?? parseRoundT(bytes);
  const events = [
    ["message_start", { type: "message_start", message: { id: "msg_wt_" + call, type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: INPUT_TOKENS, output_tokens: 0 } } }],
  ];
  if (r < ROUNDS_PER_TURN) {
    for (let c = 0; c < CALLS_PER_ROUND; c++) {
      const spec = toolSpecT(turn, r, c);
      const input = { ...spec.input, wt_turn: turn, wt_round: r, wt_call: c };
      events.push(
        ["content_block_start", { type: "content_block_start", index: c, content_block: { type: "tool_use", id: "toolu_wt_" + turn + "_" + r + "_" + c, name: spec.name, input: {} } }],
        ["content_block_delta", { type: "content_block_delta", index: c, delta: { type: "input_json_delta", partial_json: JSON.stringify(input) } }],
        ["content_block_stop", { type: "content_block_stop", index: c }],
      );
    }
    events.push(
      ["message_delta", { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 1 } }],
      ["message_stop", { type: "message_stop" }],
    );
  } else {
    events.push(
      ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: answerTextT(turn) } }],
      ["content_block_stop", { type: "content_block_stop", index: 0 }],
      ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }],
      ["message_stop", { type: "message_stop" }],
    );
  }
  return new Response(encoder.encode(events.map(([e, d]) => "event: " + e + "\ndata: " + JSON.stringify(d) + "\n\n").join("")), {
    headers: { "content-type": "text/event-stream", "request-id": "req_wt_" + call },
  });
}

export { MODEL };
