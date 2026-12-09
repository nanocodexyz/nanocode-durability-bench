// pi-durable on a Durable Object: pi-durable over openDurableObjectSqliteStorage(ctx.storage) (arm pi-do) or MemoryStorage
// in the same object (arm pi-do-mem), Workload W or Workload T from pi-common.mjs. One HTTP request per turn reaches the object.
import { DurableObject } from "cloudflare:workers";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { Harness, MemoryStorage } from "@earendil-works/pi-durable";
import { openDurableObjectSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/cloudflare";
import { workload } from "./pi-common.mjs";
import { verifyRetentionT } from "./workload-t.mjs";
import { metered, observe, route, serve } from "./do-meter.mjs";

const context = BACKGROUND_CONTEXT;

export class Obj extends DurableObject {
	constructor(ctx, env) {
		super(ctx, env);
		this.meter = metered(ctx.storage);
		this.retention = null;
		this.verifyNextTurn = 0;
		this.storageErr = null;
	}
	fetch(request) {
		return serve(this, request);
	}
	async open(config) {
		this.config = config;
		this.workloadKind = config.workload ?? "W";
		this.meter.count(config.count_bytes === true);
		this.meter.enforce(config.enforce_2mib === true);
		this.retention = null;
		this.verifyNextTurn = 0;
		this.storageErr = null;

		const observer = config.observer ?? null;
		const onToolExec = observer ? (rec) => observe(observer + "/tool", rec) : null;
		const crashAt = config.crash_at
			? {
				turn: config.crash_at.turn,
				round: config.crash_at.round,
				onCrashPoint: async (info) => {
					if (observer) await observe(observer + "/crash_point", info);
				},
			}
			: null;

		const onReport = (report) => {
			if (report?.kind === "storage_failed" && report.error) {
				this.storageErr = report.error;
			}
		};

		this.w = workload(this.workloadKind, { onToolExec, crashAt, onReport, serializeBody: config.serialize_body });
		const probe = config.probe;
		let expectedTurns = Number(config.expected_turns ?? 0);
		const pending = [];
		let firstFired = false;

		this.w.mock.onRequest = (ctx) => {
			if (probe && !firstFired) {
				firstFired = true;
				pending.push(fetch(probe, { method: "POST", body: "first" }).then((r) => r.arrayBuffer()));
				if (this.workloadKind === "T" && expectedTurns > 0) {
					this.retention = verifyRetentionT(JSON.stringify(ctx.messages), expectedTurns);
					expectedTurns = 0;
				}
			} else if (this.workloadKind === "T" && this.verifyNextTurn > 0) {
				const exp = this.verifyNextTurn;
				this.verifyNextTurn = 0;
				this.retention = verifyRetentionT(JSON.stringify(ctx.messages), exp);
			}
		};

		this.flush = async () => { while (pending.length) await pending.shift(); };
		const storage = config.store === "mem" ? new MemoryStorage() : await openDurableObjectSqliteStorage(this.meter.store);
		this.harness = await Harness.open(storage, this.w.options, context);
		this.root = await this.harness.root(context, { agent: this.w.agent });
		if (config.resume) this.harness.resume();
		return { ...this.meter.take(), ...this.meter.limits() };
	}
	async turn(body) {
		if (body.verify_retention_turns > 0) this.verifyNextTurn = Number(body.verify_retention_turns);
		let res;
		try {
			res = await this.w.turn(this.root, body.at, context);
		} catch (err) {
			const e2 = this.meter.lastError() ?? this.storageErr ?? err;
			throw e2;
		}
		if (this.meter.lastError()) throw this.meter.lastError();
		await this.flush();
		const retention = this.retention;
		this.retention = null;
		this.w.mock.takeToolExecMs();
		return {
			at: body.at,
			serialize_ms: res?.serialize_ms,
			serialized_bytes: res?.serialized_bytes,
			...(retention ? { retention } : {}),
			...this.meter.take(),
			...this.meter.limits(),
		};
	}
	async waitIdle() {
		try {
			await this.root.waitForIdle(context);
		} catch (err) {
			const e2 = this.meter.lastError() ?? this.storageErr ?? err;
			throw e2;
		}
		if (this.meter.lastError()) throw this.meter.lastError();
		await this.flush();
		const retention = this.retention;
		this.retention = null;
		return { idle: true, ...(retention ? { retention } : {}), ...this.meter.take(), ...this.meter.limits() };
	}
	async idle(body) {
		// K idle conversations in this object, besides the root.
		const held = (this.held ??= []);
		for (let i = 0; i < body.k; i++) held.push(await this.harness.createConversation({ ownership: { kind: "ownerless" }, agent: this.w.agent }, context));
		return { held: held.length, ...this.meter.take(), ...this.meter.limits() };
	}
	async stats() {
		return {
			database_size: this.meter.size(),
			rows: this.meter.tables(),
			model_requests: this.w.mock.requests,
			compactions: this.w.mock.compactions,
			compaction_turns: this.w.mock.compactionTurns,
			overflows: this.w.mock.overflows,
			max_input_tokens: this.w.mock.maxInputTokens,
			...this.meter.take(),
			...this.meter.limits(),
		};
	}
}

export default { fetch: route };
