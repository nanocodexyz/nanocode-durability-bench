import { createModels } from "@earendil-works/pi-ai/models";
import { createAssistantMessageEventStream, createProvider, fauxProvider } from "@earendil-works/pi-ai";
import { createRegistry, defineExtension, defineTool } from "@earendil-works/pi-durable";
import { int, obj, opt, str } from "@earendil-works/pi-schema";
import { ANSWER, COMPACT_SUMMARY, CONTEXT_WINDOW_TOKENS, TOOL, TOOL_INPUT, TOOL_OUTPUT, heteroToolOutput, prompt, turnOf } from "./w.mjs";
import { CALLS_PER_ROUND, ROUNDS_PER_TURN, answerTextT, promptTextT, toolOutputT, toolSpecT } from "./workload-t.mjs";

const LOSSLESS_LIMITS = { maxBytes: 16 * 1024 * 1024, maxLines: 1_000_000 };
const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
const ZERO_USAGE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: ZERO_COST };
const msgBytesCache = new WeakMap();
const toolsBytesCache = new WeakMap();

export function makeUsage(input, output = 64) {
	return { input, output, cacheRead: 0, cacheWrite: 0, totalTokens: input + output, cost: ZERO_COST };
}

function wireToolBytes(tools) {
	if (!Array.isArray(tools) || !tools.length) return 0;
	const cached = toolsBytesCache.get(tools);
	if (cached !== undefined) return cached;
	const wire = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
	const bytes = Buffer.byteLength(JSON.stringify(wire), "utf8");
	toolsBytesCache.set(tools, bytes);
	return bytes;
}

function wireMessageBytes(msg) {
	if (msg && typeof msg === "object") {
		const cached = msgBytesCache.get(msg);
		if (cached !== undefined) return cached;
	}
	let bytes;
	if (msg?.role === "system") {
		const text = messageText(msg);
		bytes = text ? Buffer.byteLength(JSON.stringify({ type: "text", text }), "utf8") : 0;
		if (msg.toolsAdded?.length) bytes += wireToolBytes(msg.toolsAdded) + 10;
	} else if (msg?.role === "user") {
		bytes = Buffer.byteLength(JSON.stringify({ role: "user", content: msg.content }), "utf8");
	} else if (msg?.role === "assistant") {
		const content = Array.isArray(msg.content)
			? msg.content.map((b) => {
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

export function requestBytes(model, ctx) {
	let total = Buffer.byteLength(JSON.stringify({ model: model.id, max_tokens: model.maxTokens ?? 64_000, stream: true, messages: [] }), "utf8");
	const messages = ctx?.messages ?? [];
	let convCount = 0;
	for (let i = 0; i < messages.length; i++) {
		const m = messages[i];
		total += wireMessageBytes(m);
		if (m?.role !== "system") convCount++;
	}
	if (convCount > 1) total += convCount - 1;
	if (ctx?.systemPrompt) {
		const sys = Array.isArray(ctx.systemPrompt) ? ctx.systemPrompt.join("\n") : String(ctx.systemPrompt);
		total += Buffer.byteLength(JSON.stringify({ system: [{ type: "text", text: sys }] }), "utf8");
	}
	if (ctx?.tools?.length) total += wireToolBytes(ctx.tools) + 10;
	return total;
}

export function isCompactionRequest(ctx) {
	const first = ctx?.messages?.[0];
	return first?.role === "system" && messageText(first).includes("context summarization assistant");
}

export function overflowErrorMessage(m, inputTokens) {
	return {
		role: "assistant",
		content: [],
		api: m.api,
		provider: m.provider,
		model: m.id,
		usage: ZERO_USAGE,
		stopReason: "error",
		errorMessage: "prompt is too long: " + inputTokens + " tokens > " + CONTEXT_WINDOW_TOKENS + " maximum",
		timestamp: Date.now(),
	};
}

function messageText(msg) {
	if (!msg) return "";
	if (typeof msg.content === "string") return msg.content;
	if (Array.isArray(msg.content)) {
		for (const b of msg.content) {
			if (b && b.type === "text" && typeof b.text === "string") return b.text;
		}
	}
	return "";
}

function inferTurnRoundT(messages) {
	for (let i = messages.length - 1; i >= 0; i--) {
		const m = messages[i];
		if (m?.role === "toolResult") {
			const match = /^toolu_wt_(\d+)_(\d+)_/.exec(m.toolCallId ?? "");
			if (match) return { turn: Number(match[1]), round: Number(match[2]) + 1 };
		}
		if (m?.role === "user") {
			const match = /^Turn (\d+):/.exec(messageText(m));
			if (match) return { turn: Number(match[1]), round: 0 };
		}
	}
	return { turn: 0, round: 0 };
}

export function workload(kind = "W", opts = {}) {
	if (kind && typeof kind === "object") {
		opts = kind;
		kind = opts.workload ?? "W";
	}
	const wl = String(kind).toUpperCase();
	const isT = wl === "T";
	const isH = wl === "H";
	const serializeBody = opts.serializeBody !== undefined
		? Boolean(opts.serializeBody)
		: (typeof process !== "undefined" && process.env?.PI_SERIALIZE_BODY !== undefined
			? process.env.PI_SERIALIZE_BODY !== "0"
			: true);
	const faux = fauxProvider({ models: [{ id: isT ? "wt" : "w", contextWindow: CONTEXT_WINDOW_TOKENS, maxTokens: 64_000 }] });
	const model = faux.models[0];
	const ids = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");
	const mock = {
		requests: 0,
		normalRequests: 0,
		compactions: 0,
		compactionTurns: [],
		overflows: 0,
		maxInputTokens: 0,
		currentTurn: 0,
		onRequest: null,
		takeToolExecMs: () => 0,
		serializeBody,
		serializeMs: 0,
		serializedBytes: 0,
	};

	const stream = (m, ctx) => {
		const n = ++mock.requests;
		const inputTokens = Math.ceil(requestBytes(m, ctx) / 4);
		if (inputTokens > mock.maxInputTokens) mock.maxInputTokens = inputTokens;
		const compact = isCompactionRequest(ctx);
		if (serializeBody) {
			const s0 = performance.now();
			const body = JSON.stringify({ model: m.id, messages: ctx.messages });
			mock.serializeMs += performance.now() - s0;
			mock.serializedBytes += body.length;
		}
		const out = createAssistantMessageEventStream();
		const turnRound = !compact && isT ? inferTurnRoundT(ctx.messages) : { turn: null, round: null };
		if (!compact) mock.onRequest?.(ctx, turnRound);
		if (inputTokens > CONTEXT_WINDOW_TOKENS) {
			mock.overflows++;
			const message = overflowErrorMessage(m, inputTokens);
			queueMicrotask(() => {
				out.push({ type: "error", reason: "error", error: message });
				out.end(message);
			});
			return out;
		}
		const usage = makeUsage(inputTokens);
		if (compact) {
			mock.compactions++;
			mock.compactionTurns.push(mock.currentTurn);
			const block = { type: "text", text: COMPACT_SUMMARY };
			const message = { role: "assistant", content: [block], api: m.api, provider: m.provider, model: m.id, usage, stopReason: "stop", timestamp: Date.now() };
			queueMicrotask(() => {
				const partial = { ...message, content: [] };
				out.push({ type: "start", partial });
				out.push({ type: "text_start", contentIndex: 0, partial });
				out.push({ type: "text_delta", contentIndex: 0, delta: COMPACT_SUMMARY, partial });
				out.push({ type: "text_end", contentIndex: 0, content: COMPACT_SUMMARY, partial: message });
				out.push({ type: "done", reason: "stop", message });
				out.end(message);
			});
			return out;
		}
		mock.normalRequests++;
		if (!isT) {
			const last = ctx.messages[ctx.messages.length - 1];
			const toolTurn = last?.role !== "toolResult";
			const turnNum = isH && toolTurn ? Math.max(0, turnOf(messageText(last))) : 0;
			const toolInput = isH ? { path: "docs/batch-" + turnNum + ".log" } : TOOL_INPUT;
			const block = toolTurn ? { type: "toolCall", id: "toolu_" + ids + "_" + n, name: TOOL, arguments: toolInput } : { type: "text", text: ANSWER };
			const message = { role: "assistant", content: [block], api: m.api, provider: m.provider, model: m.id, usage, stopReason: toolTurn ? "toolUse" : "stop", timestamp: Date.now() };
			queueMicrotask(() => {
				const partial = { ...message, content: [] };
				out.push({ type: "start", partial });
				if (toolTurn) {
					out.push({ type: "toolcall_start", contentIndex: 0, partial });
					out.push({ type: "toolcall_delta", contentIndex: 0, delta: JSON.stringify(toolInput), partial });
					out.push({ type: "toolcall_end", contentIndex: 0, toolCall: block, partial: message });
				} else {
					out.push({ type: "text_start", contentIndex: 0, partial });
					out.push({ type: "text_delta", contentIndex: 0, delta: ANSWER, partial });
					out.push({ type: "text_end", contentIndex: 0, content: ANSWER, partial: message });
				}
				out.push({ type: "done", reason: message.stopReason, message });
				out.end(message);
			});
			return out;
		}

		// Workload T: 3 sequential rounds x 8 parallel tool calls = 24 tool calls/turn (4 model requests/turn).
		const { turn, round } = turnRound;
		if (opts.crashAt && turn === opts.crashAt.turn && round === opts.crashAt.round) {
			Promise.resolve(opts.crashAt.onCrashPoint?.({ turn, round })).catch(() => {});
			return out;
		}

		if (round < ROUNDS_PER_TURN) {
			const blocks = [];
			for (let c = 0; c < CALLS_PER_ROUND; c++) {
				const spec = toolSpecT(turn, round, c);
				const args = { ...spec.input, wt_turn: turn, wt_round: round, wt_call: c };
				blocks.push({
					type: "toolCall",
					id: "toolu_wt_" + turn + "_" + round + "_" + c,
					name: spec.name,
					arguments: args,
				});
			}
			const message = { role: "assistant", content: blocks, api: m.api, provider: m.provider, model: m.id, usage, stopReason: "toolUse", timestamp: Date.now() };
			queueMicrotask(() => {
				const partial = { ...message, content: [] };
				out.push({ type: "start", partial });
				for (let i = 0; i < blocks.length; i++) {
					const b = blocks[i];
					out.push({ type: "toolcall_start", contentIndex: i, partial });
					out.push({ type: "toolcall_delta", contentIndex: i, delta: JSON.stringify(b.arguments), partial });
					out.push({ type: "toolcall_end", contentIndex: i, toolCall: b, partial: message });
				}
				out.push({ type: "done", reason: "toolUse", message });
				out.end(message);
			});
			return out;
		}

		const ans = answerTextT(turn);
		const block = { type: "text", text: ans };
		const message = { role: "assistant", content: [block], api: m.api, provider: m.provider, model: m.id, usage, stopReason: "stop", timestamp: Date.now() };
		queueMicrotask(() => {
			const partial = { ...message, content: [] };
			out.push({ type: "start", partial });
			out.push({ type: "text_start", contentIndex: 0, partial });
			out.push({ type: "text_delta", contentIndex: 0, delta: ans, partial });
			out.push({ type: "text_end", contentIndex: 0, content: ans, partial: message });
			out.push({ type: "done", reason: "stop", message });
			out.end(message);
		});
		return out;
	};

	const provider = createProvider({
		id: model.provider,
		auth: { apiKey: { name: "Mock", resolve: async () => ({ auth: {} }) } },
		models: faux.models,
		api: { stream, streamSimple: stream },
	});

	let toolsList;
	if (!isT) {
		const read = defineTool({
			name: TOOL,
			description: "Read a document",
			parameters: obj({ path: str() }),
			replay: "safe",
			execute: async (args) => {
				if (!isH) return { output: [{ type: "text", text: TOOL_OUTPUT }] };
				const m = /^docs\/batch-(\d+)\.log$/.exec(args?.path ?? "");
				const t = m ? Number(m[1]) : 0;
				return { output: [{ type: "text", text: heteroToolOutput(t) }] };
			},
		});
		toolsList = [read];
	} else {
		let toolSpans = new Map();
		mock.takeToolExecMs = () => {
			let sum = 0;
			for (const intervals of toolSpans.values()) {
				if (!intervals.length) continue;
				intervals.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
				let [curS, curE] = intervals[0];
				for (let i = 1; i < intervals.length; i++) {
					const [s, e] = intervals[i];
					if (s <= curE) {
						if (e > curE) curE = e;
					} else {
						sum += Math.max(0, curE - curS);
						curS = s;
						curE = e;
					}
				}
				sum += Math.max(0, curE - curS);
			}
			toolSpans = new Map();
			return sum;
		};
		const execT = (name, effect) => async (args) => {
			const t = args.wt_turn;
			const r = args.wt_round;
			const c = args.wt_call;
			const cid = "toolu_wt_" + t + "_" + r + "_" + c;
			if (opts.onToolExec) {
				await opts.onToolExec({
					call_id: cid,
					name,
					effect,
					turn: t,
					round: r,
					call: c,
				});
			}
			const ts0 = performance.now();
			const text = opts.toolExec ? await opts.toolExec(t, r, c, cid) : toolOutputT(t, r, c);
			const ts1 = performance.now();
			const key = t + ":" + r;
			let arr = toolSpans.get(key);
			if (!arr) { arr = []; toolSpans.set(key, arr); }
			arr.push([ts0, Math.max(ts0, ts1)]);
			return { output: [{ type: "text", text }] };
		};
		toolsList = [
			defineTool({
				name: "read",
				description: "Read a source file",
				parameters: obj({ path: str(), offset: opt(int()), wt_turn: int(), wt_round: int(), wt_call: int() }),
				replay: "safe",
				outputLimits: LOSSLESS_LIMITS,
				execute: execT("read", "none"),
			}),
			defineTool({
				name: "grep",
				description: "Search source files or logs",
				parameters: obj({ pattern: str(), path: str(), wt_turn: int(), wt_round: int(), wt_call: int() }),
				replay: "safe",
				outputLimits: LOSSLESS_LIMITS,
				execute: execT("grep", "none"),
			}),
			defineTool({
				name: "edit",
				description: "Apply a patch to a file",
				parameters: obj({ path: str(), patch: str(), wt_turn: int(), wt_round: int(), wt_call: int() }),
				replay: "unsafe",
				outputLimits: LOSSLESS_LIMITS,
				execute: execT("edit", "external"),
			}),
			defineTool({
				name: "bash",
				description: "Run a shell command",
				parameters: obj({ cmd: str(), wt_turn: int(), wt_round: int(), wt_call: int() }),
				replay: "unsafe",
				outputLimits: LOSSLESS_LIMITS,
				execute: execT("bash", "external"),
			}),
		];
	}

	const Tools = defineExtension({ name: isT ? "wt" : "w", tools: toolsList });
	const registry = createRegistry();
	registry.install(Tools);
	const models = createModels();
	models.setProvider(provider);
	const options = {
		models,
		registry,
		...(isT ? { settings: { toolExecution: "parallel" } } : {}),
		...(opts.onReport ? { onReport: opts.onReport } : {}),
	};
	const agent = { model: { provider: model.provider, modelId: model.id }, extensions: [Tools] };

	const expectedRequests = isT ? ROUNDS_PER_TURN + 1 : 2;
	const turn = async (root, t, context) => {
		mock.currentTurn = t;
		const before = mock.normalRequests;
		const serBefore = mock.serializeMs;
		const bytesBefore = mock.serializedBytes;
		const submission = await root.submit({ type: "input", content: isT ? promptTextT(t) : prompt(t), requestId: "turn-" + t }, context);
		const settled = await submission.wait(context);
		if (settled.status !== "done") throw new Error("turn " + t + ": " + JSON.stringify(settled).slice(0, 400));
		if (mock.normalRequests - before !== expectedRequests) throw new Error("turn " + t + ": " + (mock.normalRequests - before) + " model requests, want " + expectedRequests);
		return { serialize_ms: mock.serializeMs - serBefore, serialized_bytes: mock.serializedBytes - bytesBefore };
	};
	return { mock, options, agent, turn };
}
