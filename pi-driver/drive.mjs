import { tmpdir } from "node:os";
// pi-durable driver for Workload W and Workload T (SPEC.md).
// node --expose-gc drive.mjs --arm A --mode run|resume|idle|start|crash --turns N --work DIR [--workload W|T]
// One JSON line on stdout. Arms: pi-mem (MemoryStorage), pi-sqlite-process (node:sqlite, WAL + synchronous=NORMAL, the
// default of openNodeSqliteDatabase), pi-sqlite-strict (synchronous=FULL), pi-jsonl-process (openNodeJsonlStorage
// default, fsync false), pi-jsonl-strict (fsync true). The Durable Object arms live in do-run.mjs.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { NodeSqliteDatabase } from "@earendil-works/chord/sqlite/node";
import { Harness, MemoryStorage } from "@earendil-works/pi-durable";
import { workload } from "./pi-common.mjs";
import { openNodeSqliteDatabase } from "@earendil-works/pi-durable/storage/sqlite/node";
import { SqliteStorage } from "@earendil-works/pi-durable/storage/sqlite";
import { openNodeJsonlStorage } from "@earendil-works/pi-durable/storage/jsonl/node";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
const execFileAsync = promisify(execFile);
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirBytes, emit, hwmMb, normalizeWorkload, parseArgs, procIo, rssKb, settle, sinceMainMs, timing } from "./w.mjs";
import { CALLS_PER_ROUND, CALLS_PER_TURN, evaluateCrashParity, rawToolBytesT, semanticPayloadBytesT, verifyRetentionT } from "./workload-t.mjs";

const args = parseArgs();
const arm = args.arm ?? "pi-mem";
const mode = args.mode ?? "run";
const turns = Number(args.turns ?? 100);
const work = args.work ?? "/var/tmp/ndb/pi";
const WORKLOAD = normalizeWorkload(args.workload ?? process.env.BENCH_WORKLOAD ?? (mode === "crash" ? "T" : "W"));
const ARMS = {
	"pi-mem": { backend: "memory", layout: "memory", guarantee: "none" },
	"pi-sqlite-process": { backend: "sqlite", layout: "pi-durable sqlite (WAL, synchronous=NORMAL)", guarantee: "process" },
	"pi-sqlite-strict": { backend: "sqlite", layout: "pi-durable sqlite (WAL, synchronous=FULL)", guarantee: "strict" },
	"pi-jsonl-process": { backend: "jsonl", layout: "pi-durable jsonl (fsync false)", guarantee: "process" },
	"pi-jsonl-strict": { backend: "jsonl", layout: "pi-durable jsonl (fsync true)", guarantee: "strict" },
};
const spec = ARMS[arm];
if (!spec) throw new Error("unknown arm " + arm);
const VERSION = JSON.parse(readFileSync(new URL("./node_modules/@earendil-works/pi-durable/package.json", import.meta.url), "utf8")).version;
const context = BACKGROUND_CONTEXT;
const storePath = spec.backend === "sqlite" ? join(work, "pi.sqlite") : join(work, "jsonl");

// ---- SQL meter: every statement through chord's node:sqlite executor (database and transactions share its prototype).
const meter = { statements: 0, write_statements: 0, bound_bytes: 0, rows_read: 0, transactions: 0, max_single_value_bytes: 0, max_statement_bound_bytes: 0 };
const WRITE = /^\s*(?:WITH\b[\s\S]*?\)\s*)?(?:INSERT|UPDATE|DELETE|REPLACE)\b/i;
const size = (v) => (typeof v === "string" ? Buffer.byteLength(v) : v instanceof Uint8Array ? v.byteLength : v === null || v === undefined ? 0 : 8);
{
	const proto = Object.getPrototypeOf(NodeSqliteDatabase.prototype);
	const wrap = (name, after) => {
		const orig = proto[name];
		proto[name] = async function (sql, ...params) {
			meter.statements++;
			if (WRITE.test(sql)) {
				meter.write_statements++;
				let stmtBytes = 0;
				for (const p of params) {
					const sz = size(p);
					stmtBytes += sz;
					if (sz > meter.max_single_value_bytes) meter.max_single_value_bytes = sz;
				}
				meter.bound_bytes += stmtBytes;
				if (stmtBytes > meter.max_statement_bound_bytes) meter.max_statement_bound_bytes = stmtBytes;
			}
			const out = await orig.call(this, sql, ...params);
			after?.(out);
			return out;
		};
	};
	wrap("run");
	wrap("runCounted");
	wrap("exec");
	wrap("get", (row) => { if (row) meter.rows_read++; });
	wrap("all", (rows) => { meter.rows_read += rows.length; });
	const tx = NodeSqliteDatabase.prototype.transaction;
	NodeSqliteDatabase.prototype.transaction = function (cb) { meter.transactions++; return tx.call(this, cb); };
}
const take = () => ({ ...meter });

async function openStorage() {
	if (spec.backend === "memory") return new MemoryStorage();
	if (spec.backend === "jsonl") return openNodeJsonlStorage(storePath, context, { fsync: arm === "pi-jsonl-strict" });
	mkdirSync(work, { recursive: true });
	const db = await openNodeSqliteDatabase(storePath);
	if (arm === "pi-sqlite-strict") await db.exec("PRAGMA synchronous = FULL");
	return SqliteStorage.open(db);
}
async function openWith(w) {
	const storage = await openStorage();
	const harness = await Harness.open(storage, w.options, context);
	const root = await harness.root(context, { agent: w.agent });
	return { storage, harness, root };
}

const id = (extra) => ({ harness: "pi-durable", version: VERSION, arm, backend: spec.backend, layout: spec.layout, guarantee: spec.guarantee, mode, turns, workload: WORKLOAD, ...extra });
const execToReady = () => (process.env.BENCH_T0_NS ? Number(BigInt(Date.now()) * 1000000n - BigInt(process.env.BENCH_T0_NS)) / 1e6 : undefined);

if (mode === "crash" && args["crash-child"] === "kill") {
	// Child process: run turns 0, 1, start turn 2; after Round 1 (post-edit External call) completes and commits,
	// signal CRASH_READY on stdout and hang so parent sends hard SIGKILL.
	const execLog = join(work, "tool-exec-log.jsonl");
	const w = workload("T", {
		onToolExec: (rec) => {
			appendFileSync(execLog, JSON.stringify({ ...rec, phase: "pre" }) + "\n");
		},
		crashAt: {
			turn: 2,
			round: 2,
			onCrashPoint: () => {
				process.stdout.write("CRASH_READY\n");
				return new Promise(() => {});
			},
		},
	});
	const s = await openWith(w);
	await w.turn(s.root, 0, context);
	await w.turn(s.root, 1, context);
	await w.turn(s.root, 2, context);
	process.exit(0);
}

if (mode === "crash") {
	if (spec.backend === "memory") throw new Error("crash mode needs a durable arm");
	rmSync(work, { recursive: true, force: true });
	mkdirSync(work, { recursive: true });
	const execLog = join(work, "tool-exec-log.jsonl");
	const self = fileURLToPath(import.meta.url);
	const child = spawn(process.execPath, ["--expose-gc", self, "--arm", arm, "--mode", "crash", "--workload", "T", "--turns", "4", "--work", work, "--crash-child", "kill"], {
		stdio: ["ignore", "pipe", "pipe"],
	});
	let childErr = "";
	child.stderr.on("data", (d) => (childErr += d));
	await new Promise((resolve, reject) => {
		let buf = "";
		let killed = false;
		child.stdout.on("data", (d) => {
			buf += d.toString("utf8");
			if (!killed && buf.includes("CRASH_READY")) {
				killed = true;
				child.kill("SIGKILL");
			}
		});
		child.on("error", reject);
		child.on("exit", (code, signal) => {
			if (killed && signal === "SIGKILL") resolve();
			else reject(new Error("crash child exited unexpectedly code=" + code + " signal=" + signal + "\n" + childErr));
		});
	});

	// Fresh process recovery: reopen store after SIGKILL, resume Turn 2, then run Turn 3.
	const w = workload("T", {
		onToolExec: (rec) => {
			appendFileSync(execLog, JSON.stringify({ ...rec, phase: "post" }) + "\n");
		},
	});
	const t0 = performance.now();
	let resumeAt = null;
	let retTurn2 = null;
	const firstRequest = new Promise((resolve) => {
		w.mock.onRequest = (ctx) => {
			if (resumeAt === null) {
				resumeAt = performance.now();
				retTurn2 = verifyRetentionT(JSON.stringify(ctx.messages), 2);
				resolve();
			}
		};
	});
	const s = await openWith(w);
	s.harness.resume();
	await firstRequest;
	let t2Err = null, t3Err = null;
	try {
		await s.root.waitForIdle(context);
	} catch (e) {
		t2Err = String(e?.message ?? e);
	}
	try {
		await w.turn(s.root, 3, context);
	} catch (e) {
		t3Err = String(e?.message ?? e);
	}
	await s.harness.close(context);

	const records = existsSync(execLog)
		? readFileSync(execLog, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))
		: [];
	const turn2R2Count = new Set(records.filter((e) => e.turn === 2 && e.round === 2).map((e) => e.call)).size;
	const summary = evaluateCrashParity({
		turn2Completed: !t2Err && turn2R2Count >= CALLS_PER_ROUND,
		turn3Completed: !t3Err,
		records,
		expectedTurns: 4,
	});
	const ret = retTurn2;
	emit(id({
		mode: "crash",
		workload: "T",
		turns: 4,
		...summary,
		...(t2Err ? { turn2_err: t2Err } : {}),
		...(t3Err ? { turn3_err: t3Err } : {}),
		output_retention_ratio: ret?.output_retention_ratio,
		context_output_share: ret?.context_output_share,
		intact_outputs: ret?.intact_outputs,
		expected_outputs: ret?.expected_outputs,
		truncated_outputs: ret?.truncated_outputs,
		compacted_outputs: ret?.compacted_outputs,
		resume_ms: resumeAt - t0,
		peak_rss_mb: hwmMb(),
	}));
	process.exit(0);
}

function parseWtTimingLog(logPath, turnsCount) {
	if (!logPath || !existsSync(logPath)) return null;
	const lines = readFileSync(logPath, "utf8").trim().split("\n").filter(Boolean);
	const byRound = new Map();
	for (const ln of lines) {
		const parts = ln.trim().split(/\s+/);
		if (parts.length < 5) continue;
		const key = parts[0] + ":" + parts[1];
		let s, e;
		try { s = BigInt(parts[3]); e = BigInt(parts[4]); } catch { continue; }
		if (e < s) e = s;
		let arr = byRound.get(key);
		if (!arr) { arr = []; byRound.set(key, arr); }
		arr.push([s, e]);
	}
	let totalNs = 0n;
	let maxPar = 0;
	for (const spans of byRound.values()) {
		if (!spans.length) continue;
		spans.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)));
		let [curS, curE] = spans[0];
		const events = [];
		for (let i = 0; i < spans.length; i++) {
			const [s, e] = spans[i];
			events.push([s, 1], [e, -1]);
			if (i === 0) continue;
			if (s <= curE) {
				if (e > curE) curE = e;
			} else {
				totalNs += curE - curS;
				curS = s;
				curE = e;
			}
		}
		totalNs += curE - curS;
		events.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (a[1] - b[1])));
		let cur = 0;
		for (const [, d] of events) {
			cur += d;
			if (cur > maxPar) maxPar = cur;
		}
	}
	return {
		tool_exec_ms_per_turn: turnsCount > 0 ? (Number(totalNs) / 1e6) / turnsCount : 0,
		tool_parallelism_max: maxPar,
		tool_timing_records: lines.length,
	};
}

const toolExecMode = process.env.BENCH_TOOL_EXEC || "in_process";
const wtEmitBin = process.env.BENCH_WT_EMIT || join(dirname(fileURLToPath(import.meta.url)), "../workload-t/wt_emit");
const wtTimingLogPath = WORKLOAD === "T" && toolExecMode === "wt_emit" ? join(tmpdir(), "ndb-pi-wt-timing-" + process.pid + ".log") : null;
if (wtTimingLogPath) rmSync(wtTimingLogPath, { force: true });
const toolExec = WORKLOAD === "T" && toolExecMode === "wt_emit"
	? async (t, r, c, id) => {
		const { stdout } = await execFileAsync(
			"bash",
			["-c", wtEmitBin + " " + t + " " + r + " " + c + " " + id],
			{ maxBuffer: 16 * 1024 * 1024, env: { ...process.env, WT_TIMING_LOG: wtTimingLogPath } },
		);
		return stdout;
	}
	: null;
const w = workload(WORKLOAD, toolExec ? { toolExec } : {});
const open = () => openWith(w);
const turn = (root, t) => w.turn(root, t, context);

async function resumeOnce(t, verifyTurns = 0) {
	const m0 = take();
	const io0 = procIo();
	const t0 = performance.now();
	let first = null;
	let retention = null;
	const firstRequest = new Promise((resolve) => (w.mock.onRequest = (ctx) => {
		w.mock.onRequest = null;
		first = { at: performance.now(), io: procIo(), m: take() };
		if (verifyTurns > 0) retention = verifyRetentionT(JSON.stringify(ctx.messages), verifyTurns);
		resolve();
	}));
	const s = await open();
	s.harness.resume();
	const done = turn(s.root, t);
	await firstRequest;
	await done;
	await s.harness.close(context);
	return {
		ms: first.at - t0,
		main: first.at,
		read_bytes: first.io.read_bytes - io0.read_bytes,
		rchar: first.io.rchar - io0.rchar,
		rows_read: first.m.rows_read - m0.rows_read,
		retention,
	};
}

if (mode === "run") {
	const io0 = procIo();
	const s = await open();
	const ready = sinceMainMs();
	const times = [];
	let toolExecMsTotal = 0;
	let serializeMsTotal = 0;
	const l0 = performance.now();
	for (let t = 0; t < turns; t++) {
		const a = performance.now();
		const r = await turn(s.root, t);
		times.push(performance.now() - a);
		toolExecMsTotal += w.mock.takeToolExecMs();
		serializeMsTotal += r?.serialize_ms ?? 0;
	}
	const loop_s = (performance.now() - l0) / 1000;
	const tStats = timing(times);
	const completedTurns = Math.max(times.length, 1);
	const turnMean = tStats.turn_ms_mean ?? 0;
	const serialize_ms_mean = serializeMsTotal / completedTurns;
	const turn_ms_no_serialize_mean = turnMean - serialize_ms_mean;
	const outerToolPerTurn = turns > 0 ? toolExecMsTotal / turns : 0;
	const wtTiming = wtTimingLogPath ? parseWtTimingLog(wtTimingLogPath, turns) : null;
	if (wtTimingLogPath) rmSync(wtTimingLogPath, { force: true });
	const toolExecPerTurn = wtTiming ? wtTiming.tool_exec_ms_per_turn : outerToolPerTurn;
	let rows_written;
	if (spec.backend === "sqlite") rows_written = Number((await s.storage.db.get("SELECT total_changes() AS n")).n);
	await s.harness.close(context);
	const io1 = procIo();
	const m = take();
	const wb = io1.write_bytes - io0.write_bytes;
	const rawTool = WORKLOAD === "T" ? rawToolBytesT(turns) : undefined;
	const semPayload = WORKLOAD === "T" ? semanticPayloadBytesT(turns) : undefined;
	emit(id({
		...tStats, serialize_body: w.mock.serializeBody, serialize_ms_mean, turn_ms_no_serialize_mean, loop_s, write_bytes: wb, cancelled_write_bytes: io1.cancelled_write_bytes - io0.cancelled_write_bytes, wchar: io1.wchar - io0.wchar,
		...(WORKLOAD === "T" ? {
			tool_calls_total: turns * CALLS_PER_TURN,
			raw_tool_bytes: rawTool,
			semantic_payload_bytes: semPayload,
			written_over_raw: spec.backend === "memory" ? 0 : (rawTool > 0 ? wb / rawTool : 0),
			tool_exec_mode: toolExecMode,
			tool_exec_ms_per_turn: toolExecPerTurn,
			harness_ms_per_turn: Math.max(0, turnMean - toolExecPerTurn),
			...(wtTiming ? { tool_parallelism_max: wtTiming.tool_parallelism_max, tool_spawn_wall_ms_per_turn: outerToolPerTurn } : {}),
		} : {}),
		...(spec.backend === "sqlite" ? {
			rows_written,
			statements: m.statements,
			write_statements: m.write_statements,
			bound_bytes: m.bound_bytes,
			max_single_value_bytes: m.max_single_value_bytes,
			max_statement_bound_bytes: m.max_statement_bound_bytes,
			transactions: m.transactions,
		} : {}),
		disk_bytes_after_close: spec.backend === "memory" ? undefined : dirBytes(spec.backend === "sqlite" ? work : storePath),
		peak_rss_mb: hwmMb(), main_to_ready_ms: ready, model_requests: w.mock.requests,
		compactions: w.mock.compactions, compaction_turns: w.mock.compactionTurns, overflows: w.mock.overflows, max_input_tokens: w.mock.maxInputTokens,
	}));
} else if (mode === "resume") {
	if (spec.backend === "memory") throw new Error("resume needs a durable arm");
	const cold = await resumeOnce(turns, WORKLOAD === "T" ? turns : 0);
	const warm = await resumeOnce(turns + 1, 0);
	emit(id({
		resume_ms: cold.ms, main_to_ready_ms: cold.main, resume_read_bytes: cold.read_bytes, resume_rchar: cold.rchar,
		resume_rows_read: spec.backend === "sqlite" ? cold.rows_read : undefined,
		resume_warm_ms: warm.ms, resume_warm_read_bytes: warm.read_bytes, resume_warm_rchar: warm.rchar,
		resume_warm_rows_read: spec.backend === "sqlite" ? warm.rows_read : undefined,
		...(cold.retention ? {
			output_retention_ratio: cold.retention.output_retention_ratio,
			context_output_share: cold.retention.context_output_share,
			intact_outputs: cold.retention.intact_outputs,
			expected_outputs: cold.retention.expected_outputs,
			truncated_outputs: cold.retention.truncated_outputs,
			compacted_outputs: cold.retention.compacted_outputs,
		} : {}),
		peak_rss_mb: hwmMb(),
	}));
} else if (mode === "idle") {
	const K = Number(process.env.BENCH_IDLE_K ?? args.sessions ?? 1000);
	const s = await open();
	await settle();
	const before = rssKb();
	const held = [];
	for (let i = 0; i < K; i++) held.push(await s.harness.createConversation({ ownership: { kind: "ownerless" }, agent: w.agent }, context));
	await settle();
	const after = rssKb();
	emit(id({ idle_sessions: K, idle_kib_per_session: (after - before) / K, rss_kib_before: before, rss_kib_after: after, peak_rss_mb: hwmMb(), held: held.length }));
	await s.harness.close(context);
} else if (mode === "start") {
	const s = await open();
	const ready = sinceMainMs();
	const exec = execToReady();
	emit(id({ main_to_ready_ms: ready, exec_to_ready_ms: exec, peak_rss_mb: hwmMb() }));
	await s.harness.close(context);
} else throw new Error("unknown mode " + mode);
