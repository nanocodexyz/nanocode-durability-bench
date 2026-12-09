// fx driver: workload W (SPEC.md) against libfx's durable agent (createFxAgent) with an in-process mock model.
// Arms: fx-mem (durability: memory()) and fx-durable (durability: local({ dir }) from libfx/durable-local, the
// default a Node.js libfx user gets, pointed at --work explicitly instead of FX_SESSIONS_DIR).
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createFxAgent, memory } from "libfx";
import { local } from "libfx/durable-local";
import {
	ANSWER, COMPACT_SUMMARY, TOOL, TOOL_INPUT, TOOL_OUTPUT, dirBytes, emit, hwmMb, parseArgs, procIo, prompt, rssKb, settle, timing,
} from "./w.mjs";

const args = parseArgs();
const ARM = args.arm ?? "fx-durable";
const MODE = args.mode ?? "run";
const TURNS = Number(args.turns ?? 1);
const WORK = args.work;
if (!WORK) throw new Error("--work DIR is required");
mkdirSync(WORK, { recursive: true });
const STORE = join(WORK, "sessions");
const SESSION_FILE = join(WORK, "session.json");

const ARMS = {
	"fx-mem": { backend: "memory", layout: "memory", guarantee: "none" },
	// @workflow/world-local (bundled in libfx): one JSON file per Workflow event, step and run, plus stream chunk files.
	// guarantee: see README (strace: the store never calls fsync/fdatasync; writes survive kill -9, not power loss).
	"fx-durable": { backend: "files", layout: "world-local", guarantee: "process" },
};
const arm = ARMS[ARM];
if (!arm) throw new Error("unknown arm " + ARM);
const VERSION = JSON.parse(readFileSync(new URL("./node_modules/libfx/package.json", import.meta.url), "utf8")).version;
const log = (...a) => console.error("[fx-driver]", ...a);

const CONTEXT_WINDOW_TOKENS = 200000;
const MOCK_OUTPUT_TOKENS = 75;
const enc = new TextEncoder();
const chunk = (delta, finish, usage) => "data: " + JSON.stringify({
	id: "chatcmpl-mock", object: "chat.completion.chunk", created: 0, model: "mock",
	choices: [{ index: 0, delta, finish_reason: finish }], ...(usage ? { usage } : {}),
}) + "\n\n";
const makeUsage = (promptTokens) => ({ prompt_tokens: promptTokens, completion_tokens: MOCK_OUTPUT_TOKENS, total_tokens: promptTokens + MOCK_OUTPUT_TOKENS });
const ANSWER_HEAD = chunk({ role: "assistant", content: ANSWER }, null);
const COMPACT_HEAD = chunk({ role: "assistant", content: COMPACT_SUMMARY }, null);
const answerSse = (promptTokens) => enc.encode(ANSWER_HEAD + chunk({}, "stop", makeUsage(promptTokens)) + "data: [DONE]\n\n");
const compactSse = (promptTokens) => enc.encode(COMPACT_HEAD + chunk({}, "stop", makeUsage(promptTokens)) + "data: [DONE]\n\n");
const TOOL_ARGS = JSON.stringify(TOOL_INPUT);
const toolSse = (t, promptTokens) => enc.encode(
	chunk({ role: "assistant", content: null, tool_calls: [{ index: 0, id: "toolu_" + t, type: "function", function: { name: TOOL, arguments: TOOL_ARGS } }] }, null)
	+ chunk({}, "tool_calls", makeUsage(promptTokens)) + "data: [DONE]\n\n");
const SSE_HEADERS = { "content-type": "text/event-stream" };
const JSON_HEADERS = { "content-type": "application/json" };
const OVERFLOW_BODY = JSON.stringify({
	error: {
		message: "Your input exceeds the context window of this model. Please adjust your input and try again.",
		type: "invalid_request_error",
		param: "input",
		code: "context_length_exceeded",
	},
});

let curTurn = -1; // the turn the driver has submitted
let normalCallsThisTurn = 0;
let compactions = 0;
let onFirstRequest = null; // called once, at the first model request after it is set
const mockFetch = async (url, init) => {
	if (!url.endsWith("/chat/completions")) throw new Error("mock: unexpected request " + url);
	const body = typeof init.body === "string" ? init.body : new TextDecoder().decode(init.body);
	const bytes = typeof init.body === "string" ? Buffer.byteLength(init.body, "utf8") : init.body.byteLength;
	const inputTokens = Math.ceil(bytes / 4);
	if (onFirstRequest) { const f = onFirstRequest; onFirstRequest = null; f(); }
	if (inputTokens > CONTEXT_WINDOW_TOKENS) {
		return new Response(OVERFLOW_BODY, { status: 400, headers: JSON_HEADERS });
	}
	const at = body.lastIndexOf('"role":"');
	const isCompaction = body.indexOf('"tools":[', at) === -1
		|| body.indexOf("You write compaction notes", at) !== -1
		|| body.indexOf("stand in for the earlier compacted conversation", at) !== -1;
	if (isCompaction) {
		compactions++;
		return new Response(compactSse(inputTokens), { status: 200, headers: SSE_HEADERS });
	}
	normalCallsThisTurn++;
	const role = body.slice(at + 8, at + 12);
	return new Response(role === "tool" ? answerSse(inputTokens) : toolSse(curTurn, inputTokens), { status: 200, headers: SSE_HEADERS });
};

const readTool = {
	name: TOOL,
	description: "Read a file from the workspace.",
	inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
	idempotent: true,
	execute: async () => TOOL_OUTPUT,
};

// The same options on every agent of this process (libfx refuses a second same-named agent with different options).
const memoryDurability = ARM === "fx-mem" ? memory() : null;
function makeAgent() {
	return createFxAgent({
		provider: {
			name: "mock",
			baseUrl: "http://localhost:9/v1", // never reached: every request goes to mockFetch
			models: { mock: { contextWindow: CONTEXT_WINDOW_TOKENS, maxOutputTokens: 32000, supportsToolUse: true, supportsVision: false } },
		},
		model: "mock",
		fetch: mockFetch,
		modelCatalog: [],
		tools: [readTool],
		durability: memoryDurability ?? local({ dir: STORE }),
	});
}

// One turn of W: prompt(t) -> tool call -> read -> ANSWER. Returns wall ms from submit to the turn's end.
async function runTurn(session, t, onAccepted) {
	curTurn = t;
	normalCallsThisTurn = 0;
	const t0 = performance.now();
	const turn = session.prompt(prompt(t), { messageId: "turn-" + t });
	if (onAccepted) turn.accepted.then(onAccepted);
	let text = "";
	for await (const ev of turn) if (ev.type === "text_delta") text += ev.delta;
	const result = await turn.result;
	const ms = performance.now() - t0;
	if (result.stopReason !== "end_turn") throw new Error("turn " + t + ": stopReason " + result.stopReason + " " + JSON.stringify(result.error ?? null));
	if (text !== ANSWER) throw new Error("turn " + t + ": final text is not ANSWER (" + text.length + " B: " + JSON.stringify(text.slice(0, 80)) + ")");
	if (normalCallsThisTurn !== 2) throw new Error("turn " + t + ": " + normalCallsThisTurn + " normal model calls, expected 2");
	return ms;
}

const ident = { harness: "fx", version: VERSION, arm: ARM, backend: arm.backend, layout: arm.layout, guarantee: arm.guarantee, mode: MODE, turns: TURNS };
const ioDelta = (a, b, k) => b[k] - a[k];
const execToMs = () => (process.env.BENCH_T0_NS ? Number(BigInt(Date.now()) * 1000000n - BigInt(process.env.BENCH_T0_NS)) / 1e6 : undefined);

async function modeRun() {
	if (existsSync(STORE)) throw new Error("run mode needs a fresh --work (found " + STORE + ")");
	compactions = 0;
	const io0 = procIo();
	const agent = makeAgent();
	const session = agent.session();
	const mainToReady = performance.now();
	const saveId = (a) => writeFileSync(SESSION_FILE, JSON.stringify({ sessionId: a.sessionId, arm: ARM, turns: TURNS }) + "\n");
	const times = [];
	const loop0 = performance.now();
	for (let t = 0; t < TURNS; t++) {
		times.push(await runTurn(session, t, t === 0 && !memoryDurability ? saveId : undefined));
		if ((t + 1) % 100 === 0) log("turn " + (t + 1) + "/" + TURNS + " last " + times[t].toFixed(1) + " ms, elapsed " + ((performance.now() - loop0) / 1000).toFixed(1) + " s");
	}
	const loopS = (performance.now() - loop0) / 1000;
	await agent.close();
	const io1 = procIo();
	emit({
		...ident, ...timing(times), loop_s: loopS,
		write_bytes: ioDelta(io0, io1, "write_bytes"), cancelled_write_bytes: ioDelta(io0, io1, "cancelled_write_bytes"),
		wchar: ioDelta(io0, io1, "wchar"),
		disk_bytes_after_close: memoryDurability ? undefined : dirBytes(STORE),
		peak_rss_mb: hwmMb(), main_to_ready_ms: mainToReady,
		compactions: compactions || undefined,
	});
}

// Open the store, submit turn t, and time open -> the mock's first model request of turn t.
async function resumeOnce(sessionId, t) {
	let firstReq = null;
	const io0 = procIo();
	const t0 = performance.now();
	onFirstRequest = () => { firstReq = { at: performance.now(), io: procIo() }; };
	const agent = makeAgent();
	const session = agent.session(sessionId);
	await runTurn(session, t);
	await agent.close();
	if (!firstReq) throw new Error("resume: no model request seen");
	return { ms: firstReq.at - t0, at: firstReq.at, read_bytes: ioDelta(io0, firstReq.io, "read_bytes"), rchar: ioDelta(io0, firstReq.io, "rchar") };
}

async function modeResume() {
	if (memoryDurability) throw new Error("fx-mem keeps nothing across processes: no resume mode");
	compactions = 0;
	const { sessionId, turns } = JSON.parse(readFileSync(SESSION_FILE, "utf8"));
	const n = Number(args.turns ?? turns);
	const cold = await resumeOnce(sessionId, n);
	const warm = await resumeOnce(sessionId, n + 1);
	emit({
		...ident, turns: n,
		resume_ms: cold.ms, main_to_ready_ms: cold.at, resume_read_bytes: cold.read_bytes, resume_rchar: cold.rchar,
		resume_warm_ms: warm.ms, resume_warm_read_bytes: warm.read_bytes, resume_warm_rchar: warm.rchar,
		peak_rss_mb: hwmMb(),
		compactions: compactions || undefined,
	});
}

// A session exists only once its first prompt is stored (its id is null until then and opening one reads nothing),
// so each idle session runs one turn of W and is then held open. One warm-up session runs before the baseline so the
// native addon and engine code are not charged to the K sessions.
async function modeIdle() {
	const K = Number(process.env.BENCH_IDLE_K ?? 1000);
	const agent = makeAgent();
	await runTurn(agent.session(), 0);
	await settle();
	const rss0 = rssKb();
	const held = [];
	for (let i = 0; i < K; i++) {
		const s = agent.session();
		await runTurn(s, 0);
		held.push(s);
	}
	await settle();
	const rssK = rssKb();
	emit({ ...ident, turns: 1, idle_sessions: held.length, idle_kib_per_session: (rssK - rss0) / K, peak_rss_mb: hwmMb() });
	await agent.close();
}

// Cold start: process exec -> a session ready for prompt(). libfx loads its engine lazily at the first turn, so the
// first model request of turn 0 is reported too (main_to_first_request_ms, exec_to_first_request_ms).
async function modeStart() {
	if (existsSync(STORE)) throw new Error("start mode needs a fresh --work");
	const agent = makeAgent();
	const session = agent.session();
	const mainToReady = performance.now();
	const execToReady = execToMs();
	let first = null;
	onFirstRequest = () => { first = { main: performance.now(), exec: execToMs() }; };
	await runTurn(session, 0);
	await agent.close();
	emit({
		...ident, turns: 1, main_to_ready_ms: mainToReady, exec_to_ready_ms: execToReady,
		main_to_first_request_ms: first?.main, exec_to_first_request_ms: first?.exec,
	});
}

const modes = { run: modeRun, resume: modeResume, idle: modeIdle, start: modeStart };
if (!modes[MODE]) throw new Error("unknown mode " + MODE + " (fsync is run.sh wrapping run)");
await modes[MODE]();
