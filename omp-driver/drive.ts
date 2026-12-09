// omp-driver: workload W against Oh My Pi (@oh-my-pi/pi-coding-agent) through its SDK.
// One AgentSession per session, the default file-backed SessionManager (JSONL) or SessionManager.inMemory(),
// pi-ai's in-process mock provider (providers/mock) and a custom "read" tool that returns TOOL_OUTPUT.
// Modes: run | resume | idle | start (fsync = run under strace, done by run.sh). See README.md.
import { mkdirSync, readdirSync, existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
	ANSWER, COMPACT_SUMMARY, CONTEXT_WINDOW_TOKENS, TOOL, TOOL_INPUT, TOOL_OUTPUT, prompt, parseArgs, procIo, hwmMb, rssKb, dirBytes, timing, emit, sleep,
} from "./w.mjs";

const ARMS: Record<string, { backend: string; layout: string; guarantee: string }> = {
	"omp-mem": { backend: "memory", layout: "memory", guarantee: "none" },
	// Measured with strace (README): appends go to the page cache with write(2), never fsync'd: survives kill -9, not power loss.
	"omp-jsonl": { backend: "jsonl", layout: "session-jsonl", guarantee: "process" },
};

const args = parseArgs();
const arm = args.arm;
const mode = args.mode;
const turns = Number(args.turns ?? 1);
if (!ARMS[arm]) throw new Error("unknown arm " + arm);
if (!args.work) throw new Error("--work required");
const work = resolve(args.work);
const spec = ARMS[arm];
const persistent = spec.backend !== "memory";

// Keep everything omp writes under --work: its agent dir (agent.db, models.db, logs) and its config root
// (~/.omp: session owner locks, logs) both resolve from HOME / PI_CODING_AGENT_DIR, read lazily at import.
const home = join(work, "home");
const agentDir = join(work, "agent");
const cwd = join(work, "cwd");
const sessionsDir = join(work, "sessions");
for (const d of [home, agentDir, cwd]) mkdirSync(d, { recursive: true });
process.env.HOME = home;
process.env.PI_CODING_AGENT_DIR = agentDir;
for (const k of ["XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME", "XDG_CONFIG_HOME", "OMP_PROFILE", "PI_PROFILE", "PI_CONFIG_DIR"]) delete process.env[k];

const sdk = await import("@oh-my-pi/pi-coding-agent");
const { Settings } = await import("@oh-my-pi/pi-coding-agent/config/settings");
const { createMockModel, registerMockApi } = await import("@oh-my-pi/pi-ai/providers/mock");
const { getModelDbPath } = await import("@oh-my-pi/pi-utils/dirs");
const VERSION: string = JSON.parse(readFileSync(new URL("./node_modules/@oh-my-pi/pi-coding-agent/package.json", import.meta.url), "utf8")).version;

const msgBytesCache = new WeakMap<object, number>();
const toolsBytesCache = new WeakMap<object, number>();

function textOf(content: any): string {
	if (typeof content === "string") return content;
	if (Array.isArray(content)) {
		let s = "";
		for (const b of content) if (b?.type === "text" && typeof b.text === "string") s += b.text;
		return s;
	}
	return "";
}

function wireToolBytes(tools: any): number {
	if (!Array.isArray(tools) || !tools.length) return 0;
	const cached = toolsBytesCache.get(tools);
	if (cached !== undefined) return cached;
	const wire = tools.map((t: any) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
	const bytes = Buffer.byteLength(JSON.stringify(wire), "utf8");
	toolsBytesCache.set(tools, bytes);
	return bytes;
}

function wireMessageBytes(msg: any): number {
	if (msg && typeof msg === "object") {
		const cached = msgBytesCache.get(msg);
		if (cached !== undefined) return cached;
	}
	let bytes: number;
	if (msg?.role === "user") {
		bytes = Buffer.byteLength(JSON.stringify({ role: "user", content: msg.content }), "utf8");
	} else if (msg?.role === "assistant") {
		const content = Array.isArray(msg.content)
			? msg.content.map((b: any) => {
				if (b?.type === "toolCall") return { type: "tool_use", id: b.id, name: b.name, input: b.arguments };
				if (b?.type === "text") return { type: "text", text: b.text };
				return b;
			})
			: msg.content;
		bytes = Buffer.byteLength(JSON.stringify({ role: "assistant", content }), "utf8");
	} else if (msg?.role === "toolResult") {
		bytes = Buffer.byteLength(JSON.stringify({
			role: "user",
			content: [{ type: "tool_result", tool_use_id: msg.toolCallId, content: msg.content, ...(msg.isError ? { is_error: true } : {}) }],
		}), "utf8");
	} else {
		bytes = Buffer.byteLength(JSON.stringify(msg), "utf8");
	}
	if (msg && typeof msg === "object") msgBytesCache.set(msg, bytes);
	return bytes;
}

function requestBytes(m: any, ctx: any): number {
	let total = Buffer.byteLength(JSON.stringify({ model: m.id, max_tokens: m.maxTokens ?? 32_768, stream: true, messages: [] }), "utf8");
	const messages = ctx?.messages ?? [];
	for (let i = 0; i < messages.length; i++) total += wireMessageBytes(messages[i]);
	if (messages.length > 1) total += messages.length - 1;
	if (ctx?.systemPrompt) {
		const sys = Array.isArray(ctx.systemPrompt) ? ctx.systemPrompt.join("\n") : String(ctx.systemPrompt);
		total += Buffer.byteLength(JSON.stringify({ system: [{ type: "text", text: sys }] }), "utf8");
	}
	if (ctx?.tools?.length) total += wireToolBytes(ctx.tools) + 10;
	return total;
}

function isCompactionRequest(ctx: any, options?: any): boolean {
	const sys = Array.isArray(ctx?.systemPrompt) ? ctx.systemPrompt.join("\n") : String(ctx?.systemPrompt ?? "");
	if (sys.includes("Summarize user–AI coding-assistant conversations")) return true;
	if (options?.toolChoice === "none") return true;
	const last = ctx?.messages?.[ctx.messages.length - 1];
	if (last?.role === "user" && textOf(last.content).includes("Write a handoff document for another instance of yourself.")) return true;
	return false;
}

let curTurn = -1;
let onFirstRequest: (() => void) | undefined;
let modelCalls = 0;
let normalCalls = 0;
let compactions = 0;
const compactionTurns: number[] = [];
let overflows = 0;
let maxInputTokens = 0;
registerMockApi();
const model = createMockModel({
	id: "mock-model",
	contextWindow: CONTEXT_WINDOW_TOKENS,
	handler: (ctx: any, options?: any) => {
		modelCalls++;
		// MockModel records every call's context in model.calls (each with its own message array): drop it, or the
		// driver itself would hold O(N^2) memory.
		model.calls.length = 0;
		const inputTokens = Math.ceil(requestBytes(model, ctx) / 4);
		if (inputTokens > maxInputTokens) maxInputTokens = inputTokens;
		const compaction = isCompactionRequest(ctx, options);
		if (!compaction && onFirstRequest) {
			const f = onFirstRequest;
			onFirstRequest = undefined;
			f();
		}
		if (inputTokens > CONTEXT_WINDOW_TOKENS) {
			overflows++;
			return {
				stopReason: "error",
				errorMessage: "prompt is too long: " + inputTokens + " tokens > " + CONTEXT_WINDOW_TOKENS + " maximum",
				usage: { input: 0, output: 0 },
			};
		}
		if (compaction) {
			compactions++;
			compactionTurns.push(curTurn);
			return { content: [COMPACT_SUMMARY], usage: { input: inputTokens } };
		}
		normalCalls++;
		const last = ctx.messages[ctx.messages.length - 1];
		const id = "toolu_" + curTurn;
		if (last?.role === "toolResult") {
			if (last.toolCallId !== id) throw new Error("mock: tool result for " + last.toolCallId + ", expected " + id);
			return { content: [ANSWER], usage: { input: inputTokens } };
		}
		return { content: [{ type: "toolCall", id, name: TOOL, arguments: TOOL_INPUT }], usage: { input: inputTokens } };
	},
});

// ---- the read tool: a real tool registered with the harness, overriding the built-in read; never touches the filesystem.
let toolCalls = 0;
const readTool = {
	name: TOOL,
	label: "read",
	description: "Read a file from the workspace.",
	parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"], additionalProperties: false },
	approval: "read",
	loadMode: "essential",
	async execute(_id: string, _params: unknown) {
		toolCalls++;
		return { content: [{ type: "text", text: TOOL_OUTPUT }] };
	},
};

const settings = Settings.isolated({
	"compaction.supersedeReads": false,
	"compaction.dropUseless": false,
	"model.loopGuard.enabled": false,
	"model.toolCallLoopGuard.enabled": false,
});
let authStorage: any;
let modelRegistry: any;
async function prepare() {
	authStorage = await sdk.discoverAuthStorage(agentDir);
	authStorage.keys.setRuntime("mock", "mock");
	modelRegistry = new sdk.ModelRegistry(authStorage, join(agentDir, "models.yml"), { settings, cacheDbPath: getModelDbPath(agentDir) });
}

async function openSession(sessionManager: any) {
	const { session } = await sdk.createAgentSession({
		cwd,
		agentDir,
		model,
		authStorage,
		modelRegistry,
		settings,
		sessionManager,
		customTools: [readTool as any],
		toolNames: [TOOL],
		restrictToolNames: true,
		allowRestrictedCustomTools: true,
		enableMCP: false,
		enableLsp: false,
		disableExtensionDiscovery: true,
		skills: [],
		rules: [],
		contextFiles: [],
		noContextFiles: true,
		promptTemplates: [],
		slashCommands: [],
		autoTitle: false,
		hasUI: false,
		cacheWarming: "off",
	} as any);
	return session;
}
const newManager = () => (persistent ? sdk.SessionManager.create(cwd, sessionsDir) : sdk.SessionManager.inMemory(cwd));

function sessionFile(): string {
	if (!existsSync(sessionsDir)) throw new Error("no sessions dir under " + work);
	const files = readdirSync(sessionsDir).filter((f) => f.endsWith(".jsonl"));
	if (files.length !== 1) throw new Error("expected one session file, found " + files.length);
	return join(sessionsDir, files[0]);
}

async function runTurn(session: any, t: number) {
	curTurn = t;
	const before = toolCalls;
	const ok = await session.prompt(prompt(t));
	if (ok === false) throw new Error("prompt not admitted at turn " + t);
	const msgs = session.state.messages;
	const last = msgs[msgs.length - 1];
	const text = last?.role === "assistant" ? last.content.filter((c: any) => c.type === "text").map((c: any) => c.text).join("") : undefined;
	if (text !== ANSWER) throw new Error("turn " + t + ": final text mismatch: " + JSON.stringify(last).slice(0, 300));
	if (toolCalls !== before + 1) throw new Error("turn " + t + ": read tool ran " + (toolCalls - before) + " times");
}

const ident = { harness: "omp", version: VERSION, arm, backend: spec.backend, layout: spec.layout, guarantee: spec.guarantee, mode: args["report-mode"] ?? mode, turns };
const r6 = (ms: number) => Math.round(ms * 1000) / 1000;
const execToReady = () => (process.env.BENCH_T0_NS ? Number(BigInt(Date.now()) * 1000000n - BigInt(process.env.BENCH_T0_NS)) / 1e6 : undefined);

async function settle() {
	for (let i = 0; i < 3; i++) {
		await new Promise((r) => setImmediate(r));
		Bun.gc(true);
	}
	await sleep(50);
	Bun.gc(true);
}

const killAfter = process.env.OMP_DRIVER_KILL9_AFTER_TURNS ? Number(process.env.OMP_DRIVER_KILL9_AFTER_TURNS) : undefined;
if (mode === "run" || mode === "fsync") {
	await prepare();
	const io0 = procIo();
	const session = await openSession(newManager());
	const mainToReady = performance.now();
	const times: number[] = [];
	const loop0 = performance.now();
	for (let t = 0; t < turns; t++) {
		const s = performance.now();
		await runTurn(session, t);
		times.push(performance.now() - s);
		// Test hook for the guarantee check (README): SIGKILL right after turn t is acknowledged.
		if (killAfter === t + 1) process.kill(process.pid, "SIGKILL");
	}
	const loopS = (performance.now() - loop0) / 1000;
	await session.dispose();
	const io1 = procIo();
	if (normalCalls !== 2 * turns) throw new Error("model calls " + normalCalls + " != " + 2 * turns);
	emit({
		...ident,
		...timing(times),
		loop_s: loopS,
		write_bytes: io1.write_bytes - io0.write_bytes,
		cancelled_write_bytes: io1.cancelled_write_bytes - io0.cancelled_write_bytes,
		wchar: io1.wchar - io0.wchar,
		disk_bytes_after_close: persistent ? dirBytes(sessionsDir) : undefined,
		peak_rss_mb: hwmMb(),
		main_to_ready_ms: mainToReady,
		model_calls: modelCalls,
		compactions,
		compaction_turns: compactionTurns,
		overflows,
		max_input_tokens: maxInputTokens,
	});
	await authStorage.close?.();
	process.exit(0);
} else if (mode === "resume") {
	if (!persistent) throw new Error("resume needs a persistent arm");
	const file = sessionFile();
	await prepare();
	async function resumeOnce(t: number) {
		let firstAt = 0;
		let ioFirst: any;
		const io0 = procIo();
		const t0 = performance.now();
		onFirstRequest = () => {
			firstAt = performance.now();
			ioFirst = procIo();
		};
		const manager = await sdk.SessionManager.open(file, sessionsDir);
		const session = await openSession(manager);
		const nBefore = session.state.messages.length;
		const hasCompaction = session.state.messages.some((m: any) => m.role === "compactionSummary");
		await runTurn(session, t);
		if (!firstAt) throw new Error("mock never saw turn " + t);
		await session.dispose();
		return { ms: firstAt - t0, ready: firstAt, read: ioFirst.read_bytes - io0.read_bytes, rchar: ioFirst.rchar - io0.rchar, nBefore, hasCompaction };
	}
	const cold = await resumeOnce(turns);
	const warm = await resumeOnce(turns + 1);
	if (cold.hasCompaction ? cold.nBefore === 0 : cold.nBefore < 4 * turns) throw new Error("resumed only " + cold.nBefore + " messages for " + turns + " turns");
	emit({
		...ident,
		resume_ms: cold.ms,
		main_to_ready_ms: cold.ready,
		resume_read_bytes: cold.read,
		resume_rchar: cold.rchar,
		resume_warm_ms: warm.ms,
		resume_warm_read_bytes: warm.read,
		resume_warm_rchar: warm.rchar,
		peak_rss_mb: hwmMb(),
	});
	await authStorage.close?.();
	process.exit(0);
} else if (mode === "idle") {
	const K = Number(process.env.BENCH_IDLE_K ?? 1000);
	await prepare();
	// One warm-up session (created and disposed) so one-time lazy module/state init is not charged to the K sessions.
	await (await openSession(newManager())).dispose();
	await settle();
	const rss0 = rssKb();
	const held: any[] = [];
	for (let i = 0; i < K; i++) held.push(await openSession(newManager()));
	await settle();
	const rssK = rssKb();
	emit({ ...ident, idle_k: K, idle_kib_per_session: (rssK - rss0) / K, peak_rss_mb: hwmMb() });
	process.exit(0);
} else if (mode === "start") {
	await prepare();
	const session = await openSession(newManager());
	const ready = performance.now();
	const e2r = execToReady();
	emit({ ...ident, main_to_ready_ms: ready, exec_to_ready_ms: e2r });
	await session.dispose();
	process.exit(0);
} else {
	throw new Error("unknown mode " + mode);
}
