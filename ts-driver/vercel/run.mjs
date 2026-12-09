// ts-driver Vercel arms:
// - ts-vercel-mem: TRUE GateLog in-memory baseline (nanocode_wasm_gates.wasm + AgentRuntime + pure in-memory GateShard;
//   ZERO durable-harness, ZERO world-local, ZERO Journal serialization, ZERO disk/tmpfs writes!).
// - ts-vercel-gatelog / ts-vercel-journal: nanocode-ts Vercel host (Harness.create + durableAgent + @workflow/world-local).
// node vercel/run.mjs --arm ts-vercel-gatelog|ts-vercel-journal|ts-vercel-mem --mode run|resume|fsync|idle|start --turns N --work DIR
//   [--workload W|compact] [--compact-every 200]
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createMemBlobs, createMemShard, noopSqlHost } from "../common/mem-shard.mjs";
import { COMPACT_EVERY_DEFAULT, normalizeWorkload, rawPayloadBytes, semanticPayloadBytes } from "../common/workload.mjs";

const T_MAIN = performance.now();
const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = resolve(HERE, "..");
const argv = process.argv.slice(2);
const flag = (name) => {
	const i = argv.indexOf("--" + name);
	return i >= 0 ? argv[i + 1] : undefined;
};
const arm = flag("arm") ?? "ts-vercel-gatelog";
const mode = flag("mode") ?? "run";
const turns = Number(flag("turns") ?? 10);
const work = resolve(flag("work") ?? "/var/tmp/ndb-ts-vercel");
const WORKLOAD = normalizeWorkload(flag("workload") ?? process.env.BENCH_WORKLOAD ?? "W");
const COMPACT_EVERY = Number(flag("compact-every") ?? process.env.BENCH_COMPACT_EVERY ?? COMPACT_EVERY_DEFAULT);
const MEM = arm === "ts-vercel-mem";
const GATES = arm === "ts-vercel-gatelog" || MEM;
const LINGER_MS = Number(process.env.TS_VERCEL_LINGER_MS ?? 2000);
const REPLICA_BYTES = Number(process.env.TS_VERCEL_REPLICA_BYTES ?? 1073741824);
// Gate sessions rotate to a new Workflow run every ROTATE_EVENTS world events, as the shipped Vercel App does
// (src/vercel/App.ts, Harness.defaultRotateEvents = 400): an unrotated run stops at world's 25,000 events per run
// (DEFAULT_MAX_EVENTS_PER_RUN), about 6,000 turns. TS_VERCEL_ROTATE_EVENTS=0 measures the unrotated run.
const ROTATE_ENV = process.env.TS_VERCEL_ROTATE_EVENTS;
const log = (...m) => process.stderr.write("[ts-vercel] " + m.join(" ") + "\n");
const pinsFile = join(ROOT, ".build", "pins-ts.json");
const pins = existsSync(pinsFile) ? JSON.parse(readFileSync(pinsFile, "utf8")) : {};
const TS = process.env.NANOCODE_TS ?? pins.nanocode_ts_dir;
if (!TS) throw new Error("set NANOCODE_TS (or run build.sh)");
const r3 = (x) => (x === null || x === undefined || Number.isNaN(x) ? null : Math.round(x * 1000) / 1000);
const MiB = 1024 * 1024;
const pct = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

// fsync: rerun this mode as "run" under strace -f -c and read its counts.
if (mode === "fsync" && !process.env.TS_VERCEL_TRACED) {
	rmSync(work, { recursive: true, force: true });
	mkdirSync(work, { recursive: true });
	const file = join(work, "..", basename(work) + ".strace");
	const p = spawnSync("strace", ["-f", "-c", "-e", "trace=fsync,fdatasync,sync_file_range,msync", "-o", file, process.execPath, ...process.execArgv, fileURLToPath(import.meta.url), ...process.argv.slice(2)], { env: { ...process.env, TS_VERCEL_TRACED: "1" }, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8", maxBuffer: 1 << 26 });
	if (p.status !== 0) process.exit(p.status ?? 1);
	const out = JSON.parse(p.stdout.trim().split("\n").at(-1));
	const calls = {};
	for (const line of readFileSync(file, "utf8").split("\n")) {
		const m = line.trim().split(/\s+/);
		if (m.length >= 5 && /^(fsync|fdatasync|sync_file_range|msync)$/.test(m.at(-1))) calls[m.at(-1)] = Number(m[3]);
	}
	rmSync(file, { force: true });
	out.mode = "fsync";
	out.fsyncs = Object.values(calls).reduce((a, b) => a + b, 0);
	out.fsync_calls = calls;
	out.fsyncs_per_turn = r3(out.fsyncs / turns);
	out.note = "fsyncs: strace -f -c over the whole node process (World init, session start, N turns, exit); timings under strace";
	console.log(JSON.stringify(out));
	process.exit(0);
}

function proc() {
	const io = {};
	for (const line of readFileSync("/proc/self/io", "utf8").split("\n")) {
		const [k, v] = line.split(": ");
		if (k) io[k] = Number(v);
	}
	const status = readFileSync("/proc/self/status", "utf8");
	const kb = (name) => Number(status.match(new RegExp(name + ":\\s+(\\d+) kB"))?.[1] ?? 0) * 1024;
	return { ...io, hwm: kb("VmHWM"), rss: kb("VmRSS") };
}
function dirStats(dir) {
	let bytes = 0, files = 0;
	if (!existsSync(dir)) return { bytes, files };
	for (const e of readdirSync(dir, { withFileTypes: true, recursive: true })) if (e.isFile()) { files++; bytes += statSync(join(e.parentPath ?? e.path, e.name)).size; }
	return { bytes, files };
}

const imp = (p) => import(pathToFileURL(p).href);
const [workload, mock] = await Promise.all([
	import("../common/workload.mjs"),
	import("../common/claude-mock.mjs"),
]);

const baseIdentity = () => ({
	harness: "nanocode",
	version: pins.version ?? "unknown",
	arm,
	backend: MEM ? "memory" : "vercel",
	layout: GATES ? "gatelog" : "journal",
	guarantee: MEM ? "none" : "process",
	mode: mode === "fsync" ? "fsync" : mode,
	turns,
	workload: WORKLOAD,
	...(WORKLOAD === "compact" ? { compact_every: COMPACT_EVERY } : {}),
});

// ---------------------------------------------------------------- Pure in-memory GateLog baseline (ts-vercel-mem)
if (MEM) {
	const SCOPE = "s";
	const SESSION = "5e55104e-0800-4320-8000-00000000b001";
		const VALUE_LIMIT = 1_500_000;
	const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
	const AgentRuntime = await imp(join(TS, "dist", "AgentRuntime.js"));
	const wasmBytes = readFileSync(join(TS, "dist", "nanocode_wasm_gates.wasm"));
	const wasmModule = await WebAssembly.compile(wasmBytes);
	const T_READY = performance.now();

	const openMemRuntime = async (sid) => {
		const memShard = createMemShard();
		let requests = 0;
		const dispatch = async (request) => {
			requests++;
			const body = request.body instanceof Uint8Array ? request.body : new Uint8Array(await new Response(request.body).arrayBuffer());
			return mock.respond(body);
		};
		const call = async () => workload.toolOutput();
		const runtime = await AgentRuntime.instantiate(wasmModule, noopSqlHost(), {
			blobs: createMemBlobs(VALUE_LIMIT),
			gate_log: true,
			gate_shard: { namespace: { getByName: () => memShard }, shards: 1 },
			live() {},
			log_restarts: 4,
			log_retained_turns: 8,
			memory_budget: VALUE_LIMIT,
			published() {},
			resume: false,
			wake() {},
		});
		await runtime.open(
			{
				claude_orchestration: "direct",
				code_mode: false,
				endpoint: "https://api.anthropic.com/v1/messages",
				model: mock.MODEL,
				provider: "claude",
				scope: SCOPE,
				session_id: sid,
				subscription: false,
				tools: [{ description: "Read a document", effect: "none", name: "read", parameters: { properties: { path: { type: "string" } }, type: "object" } }],
			},
			{ dispatch, tools: { call } },
		);
		return { runtime, requests: () => requests };
	};

	const memIdentity = () => ({
		...baseIdentity(),
		storage: "pure in-memory GateShard (no world-local, no disk)",
	});

	let out;
	if (mode === "run" || mode === "fsync") {
		const session = await openMemRuntime(SESSION);
		const times = [];
		let compactionsRun = 0, compactionMsTotal = 0;
		const t0 = performance.now();
		for (let at = 0; at < turns; at++) {
			const s = performance.now();
			const id = "turn-" + at;
			await session.runtime.submit(SCOPE, { metadata: {}, prompt: workload.promptText(at), request_id: id });
			for (;;) {
				const next = (await session.runtime.pending(SCOPE))[0];
				if (!next) break;
				const driven = await session.runtime.drive(next.report.request_id);
				if (driven.waiting) await sleep(1);
			}
			const report = (await session.runtime.turn(SCOPE, id))?.report;
			if (report?.status !== "completed") throw new Error("turn " + at + " ended " + JSON.stringify(report));
			times.push(performance.now() - s);
			if (WORKLOAD === "compact" && COMPACT_EVERY > 0 && (at + 1) % COMPACT_EVERY === 0 && (at + 1) < turns) {
				const cs = performance.now();
				const cr = await session.runtime.compact();
				if (!cr?.compacted) throw new Error("compact failed: " + JSON.stringify(cr));
				compactionMsTotal += performance.now() - cs;
				compactionsRun++;
			}
			if (at === 0 || (at + 1) % 1000 === 0) log("mem turn", at, times[at].toFixed(2), "ms");
		}
		const loop = performance.now() - t0;
		await session.runtime.dispose?.();
		const p3 = proc();
		const sorted = [...times].sort((a, b) => a - b);
		out = {
			...memIdentity(),
			turn_ms_mean: r3(times.reduce((a, b) => a + b, 0) / turns),
			turn_ms_p50: r3(pct(sorted, 0.5)),
			turn_ms_p99: r3(pct(sorted, 0.99)),
			loop_s: r3(loop / 1000),
			requests_per_turn: r3(session.requests() / turns),
			write_bytes: 0,
			wchar: 0,
			write_bytes_per_turn: 0,
			wchar_per_turn: 0,
			disk_bytes_after_close: 0,
			disk_files_after_close: 0,
			raw_payload_bytes: rawPayloadBytes(turns, compactionsRun),
			semantic_payload_bytes: semanticPayloadBytes(turns, compactionsRun),
			...(WORKLOAD === "compact" || compactionsRun > 0 ? { compactions: compactionsRun, compaction_ms_total: r3(compactionMsTotal) } : {}),
			peak_rss_mb: r3(p3.hwm / MiB),
			rss_end_mb: r3(p3.rss / MiB),
		};
	} else if (mode === "idle") {
		const K = Number(process.env.BENCH_IDLE_K ?? 1000);
		globalThis.gc?.();
		const r0 = proc().rss;
		const held = [];
		for (let i = 0; i < K; i++) {
			held.push(await openMemRuntime("5e55104e-0800-4320-8000-" + i.toString(16).padStart(12, "0")));
		}
		globalThis.gc?.();
		const rK = proc().rss;
		for (const h of held) await h.runtime.dispose?.();
		out = { ...memIdentity(), turns: 0, idle_k: K, idle_kib_per_session: r3((rK - r0) / K / 1024), idle_rss_0_mb: r3(r0 / MiB), idle_rss_k_mb: r3(rK / MiB), note: "K in-memory GateLog WASM runtimes held open in Node; zero world-local or disk persistence" };
	} else if (mode === "start") {
		const session = await openMemRuntime(SESSION);
		const ready = performance.now();
		const wall = Date.now();
		await session.runtime.dispose?.();
		out = { ...memIdentity(), turns: 0, main_to_ready_ms: r3(ready), world_ready_ms: r3(T_READY), exec_to_ready_ms: process.env.BENCH_T0_NS ? r3(wall - Number(process.env.BENCH_T0_NS) / 1e6) : undefined, note: "main_to_ready_ms = node process start to in-memory GateLog runtime opened" };
	} else {
		throw new Error("ts-vercel-mem does not support mode " + mode);
	}
	console.log(JSON.stringify(out));
	process.exit(0);
}

// ---------------------------------------------------------------- Durable Vercel arms (world-local)
const dataDir = join(work, "world");
if (["run", "fsync", "idle", "start"].includes(mode) && !process.env.TS_VERCEL_TRACED) {
	rmSync(work, { recursive: true, force: true });
	mkdirSync(work, { recursive: true });
}
process.env.WORKFLOW_LOCAL_DATA_DIR = dataDir;
process.env.WORKFLOW_TARGET_WORLD ??= "local";
const [dh, nanocode] = await Promise.all([
	imp(join(TS, "node_modules", "durable-harness", "dist", "index.js")),
	imp(join(TS, "dist", "vercel", "index.js")),
]);

// Hooks the driver waits on: the first model request after a mark, and the DriveReport of each settled turn.
const hooks = { firstRequest: null, reports: [], waiters: [], requests: 0 };
const nextReport = (pred) => new Promise((resolve) => {
	const i = hooks.reports.findIndex(pred);
	if (i >= 0) return resolve(hooks.reports.splice(i, 1)[0]);
	hooks.waiters.push({ pred, resolve });
});
const readTool = {
	name: "read",
	description: "Read a document",
	inputSchema: { type: "object", properties: { path: { type: "string" } }, additionalProperties: false },
	replay: "safe",
	async execute() { return workload.toolOutput(); },
};
const replicas = nanocode.Journal.replicas({ bytes: REPLICA_BYTES });
const ROTATE_EVENTS = GATES && !MEM ? Number(ROTATE_ENV ?? nanocode.Harness.defaultRotateEvents ?? 0) || 0 : 0;
// Unrotated, one Workflow run stops at 25,000 events (about 6,000 turns of W): fail at once past 5,000 turns unless
// TS_VERCEL_ROTATE_EVENTS=0 asked for the unrotated run.
if (GATES && !MEM && !ROTATE_EVENTS && ROTATE_ENV === undefined && turns > 5000 && (mode === "run" || mode === "fsync"))
	throw new Error("this nanocode-ts has no Harness.defaultRotateEvents, and an unrotated run of " + turns + " turns passes world's 25,000 events per run");
const agent = dh.durableAgent({
	harness: nanocode.Harness.create({
		name: "ndb-ts",
		codeMode: false,
		provider: "claude",
		model: mock.MODEL,
		endpoint: nanocode.Gateway.endpoint("claude"),
		durability: "strict",
		workspace: false,
		webSearch: false,
		subagents: false,
		lingerMs: LINGER_MS,
		replicas,
		...(GATES ? { gateLog: { retainedTurns: Number(process.env.TS_VERCEL_RETAINED_TURNS ?? 8), ...(ROTATE_EVENTS ? { rotate: { events: ROTATE_EVENTS, sessions: () => agent.sessions } } : {}) } } : {}),
		dispatch: async (request) => {
			hooks.requests++;
			if (hooks.firstRequest) { const f = hooks.firstRequest; hooks.firstRequest = null; f(performance.now()); }
			const body = request.body instanceof Uint8Array ? request.body : new Uint8Array(await new Response(request.body).arrayBuffer());
			return mock.respond(body);
		},
		tools: [readTool],
		report: (report) => {
			const w = hooks.waiters.findIndex((x) => x.pred(report));
			if (w >= 0) hooks.waiters.splice(w, 1)[0].resolve(report);
			else hooks.reports.push(report);
		},
	}),
	durability: "strict",
});
const world = await dh.getWorld();
const T_READY = performance.now();

// With rotation the session's newest run takes its turns: send to Harness.head, retrying when the run it named has
// just handed over (as vercel-driver/nanocode/nc.ts does).
const head = (sessionId) => (ROTATE_EVENTS ? nanocode.Harness.head(world, sessionId) : Promise.resolve(sessionId));
// A handover settles within milliseconds; a head that stays hook-less for HEAD_RETRIES x 5 ms is an error.
const HEAD_RETRIES = 2000;
async function onHead(sessionId, act) {
	for (let attempt = 0; ; attempt++) {
		try {
			return await act(await head(sessionId));
		} catch (error) {
			if (!ROTATE_EVENTS || !["HookNotFoundError", "RunExpiredError"].includes(error?.name) || attempt >= HEAD_RETRIES) throw error;
			await new Promise((r) => setTimeout(r, 5));
		}
	}
}
const send = (sessionId, text) => onHead(sessionId, (id) => agent.sessions.send(id, text));
// Every run of a rotated session, oldest first.
async function chain(sessionId) {
	const states = [];
	for (let id = sessionId; id; ) {
		const state = await agent.sessions.inspect(id);
		states.push(state);
		if (!ROTATE_EVENTS) break;
		const run = await world.runs.get(id, { resolveData: "all" });
		id = run.status === "completed" ? run.output?.successor : undefined;
	}
	return states;
}
const settledTurn = (r) => r.outcome === "settled" && r.model_requests > 0;
async function turn(sessionId, at) {
	const before = hooks.requests;
	const firstAt = new Promise((r) => (hooks.firstRequest = r));
	const t0 = performance.now();
	await send(sessionId, workload.promptText(at));
	const report = await nextReport(settledTurn);
	const t1 = performance.now();
	if (report.error) throw new Error("turn " + at + ": " + report.error);
	return { ms: t1 - t0, first_request_ms: (await firstAt) - t0, requests: hooks.requests - before, report };
}
const idleDrive = () => nextReport((r) => r.outcome === "idle");
const identity = () => ({
	...baseIdentity(),
	storage: "world-local on " + dataDir,
	linger_ms: LINGER_MS,
	replica_bytes: REPLICA_BYTES,
});
const counts = async (sessionId) => {
	const states = await chain(sessionId);
	if (nanocode.Journal.load) for (const s of states) await nanocode.Journal.load(world, s);
	const committed = states.flatMap((s) => nanocode.Journal.committed(s));
	return { world_events: states.reduce((a, s) => a + s.eventCount, 0), world_runs: states.length, rotate_events: ROTATE_EVENTS || undefined, sql_batches: committed.length, sql_transactions: committed.flat().length };
};

async function run() {
	const p0 = proc();
	const { sessionId } = await agent.sessions.start();
	writeFileSync(join(work, "session.json"), JSON.stringify({ sessionId, turns }));
	const p1 = proc();
	const times = [];
	let requests = 0;
	let compactionsRun = 0, compactionMsTotal = 0;
	const t0 = performance.now();
	for (let at = 0; at < turns; at++) {
		const t = await turn(sessionId, at);
		times.push(t.ms);
		requests += t.requests;
		if (WORKLOAD === "compact" && COMPACT_EVERY > 0 && (at + 1) % COMPACT_EVERY === 0 && (at + 1) < turns && typeof agent.sessions.compact === "function") {
			const cs = performance.now();
			await onHead(sessionId, (id) => agent.sessions.compact(id));
			compactionMsTotal += performance.now() - cs;
			compactionsRun++;
		}
		if (at === 0 || (at + 1) % 1000 === 0) log("turn", at, t.ms.toFixed(2), "ms");
	}
	const loop = performance.now() - t0;
	const p2 = proc();
	await idleDrive();
	const c = await counts(sessionId);
	await world.close?.();
	const p3 = proc();
	const sorted = [...times].sort((a, b) => a - b);
	const disk = dirStats(dataDir);
	const writeBytes = p3.write_bytes - p0.write_bytes;
	const rawPayload = rawPayloadBytes(turns, compactionsRun);
	const semanticPayload = semanticPayloadBytes(turns, compactionsRun);
	return {
		...identity(),
		turn_ms_mean: r3(times.reduce((a, b) => a + b, 0) / turns), turn_ms_p50: r3(pct(sorted, 0.5)), turn_ms_p99: r3(pct(sorted, 0.99)),
		loop_s: r3(loop / 1000), requests_per_turn: r3(requests / turns),
		write_bytes: writeBytes, cancelled_write_bytes: p3.cancelled_write_bytes - p0.cancelled_write_bytes, wchar: p3.wchar - p0.wchar,
		write_bytes_per_turn: r3((p2.write_bytes - p1.write_bytes) / turns), wchar_per_turn: r3((p2.wchar - p1.wchar) / turns),
		raw_payload_bytes: rawPayload,
		semantic_payload_bytes: semanticPayload,
		write_amp: rawPayload > 0 ? r3(writeBytes / rawPayload) : null,
		...(WORKLOAD === "compact" || compactionsRun > 0 ? { compactions: compactionsRun, compaction_ms_total: r3(compactionMsTotal) } : {}),
		...c, world_events_per_turn: r3(c.world_events / turns), sql_transactions_per_turn: r3(c.sql_transactions / turns),
		disk_bytes_after_close: disk.bytes, disk_files_after_close: disk.files,
		peak_rss_mb: r3(p3.hwm / MiB), rss_end_mb: r3(p3.rss / MiB),
	};
}

async function resumeMode() {
	const s = JSON.parse(readFileSync(join(work, "session.json"), "utf8"));
	const at = s.at ?? s.turns;
	const pa = proc();
	const cold = await turn(s.sessionId, at);
	const pb = proc();
	await idleDrive();
	const pc = proc();
	const warm = await turn(s.sessionId, at + 1);
	const pd = proc();
	await idleDrive();
	await world.close?.();
	writeFileSync(join(work, "session.json"), JSON.stringify({ ...s, at: at + 2 }));
	return {
		...identity(), turns: at,
		resume_ms: r3(cold.first_request_ms), main_to_ready_ms: r3(T_READY), resume_from_exec_ms: r3(T_READY + cold.first_request_ms),
		resume_first_turn_ms: r3(cold.ms), resume_read_bytes: pb.read_bytes - pa.read_bytes, resume_rchar: pb.rchar - pa.rchar,
		resume_replayed_batches: cold.report.journal?.replayed_batches, resume_replayed_transactions: cold.report.journal?.replayed_transactions,
		resume_replay_ms: r3(cold.report.replay_ms), resume_open_ms: r3(cold.report.open_ms),
		resume_warm_ms: r3(warm.first_request_ms), resume_warm_first_turn_ms: r3(warm.ms), resume_warm_read_bytes: pd.read_bytes - pc.read_bytes, resume_warm_rchar: pd.rchar - pc.rchar,
		resume_warm_replayed_batches: warm.report.journal?.replayed_batches,
		peak_rss_mb: r3(pd.hwm / MiB),
		note: "cold = new node process (caches dropped by the orchestrator); resume_ms = sessions.send of turn N+1 to its first model request; main_to_ready_ms = process start to World and agent ready; warm = the next turn in the same process after the first drive ended",
	};
}

async function idle() {
	const K = Number(process.env.BENCH_IDLE_K ?? 1000);
	globalThis.gc?.();
	const r0 = proc().rss;
	const ids = [];
	for (let i = 0; i < K; i++) ids.push((await agent.sessions.start()).sessionId);
	const C = 32;
	for (let i = 0; i < K; i += C) await Promise.all(ids.slice(i, i + C).map(async (sid) => {
		await agent.sessions.send(sid, workload.promptText(0));
	}));
	let settled = 0;
	while (settled < K) { await nextReport((r) => r.outcome === "idle"); settled++; }
	await new Promise((r) => setTimeout(r, 500));
	globalThis.gc?.();
	const rK = proc().rss;
	await world.close?.();
	return { ...identity(), turns: 1, idle_k: K, idle_kib_per_session: r3((rK - r0) / K / 1024), idle_rss_0_mb: r3(r0 / MiB), idle_rss_k_mb: r3(rK / MiB), note: "K sessions in one process, each after one turn whose drive ended (journal replica kept in the pool, up to replica_bytes); baseline = the process with World and agent ready" };
}

async function start() {
	const { sessionId } = await agent.sessions.start();
	const ready = performance.now();
	const wall = Date.now();
	await world.close?.();
	return { ...identity(), turns: 0, main_to_ready_ms: r3(ready), world_ready_ms: r3(T_READY), exec_to_ready_ms: process.env.BENCH_T0_NS ? r3(wall - Number(process.env.BENCH_T0_NS) / 1e6) : undefined, session: sessionId.slice(0, 8), note: "main_to_ready_ms = node process start (performance.now() origin) to a new session started on a new World" };
}

let out;
if (mode === "run" || mode === "fsync") out = await run();
else if (mode === "resume") out = await resumeMode();
else if (mode === "idle") out = await idle();
else if (mode === "start") out = await start();
else throw new Error("unknown mode " + mode);
console.log(JSON.stringify(out));
process.exit(0);
