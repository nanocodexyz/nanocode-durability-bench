// Durable Object arms of pi-driver on local workerd (real Durable Object SQLite on local disk). Same CLI and JSON line as
// drive.mjs: node do-run.mjs --arm pi-do|pi-do-mem --mode run|resume|idle|start|crash --turns N --work DIR [--workload W|T] [--enforce-2mib|--allow-over-2mib].
// Bundles do-object.mjs with rolldown, writes a workerd config with durableObjectStorage = localDisk under DIR/do, drives one
// HTTP request per turn.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import workerdModule from "workerd";
import { dirBytes, emit, hwmMb, normalizeWorkload, parseArgs, sinceMainMs, sleep, timing } from "./w.mjs";
import { CALLS_PER_ROUND, CALLS_PER_TURN, DO_SQLITE_VALUE_LIMIT, evaluateCrashParity, rawToolBytesT, semanticPayloadBytesT } from "./workload-t.mjs";

const workerd = typeof workerdModule === "string" ? workerdModule : workerdModule.default;
const HERE = fileURLToPath(new URL(".", import.meta.url));
const args = parseArgs();
const arm = args.arm ?? "pi-do";
const mode = args.mode ?? "run";
const turns = Number(args.turns ?? 100);
const work = args.work;
const WORKLOAD = normalizeWorkload(args.workload ?? process.env.BENCH_WORKLOAD ?? (mode === "crash" ? "T" : "W"));
const ENFORCE_2MIB = args["allow-over-2mib"]
	? false
	: args["enforce-2mib"]
		? true
		: process.env.BENCH_ENFORCE_2MIB !== undefined
			? process.env.BENCH_ENFORCE_2MIB !== "0"
			: WORKLOAD === "T";
const ENFORCE_128MB = args["allow-over-128mb"] !== undefined
	? false
	: args["enforce-128mb"] !== undefined
		? true
		: (process.env.PI_DO_ENFORCE_128MB ?? "0") === "1";
const SERIALIZE_BODY = (process.env.PI_SERIALIZE_BODY ?? "1") !== "0";
const ISOLATE_LIMIT_MIB = 128;
const MiB = 1024 * 1024;
const ISOLATE_LIMIT_BYTES = ISOLATE_LIMIT_MIB * MiB;
const ARMS = {
	"pi-do": { backend: "do", layout: "pi-durable sqlite on Durable Object storage", guarantee: "strict", store: "sqlite" },
	"pi-do-mem": { backend: "memory", layout: "memory (MemoryStorage inside the Durable Object)", guarantee: "none", store: "mem" },
};
const spec = ARMS[arm];
if (!spec) throw new Error("unknown arm " + arm);
const VERSION = JSON.parse(readFileSync(join(HERE, "node_modules/@earendil-works/pi-durable/package.json"), "utf8")).version;
const WORKERD_VERSION = JSON.parse(readFileSync(join(HERE, "node_modules/workerd/package.json"), "utf8")).version;
const id = (extra) => ({ harness: "pi-durable", version: VERSION, arm, backend: spec.backend, layout: spec.layout, guarantee: spec.guarantee, mode, turns, workload: WORKLOAD, workerd: WORKERD_VERSION, ...extra });

async function bundle(out) {
	mkdirSync(out, { recursive: true });
	const build = await rolldown({
		input: join(HERE, "do-object.mjs"),
		platform: "neutral",
		external: [/^cloudflare:/, /^node:/],
		resolve: { conditionNames: ["workerd", "worker", "import", "default"], mainFields: ["module", "main"] },
		logLevel: "silent",
	});
	const { output } = await build.generate({ format: "esm" });
	await build.close();
	const modules = [];
	for (const chunk of output) {
		if (chunk.type !== "chunk") continue;
		writeFileSync(join(out, chunk.fileName), chunk.code);
		const line = "(name = " + JSON.stringify(chunk.fileName) + ", esModule = embed " + JSON.stringify(chunk.fileName) + ")";
		if (chunk.isEntry) modules.unshift(line);
		else modules.push(line);
	}
	return modules;
}
function config(modules, dir) {
	const path = join(dir, "do");
	mkdirSync(path, { recursive: true });
	const text = [
		'using Workerd = import "/workerd/workerd.capnp";',
		"const config :Workerd.Config = (",
		"  services = [",
		'    (name = "main", worker = .worker),',
		'    (name = "storage", disk = (path = ' + JSON.stringify(path) + ", writable = true)),",
		'    (name = "internet", network = (allow = ["private", "local"])),',
		"  ],",
		'  sockets = [(name = "http", address = "127.0.0.1:0", http = (), service = "main")],',
		");",
		"const worker :Workerd.Worker = (",
		"  modules = [" + modules.join(", ") + "],",
		'  compatibilityDate = "2026-10-01",',
		'  compatibilityFlags = ["nodejs_compat"],',
		'  bindings = [(name = "OBJ", durableObjectNamespace = "Obj")],',
		'  durableObjectNamespaces = [(className = "Obj", uniqueKey = "ndb-pi-do", enableSql = true)],',
		'  durableObjectStorage = (localDisk = "storage"),',
		'  globalOutbound = "internet",',
		");",
		"",
	].join("\n");
	writeFileSync(join(dir, "bundle", "config.capnp"), text);
	return join(dir, "bundle", "config.capnp");
}
function serve(configFile, cwd, { inspector = 0 } = {}) {
	const flags = inspector ? ["--inspector-addr=127.0.0.1:" + inspector] : [];
	const proc = spawn(workerd, ["serve", configFile, "--experimental", "--control-fd=3", ...flags], { cwd, stdio: ["ignore", "pipe", "pipe", "pipe"] });
	let output = "";
	const gone = new AbortController();
	proc.on("exit", (code, signal) => gone.abort(new Error("workerd exited " + code + " " + signal)));
	proc.stdout.on("data", (c) => (output += c));
	proc.stderr.on("data", (c) => (output += c));
	return new Promise((resolve, reject) => {
		let control = "";
		proc.stdio[3].on("data", (chunk) => {
			control += chunk;
			for (const line of control.split("\n")) {
				try {
					const e = JSON.parse(line);
					if (e.event === "listen" && e.socket === "http") resolve({ url: "http://127.0.0.1:" + e.port, proc, log: () => output, signal: gone.signal });
				} catch {}
			}
		});
		proc.on("error", reject);
		proc.on("exit", (code) => reject(new Error("workerd exited " + code + "\n" + output)));
	});
}
const freePort = () => new Promise((resolve) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
async function heapProbe(port, wakeUrl) {
	const connect = () => new Promise((resolve, reject) => {
		const socket = new WebSocket("ws://127.0.0.1:" + port + "/main");
		socket.onopen = () => resolve(socket);
		socket.onerror = () => reject(new Error("inspector refused on port " + port));
	});
	let ws;
	for (let tries = 0; ; tries++) {
		try { ws = await connect(); break; } catch (error) { if (tries === 50) throw error; await new Promise((r) => setTimeout(r, 100)); }
	}
	let reqId = 0;
	const waiting = new Map();
	ws.onmessage = (m) => {
		const msg = JSON.parse(m.data);
		if (msg.id !== undefined && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
	};
	const send = (method, timeoutMs = 10000) => new Promise((resolve, reject) => {
		const n = ++reqId;
		const timer = setTimeout(() => { waiting.delete(n); reject(new Error("inspector did not answer " + method)); }, timeoutMs);
		waiting.set(n, (msg) => { clearTimeout(timer); resolve(msg); });
		ws.send(JSON.stringify({ id: n, method }));
	});
	return {
		usage: async () => {
			const r = (await send("Runtime.getHeapUsage"))?.result ?? {};
			return { usedSize: r.usedSize ?? 0, totalSize: r.totalSize ?? 0 };
		},
		collectGarbage: async () => {
			let done = false;
			const p = send("HeapProfiler.collectGarbage", 5000)
				.then((msg) => { done = true; return !msg?.error; })
				.catch(() => { done = true; return false; });
			if (wakeUrl) {
				for (let i = 0; i < 20 && !done; i++) {
					await fetch(wakeUrl).then((r) => r.arrayBuffer()).catch(() => {});
					if (!done) await new Promise((r) => setTimeout(r, 10));
				}
			}
			return await p;
		},
		close: () => ws.close(),
	};
}
async function stop(server) {
	if (server.proc.exitCode !== null) return;
	const exited = new Promise((r) => server.proc.once("exit", r));
	server.proc.kill("SIGTERM");
	await exited;
}
function proc(pid) {
	const io = {};
	try {
		for (const line of readFileSync("/proc/" + pid + "/io", "utf8").split("\n")) {
			const [k, v] = line.split(": ");
			if (k) io[k] = Number(v);
		}
	} catch {}
	let status = "";
	try { status = readFileSync("/proc/" + pid + "/status", "utf8"); } catch {}
	const kb = (name) => Number(status.match(new RegExp(name + ":\\s+(\\d+) kB"))?.[1] ?? 0);
	return { ...io, hwm_kb: kb("VmHWM"), rss_kb: kb("VmRSS") };
}
async function call(server, path, body, object = "agent") {
	const response = await fetch(server.url + path + "?object=" + object, { method: body === undefined ? "GET" : "POST", signal: server.signal, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
	const raw = await response.text();
	let reply;
	try {
		reply = JSON.parse(raw);
	} catch {
		reply = { error: raw };
	}
	if (reply.error) {
		const err = new Error(path + ": " + reply.error + "\n" + server.log().slice(-4000));
		err.reply = reply;
		throw err;
	}
	return reply;
}
// The object posts here when it makes the first model request of a resumed session.
function probe() {
	const waiters = [];
	const server = createServer((req, res) => {
		req.resume();
		req.on("end", () => {
			const at = performance.now();
			while (waiters.length) waiters.shift()(at);
			res.end("ok");
		});
	});
	return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ url: "http://127.0.0.1:" + server.address().port + "/", next: () => new Promise((r) => waiters.push(r)), close: () => server.close() })));
}
function crashObserver() {
	const executions = [];
	let crashResolve = null;
	const crashPromise = new Promise((r) => (crashResolve = r));
	const server = createServer((req, res) => {
		let body = "";
		req.on("data", (c) => (body += c));
		req.on("end", () => {
			try {
				const payload = body ? JSON.parse(body) : {};
				if (req.url === "/tool") executions.push(payload);
				else if (req.url === "/crash_point") crashResolve?.(payload);
			} catch {}
			res.end("ok");
		});
	});
	return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({
		url: "http://127.0.0.1:" + server.address().port,
		executions,
		waitCrashPoint: () => crashPromise,
		close: () => server.close(),
	})));
}
// RSS of an idle workerd running a trivial worker, to subtract from the arm's workerd peak.
async function idleWorkerd(dir) {
	const out = join(dir, "idle-workerd");
	mkdirSync(out, { recursive: true });
	writeFileSync(join(out, "idle.mjs"), 'export default { fetch() { return new Response("ok"); } };\n');
	writeFileSync(join(out, "config.capnp"), ['using Workerd = import "/workerd/workerd.capnp";', "const config :Workerd.Config = (", '  services = [(name = "main", worker = .worker)],', '  sockets = [(name = "http", address = "127.0.0.1:0", http = (), service = "main")],', ");", 'const worker :Workerd.Worker = (modules = [(name = "idle.mjs", esModule = embed "idle.mjs")], compatibilityDate = "2026-10-01");', ""].join("\n"));
	const server = await serve(join(out, "config.capnp"), out);
	await (await fetch(server.url)).text();
	const p = proc(server.proc.pid);
	await stop(server);
	return p;
}
const open = (server, extra = {}, object) => call(server, "/open", { store: spec.store, workload: WORKLOAD, enforce_2mib: ENFORCE_2MIB, serialize_body: SERIALIZE_BODY, ...extra }, object);

async function resumeOnce(server, at, first, extra = {}) {
	const p0 = proc(server.proc.pid);
	const t0 = performance.now();
	const firstAt = first.next();
	const opened = await open(server, { resume: true, probe: first.url, ...extra });
	const turnPromise = call(server, "/turn", { at });
	const firstMs = (await firstAt) - t0;
	const p1 = proc(server.proc.pid);
	const turn = await turnPromise;
	return {
		ms: firstMs,
		at: t0 + firstMs,
		rchar: (p1.rchar ?? 0) - (p0.rchar ?? 0),
		read_bytes: (p1.read_bytes ?? 0) - (p0.read_bytes ?? 0),
		rows_read: (opened.rows_read ?? 0) + (turn.rows_read ?? 0),
		bytes_read: (opened.bytes_read ?? 0) + (turn.bytes_read ?? 0),
		retention: turn.retention ?? null,
		max_single_value_bytes: Math.max(opened.max_single_value_bytes ?? 0, turn.max_single_value_bytes ?? 0),
		max_row_bound_bytes: Math.max(opened.max_row_bound_bytes ?? 0, turn.max_row_bound_bytes ?? 0),
		max_statement_bound_bytes: Math.max(opened.max_statement_bound_bytes ?? 0, turn.max_statement_bound_bytes ?? 0),
		do_2mib_violations: Math.max(opened.do_2mib_violations ?? 0, turn.do_2mib_violations ?? 0),
	};
}
async function evict(server, object = "agent") {
	await fetch(server.url + "/evict?object=" + object, { method: "POST", body: "{}" }).then((r) => r.text()).catch(() => {});
}

mkdirSync(work, { recursive: true });
const bundleDir = join(work, "bundle");
if (mode === "run" || mode === "start" || mode === "idle") {
	const t0 = performance.now();
	const cfg = config(await bundle(bundleDir), work);
	const inspector = mode === "run" ? await freePort() : 0;
	const server = await serve(cfg, work, { inspector });
	if (mode === "start") {
		await open(server);
		const ready = sinceMainMs();
		const exec = process.env.BENCH_T0_NS ? Number(BigInt(Date.now()) * 1000000n - BigInt(process.env.BENCH_T0_NS)) / 1e6 : undefined;
		const p = proc(server.proc.pid);
		await stop(server);
		emit(id({ main_to_ready_ms: ready, exec_to_ready_ms: exec, workerd_start_to_ready_ms: ready - t0, peak_rss_mb: p.hwm_kb / 1024 }));
	} else if (mode === "idle") {
		const K = Number(process.env.BENCH_IDLE_K ?? args.sessions ?? 1000);
		// Session = one Durable Object (one SQLite database), each opened with its harness and root conversation.
		await open(server, {}, "warm");
		await sleep(200);
		const before = proc(server.proc.pid).rss_kb;
		for (let i = 0; i < K; i += 50) await Promise.all(Array.from({ length: Math.min(50, K - i) }, (_, j) => open(server, {}, "s" + (i + j))));
		await sleep(500);
		const after = proc(server.proc.pid);
		await stop(server);
		emit(id({ idle_sessions: K, idle_kib_per_session: (after.rss_kb - before) / K, rss_kib_before: before, rss_kib_after: after.rss_kb, peak_rss_mb: after.hwm_kb / 1024, session_unit: "one Durable Object per session" }));
	} else {
		const idle = await idleWorkerd(work);
		const heap = await heapProbe(inspector, server.url + "/__gc_wake");
		const p0 = proc(server.proc.pid);
		const opened = await open(server);
		const ready = sinceMainMs();
		const times = [];
		const sums = { rows_read: 0, rows_written: 0, statements: 0, write_statements: 0, bytes_bound: 0 };
		let maxSingle = opened.max_single_value_bytes ?? 0;
		let maxRow = opened.max_row_bound_bytes ?? 0;
		let maxStmt = opened.max_statement_bound_bytes ?? 0;
		let violations = opened.do_2mib_violations ?? 0;
		let heapMax = 0, heapTotalMax = 0, sampling = 0, serializeMsTotal = 0;
		let exceeded128 = false, exceededTurn = null;
		let dnf = null;
		const l0 = performance.now();
		for (let at = 0; at < turns; at++) {
			const s = performance.now();
			try {
				const r = await call(server, "/turn", { at });
				times.push(performance.now() - s);
				for (const k of Object.keys(sums)) sums[k] += r[k] ?? 0;
				serializeMsTotal += r.serialize_ms ?? 0;
				maxSingle = Math.max(maxSingle, r.max_single_value_bytes ?? 0);
				maxRow = Math.max(maxRow, r.max_row_bound_bytes ?? 0);
				maxStmt = Math.max(maxStmt, r.max_statement_bound_bytes ?? 0);
				violations = Math.max(violations, r.do_2mib_violations ?? 0);
				const h0 = performance.now();
				const u = await heap.usage();
				heapMax = Math.max(heapMax, u.usedSize);
				heapTotalMax = Math.max(heapTotalMax, u.totalSize);
				sampling += performance.now() - h0;
				if (!exceeded128 && u.usedSize > ISOLATE_LIMIT_BYTES) {
					exceeded128 = true;
					exceededTurn = at;
					if (spec.store !== "mem" && ENFORCE_128MB) break;
				}
			} catch (err) {
				const msg = String(err?.message ?? err);
				if (msg.includes("SQLITE_TOOBIG")) {
					const mv = /binding value (\d+) bytes/.exec(msg);
					const mr = /row bound bytes (\d+) bytes/.exec(msg);
					maxSingle = Math.max(maxSingle, err.reply?.max_single_value_bytes ?? 0, mv ? Number(mv[1]) : 0);
					maxRow = Math.max(maxRow, err.reply?.max_row_bound_bytes ?? 0, mr ? Number(mr[1]) : 0, maxSingle);
					maxStmt = Math.max(maxStmt, err.reply?.max_statement_bound_bytes ?? 0, maxRow);
					violations = Math.max(violations, err.reply?.do_2mib_violations ?? 0, 1);
					dnf = { dnf: true, dnf_reason: "SQLITE_TOOBIG", dnf_turn: at };
					break;
				}
				throw err;
			}
		}
		const loop_s = (performance.now() - l0 - sampling) / 1000;
		const stats = dnf ? await call(server, "/stats").catch(() => ({})) : await call(server, "/stats");
		maxSingle = Math.max(maxSingle, stats.max_single_value_bytes ?? 0);
		maxRow = Math.max(maxRow, stats.max_row_bound_bytes ?? 0);
		maxStmt = Math.max(maxStmt, stats.max_statement_bound_bytes ?? 0);
		violations = Math.max(violations, stats.do_2mib_violations ?? 0);
		const p1 = proc(server.proc.pid);
		const heapGcSupported = await heap.collectGarbage();
		let heapRetained = null;
		if (heapGcSupported) {
			const u = await heap.usage();
			heapRetained = u.usedSize;
		}
		heap.close();
		await stop(server);
		const completed = times.length;
		const wb = (p1.wchar ?? 0) - (p0.wchar ?? 0);
		const rawTool = WORKLOAD === "T" ? rawToolBytesT(completed) : undefined;
		const semPayload = WORKLOAD === "T" ? semanticPayloadBytesT(completed) : undefined;
		const tStats = timing(times);
		const completedTurns = Math.max(completed, 1);
		const serialize_ms_mean = serializeMsTotal / completedTurns;
		const turn_ms_no_serialize_mean = (tStats.turn_ms_mean ?? 0) - serialize_ms_mean;
		const isoPeakMib = heapMax / MiB;
		emit(id({
			...tStats,
			serialize_body: SERIALIZE_BODY,
			serialize_ms_mean,
			turn_ms_no_serialize_mean,
			loop_s,
			...(dnf ? { ...dnf, completed_turns: completed } : {}),
			...(WORKLOAD === "T" ? {
				tool_calls_total: completed * CALLS_PER_TURN,
				raw_tool_bytes: rawTool,
				semantic_payload_bytes: semPayload,
				written_over_raw: spec.store === "mem" ? 0 : (rawTool > 0 ? wb / rawTool : 0),
				tool_exec_mode: "in_process",
			} : {}),
			// SPEC: for DO, write_bytes is workerd wchar (SQLite WAL frames and checkpoints); block_write_bytes is workerd's
			// /proc write_bytes before shutdown.
			write_bytes: wb, wchar: wb, block_write_bytes: (p1.write_bytes ?? 0) - (p0.write_bytes ?? 0),
			rows_written: spec.store === "sqlite" ? sums.rows_written + (opened.rows_written ?? 0) : undefined,
			rows_read: spec.store === "sqlite" ? sums.rows_read : undefined,
			rows_written_per_turn: spec.store === "sqlite" && completed ? sums.rows_written / completed : undefined,
			rows_read_per_turn: spec.store === "sqlite" && completed ? sums.rows_read / completed : undefined,
			statements: spec.store === "sqlite" ? sums.statements : undefined,
			write_statements: spec.store === "sqlite" ? sums.write_statements : undefined,
			bound_bytes: spec.store === "sqlite" ? sums.bytes_bound : undefined,
			max_single_value_bytes: spec.store === "sqlite" ? maxSingle : 0,
			max_row_bound_bytes: spec.store === "sqlite" ? maxRow : 0,
			max_statement_bound_bytes: spec.store === "sqlite" ? maxStmt : 0,
			do_2mib_violations: spec.store === "sqlite" ? violations : 0,
			do_2mib_compliant: dnf ? false : (spec.store === "sqlite" ? (maxSingle <= DO_SQLITE_VALUE_LIMIT && maxRow <= DO_SQLITE_VALUE_LIMIT && violations === 0) : true),
			disk_bytes_after_close: spec.store === "sqlite" ? dirBytes(join(work, "do")) : undefined,
			database_size: spec.store === "sqlite" ? stats.database_size : undefined,
			peak_rss_mb: p1.hwm_kb / 1024, server_peak_mb: (p1.hwm_kb - idle.hwm_kb) / 1024, client_peak_rss_mb: hwmMb(),
			isolate_limit_mib: ISOLATE_LIMIT_MIB,
			isolate_peak_mib: isoPeakMib,
			isolate_total_peak_mib: heapTotalMax / MiB,
			isolate_headroom_mib: ISOLATE_LIMIT_MIB - isoPeakMib,
			isolate_limit_exceeded: exceeded128,
			...(exceeded128 ? { isolate_limit_exceeded_turn: exceededTurn } : {}),
			heap_peak_mib: isoPeakMib,
			heap_total_peak_mib: heapTotalMax / MiB,
			heap_gc_supported: heapGcSupported,
			...(heapRetained !== null ? { heap_retained_mib: heapRetained / MiB, isolate_retained_mib: heapRetained / MiB } : {}),
			...(!dnf && exceeded128 && spec.store !== "mem" && ENFORCE_128MB ? {
				dnf: true,
				reason: "exceeded 128 MiB Cloudflare isolate memory limit (" + (Math.round(isoPeakMib * 1000) / 1000) + " MiB at turn " + exceededTurn + ")",
			} : {}),
			main_to_ready_ms: ready,
			model_requests: stats.model_requests,
			compactions: stats.compactions,
			compaction_turns: stats.compaction_turns,
			overflows: stats.overflows,
			max_input_tokens: stats.max_input_tokens,
		}));
	}
} else if (mode === "resume") {
	if (spec.store !== "sqlite") throw new Error("resume needs pi-do");
	const cfg = config(await bundle(bundleDir), work);
	const first = await probe();
	const spawnAt = performance.now();
	const server = await serve(cfg, work);
	const cold = await resumeOnce(server, turns, first, { expected_turns: WORKLOAD === "T" ? turns : 0 });
	await evict(server);
	const warm = await resumeOnce(server, turns + 1, first);
	await evict(server);
	const counted = await resumeOnce(server, turns + 2, first, { count_bytes: true });
	const p = proc(server.proc.pid);
	await stop(server);
	first.close();
	const maxSingle = Math.max(cold.max_single_value_bytes, warm.max_single_value_bytes, counted.max_single_value_bytes);
	const maxRow = Math.max(cold.max_row_bound_bytes, warm.max_row_bound_bytes, counted.max_row_bound_bytes);
	const maxStmt = Math.max(cold.max_statement_bound_bytes, warm.max_statement_bound_bytes, counted.max_statement_bound_bytes);
	const violations = Math.max(cold.do_2mib_violations, warm.do_2mib_violations, counted.do_2mib_violations);
	emit(id({
		resume_ms: cold.ms, main_to_ready_ms: cold.at, workerd_spawn_to_first_request_ms: cold.at - spawnAt,
		// SPEC: for DO, bytes read = bytes of every value the cursors return (measured in a third, untimed reopen).
		resume_read_bytes: counted.bytes_read, resume_rchar: cold.rchar, resume_block_read_bytes: cold.read_bytes, resume_rows_read: cold.rows_read,
		resume_warm_ms: warm.ms, resume_warm_read_bytes: counted.bytes_read, resume_warm_rchar: warm.rchar, resume_warm_rows_read: warm.rows_read,
		...(cold.retention ? {
			output_retention_ratio: cold.retention.output_retention_ratio,
			context_output_share: cold.retention.context_output_share,
			intact_outputs: cold.retention.intact_outputs,
			expected_outputs: cold.retention.expected_outputs,
			truncated_outputs: cold.retention.truncated_outputs,
			compacted_outputs: cold.retention.compacted_outputs,
		} : {}),
		max_single_value_bytes: maxSingle,
		max_row_bound_bytes: maxRow,
		max_statement_bound_bytes: maxStmt,
		do_2mib_violations: violations,
		do_2mib_compliant: maxSingle <= DO_SQLITE_VALUE_LIMIT && maxRow <= DO_SQLITE_VALUE_LIMIT && violations === 0,
		peak_rss_mb: p.hwm_kb / 1024,
	}));
} else if (mode === "crash") {
	if (spec.store !== "sqlite") throw new Error("crash needs pi-do");
	rmSync(work, { recursive: true, force: true });
	mkdirSync(work, { recursive: true });
	const cfg = config(await bundle(bundleDir), work);
	const observer = await crashObserver();
	const server1 = await serve(cfg, work);
	// Kill after Turn 2 Round 1 (post-edit External call, when mock sees turn=2, round=2)
	await open(server1, { workload: "T", enforce_2mib: ENFORCE_2MIB, observer: observer.url, crash_at: { turn: 2, round: 2 } });
	await call(server1, "/turn", { at: 0 });
	await call(server1, "/turn", { at: 1 });
	const t2 = call(server1, "/turn", { at: 2 }).catch(() => null);
	await observer.waitCrashPoint();
	await evict(server1);
	await stop(server1);
	await t2;

	const first = await probe();
	const server2 = await serve(cfg, work);
	const t0 = performance.now();
	const firstAt = first.next();
	const opened = await open(server2, { resume: true, probe: first.url, workload: "T", enforce_2mib: ENFORCE_2MIB, observer: observer.url, expected_turns: 2 });
	let idleRes = null, idleErr = null;
	const idlePromise = call(server2, "/wait_idle", {}).then((r) => (idleRes = r), (e) => (idleErr = String(e?.message ?? e)));
	const resumeMs = (await firstAt) - t0;
	await idlePromise;
	let t3Res = null, t3Err = null;
	try {
		t3Res = await call(server2, "/turn", { at: 3 });
	} catch (e) {
		t3Err = String(e?.message ?? e);
	}
	const stats = await call(server2, "/stats").catch(() => ({}));
	const p = proc(server2.proc.pid);
	await stop(server2);
	first.close();
	observer.close();

	const turn2R2Count = new Set(observer.executions.filter((e) => e.turn === 2 && e.round === 2).map((e) => e.call)).size;
	const parity = evaluateCrashParity({
		turn2Completed: !idleErr && turn2R2Count >= CALLS_PER_ROUND,
		turn3Completed: !t3Err && t3Res !== null,
		records: observer.executions,
		expectedTurns: 4,
	});
	const ret = idleRes?.retention ?? t3Res?.retention ?? null;
	const maxSingle = Math.max(opened.max_single_value_bytes ?? 0, idleRes?.max_single_value_bytes ?? 0, t3Res?.max_single_value_bytes ?? 0, stats.max_single_value_bytes ?? 0);
	const maxRow = Math.max(opened.max_row_bound_bytes ?? 0, idleRes?.max_row_bound_bytes ?? 0, t3Res?.max_row_bound_bytes ?? 0, stats.max_row_bound_bytes ?? 0);
	const maxStmt = Math.max(opened.max_statement_bound_bytes ?? 0, idleRes?.max_statement_bound_bytes ?? 0, t3Res?.max_statement_bound_bytes ?? 0, stats.max_statement_bound_bytes ?? 0);
	const violations = Math.max(opened.do_2mib_violations ?? 0, idleRes?.do_2mib_violations ?? 0, t3Res?.do_2mib_violations ?? 0, stats.do_2mib_violations ?? 0);
	emit(id({
		mode: "crash",
		workload: "T",
		turns: 4,
		...parity,
		...(idleErr ? { turn2_err: idleErr } : {}),
		...(t3Err ? { turn3_err: t3Err } : {}),
		output_retention_ratio: ret?.output_retention_ratio,
		context_output_share: ret?.context_output_share,
		intact_outputs: ret?.intact_outputs,
		expected_outputs: ret?.expected_outputs,
		truncated_outputs: ret?.truncated_outputs,
		compacted_outputs: ret?.compacted_outputs,
		resume_ms: resumeMs,
		max_single_value_bytes: maxSingle,
		max_row_bound_bytes: maxRow,
		max_statement_bound_bytes: maxStmt,
		do_2mib_violations: violations,
		do_2mib_compliant: maxSingle <= DO_SQLITE_VALUE_LIMIT && maxRow <= DO_SQLITE_VALUE_LIMIT && violations === 0,
		peak_rss_mb: p.hwm_kb / 1024,
	}));
} else throw new Error("unknown mode " + mode);
