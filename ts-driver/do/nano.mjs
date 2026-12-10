// Workload W, W-compact, and Workload T on a SQLite-backed Durable Object (ts-do-gatelog) OR a genuine no-persistence
// in-memory GateShard baseline (ts-do-mem, config.memory = true): nanocode-ts AgentRuntime with gate_log: true,
// HostOptions.resume, code_mode: false, nanocode_wasm_gates.wasm, Claude backend, and direct host tools.
import { DurableObject } from "cloudflare:workers";
import * as AgentRuntime from "nanocode-dist/AgentRuntime.js";
import * as Blobs from "nanocode-dist/cloudflare/internal/Blobs.js";
import * as Checkpoints from "nanocode-dist/cloudflare/internal/Checkpoints.js";
import * as Sql from "nanocode-dist/cloudflare/Sql.js";
import wasm from "./nanocode_wasm.wasm";
import resumeWasm from "./nanocode_resume.wasm";
import { MODEL, mockStats, parseRoundT, resetMockStats, respond, respondT } from "../common/claude-mock.mjs";
import { createMemBlobs, createMemShard, noopSqlHost } from "../common/mem-shard.mjs";
import { TOOLS_T, promptText, toolOutput } from "../common/workload.mjs";
import { promptTextT, toolOutputT, verifyRetentionBytesT } from "../common/workload-t.mjs";
import { metered, observe, route, serve } from "./meter.mjs";

const SCOPE = "s";
const SESSION = "5e55104e-0800-4320-8000-00000000c0de";
const READ_TOOL = { description: "Read a document", effect: "none", name: "read", parameters: { properties: { path: { type: "string" } }, type: "object" } };
const sqlBacked = (storage) => {
	try {
		return storage?.sql !== undefined && typeof storage.sql.databaseSize === "number";
	} catch {
		return false;
	}
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ZERO_METRICS = { statements: 0, write_statements: 0, bytes_bound: 0, bytes_read: 0, max_single_value_bytes: 0, max_row_bound_bytes: 0, max_statement_bound_bytes: 0, do_2mib_violations: 0, tables: {}, rows_read: 0, rows_written: 0 };

export class Obj extends DurableObject {
	constructor(ctx, env) {
		super(ctx, env);
		// An inMemory Durable Object still has ctx.storage.sql, which throws on first use: meter only SQLite-backed ones.
		this.meter = sqlBacked(ctx.storage) ? metered(ctx.storage) : null;
		this.memory = false;
		this.state = { turn: 0, requests: 0, probe: null, workload: "W", expectedTurns: 0, verifyNextTurn: 0, retention: null, observer: null, crashAt: null, toolSpans: new Map() };
	}
	fetch(request) {
		return serve(this, request);
	}
	async open(config) {
		this.config = config;
		this.memory = config.memory === true;
		const isT = config.workload === "T";
		if (!this.memory && this.meter) {
			this.meter.count(config.count_bytes);
			this.meter.enforce(config.enforce_2mib === true);
		}
		resetMockStats();
		const state = this.state;
		state.requests = 0;
		state.workload = config.workload ?? "W";
		state.probe = config.probe ?? null;
		state.expectedTurns = Number(config.expected_turns ?? 0);
		state.verifyNextTurn = 0;
		state.retention = null;
		state.observer = config.observer ?? null;
		state.crashAt = config.crash_at ?? null;

		const dispatch = async (request) => {
			const bytes = request.body instanceof Uint8Array ? request.body : new Uint8Array(await new Response(request.body).arrayBuffer());
			state.requests++;
			if (state.probe) {
				const probe = state.probe;
				state.probe = null;
				await observe(probe, { type: "first" });
				if (isT && state.expectedTurns > 0) {
					const exp = state.expectedTurns;
					state.expectedTurns = 0;
					state.retention = verifyRetentionBytesT(bytes, exp);
				}
			} else if (isT && state.verifyNextTurn > 0) {
				const exp = state.verifyNextTurn;
				state.verifyNextTurn = 0;
				state.retention = verifyRetentionBytesT(bytes, exp);
			}
			if (isT) {
				const parsed = parseRoundT(bytes);
				if (state.crashAt && parsed.turn === state.crashAt.turn && parsed.round === state.crashAt.round) {
					if (state.observer) await observe(state.observer + "/crash_point", parsed);
					return new Promise(() => {});
				}
				return respondT(bytes, parsed);
			}
			return respond(bytes);
		};
		const call = async (name, input, _signal, ctx) => {
			if (!isT) return toolOutput();
			const t = input?.wt_turn ?? 0;
			const r = input?.wt_round ?? 0;
			const c = input?.wt_call ?? 0;
			if (state.observer) {
				await observe(state.observer + "/tool", {
					call_id: ctx?.call_id ?? ("toolu_wt_" + t + "_" + r + "_" + c),
					name,
					effect: name === "edit" || name === "bash" ? "external" : "none",
					turn: t,
					round: r,
					call: c,
				});
			}
			return toolOutputT(t, r, c);
		};
		if (this.memory) {
			// Genuine no-persistence in-memory baseline: pure RAM GateShard, zero SQLite / ctx.storage calls.
			const memShard = createMemShard();
			this.runtime = await AgentRuntime.instantiate(wasm, noopSqlHost(), {
				blobs: createMemBlobs(Sql.valueLimitBytes),
				gate_log: true,
				gate_shard: { namespace: { getByName: () => memShard }, shards: 1 },
				live() {},
				log_restarts: 4,
				log_retained_turns: 8,
				memory_budget: Sql.valueLimitBytes,
				published() {},
				resume: false,
				wake() {},
			});
		} else {
			const store = this.meter.store;
			this.runtime = await AgentRuntime.instantiate(wasm, Checkpoints.create(store, { valueLimit: Sql.valueLimitBytes }), {
				blobs: Blobs.create(store, { partBytes: Sql.valueLimitBytes }),
				gate_log: true,
				...(config.snapshots ? { gate_snapshots: true } : {}),
				live() {},
				log_restarts: 4,
				log_retained_turns: 8,
				memory_budget: Sql.valueLimitBytes,
				published() {},
				resume: true,
				resume_module: resumeWasm,
				wake() {},
			});
		}
		await this.runtime.open(
			{
				claude_orchestration: "direct",
				code_mode: false,
				endpoint: "https://api.anthropic.com/v1/messages",
				model: MODEL,
				provider: "claude",
				scope: SCOPE,
				session_id: SESSION,
				subscription: false,
				tools: isT ? TOOLS_T : [READ_TOOL],
			},
			{ dispatch, tools: { call } },
		);
		const metrics = this.memory || !this.meter ? ZERO_METRICS : { ...this.meter.take(), ...this.meter.limits() };
		return { ...metrics, wasm_bytes: this.runtime.memoryBytes };
	}
	async turn(body) {
		if (!this.runtime) throw new Error("not open");
		const at = body.at;
		const isT = this.state.workload === "T";
		this.state.turn = at;
		if (body.verify_retention_turns > 0) this.state.verifyNextTurn = Number(body.verify_retention_turns);
		const before = this.state.requests;
		const id = "turn-" + at;
		const runtime = this.runtime;
		let pendingBefore = 0;
		if (body.resume_existing) {
			pendingBefore = (await runtime.pending(SCOPE)).length;
			if (pendingBefore === 0) {
				const metrics = this.memory || !this.meter ? ZERO_METRICS : { ...this.meter.take(), ...this.meter.limits() };
				return { at, skipped_lost_turn: true, pending_before: 0, requests: 0, wasm_bytes: runtime.memoryBytes, ...metrics };
			}
		} else {
			await runtime.submit(SCOPE, { metadata: {}, prompt: isT ? promptTextT(at) : promptText(at), request_id: id });
		}
		for (;;) {
			const next = (await runtime.pending(SCOPE))[0];
			if (!next) break;
			const driven = await runtime.drive(next.report.request_id);
			if (driven.waiting) await sleep(1);
		}
		if (this.meter?.lastError()) throw this.meter.lastError();
		const report = (await runtime.turn(SCOPE, id))?.report;
		if (report?.status !== "completed") throw new Error("turn " + at + " ended " + JSON.stringify(report));
		const metrics = this.memory || !this.meter ? ZERO_METRICS : { ...this.meter.take(), ...this.meter.limits() };
		const retention = this.state.retention;
		this.state.retention = null;
		return { at, pending_before: pendingBefore, requests: this.state.requests - before, wasm_bytes: runtime.memoryBytes, ...(retention ? { retention } : {}), ...metrics };
	}
	async idle() {
		if (!this.runtime) throw new Error("not open");
		const runtime = this.runtime;
		if (this.config?.snapshots) await runtime.snapshot({ gates: 96 });
		this.runtime = null;
		await runtime.dispose();
		return this.meter.take();
	}
	async compact() {
		if (!this.runtime) throw new Error("not open");
		const before = this.state.requests;
		const res = await this.runtime.compact();
		if (!res?.compacted) throw new Error("compact did not complete: " + JSON.stringify(res));
		const metrics = this.memory || !this.meter ? ZERO_METRICS : { ...this.meter.take(), ...this.meter.limits() };
		return { compacted: true, requests: this.state.requests - before, wasm_bytes: this.runtime.memoryBytes, ...metrics };
	}
	async stats() {
		const mock = { ...mockStats(), model_requests: this.state.requests };
		if (this.memory || !this.meter) {
			return { database_size: 0, rows: {}, ...ZERO_METRICS, ...mock };
		}
		const now = this.meter.take();
		return { database_size: this.meter.size(), rows: this.meter.tables(), ...now, ...this.meter.limits(), ...mock };
	}
}

export default { fetch: route };
