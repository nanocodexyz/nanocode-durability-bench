// ts-driver Durable Object arms on local workerd. One JSON line on stdout (SPEC.md), logs on stderr.
// node do/run.mjs --arm ts-do-gatelog|ts-do-mem --mode run|resume|fsync|idle|start|crash --turns N --work DIR
//   [--workload W|compact|T] [--compact-every 200] [--enforce-128mb|--allow-over-128mb] [--enforce-2mib|--allow-over-2mib]
// Bundles (do/nano.mjs + nanocode-ts dist + nanocode_wasm_gates.wasm) are built once by build.sh.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { COMPACT_EVERY_DEFAULT, normalizeWorkload, rawPayloadBytes, semanticPayloadBytes } from "../common/workload.mjs";
import { CALLS_PER_TURN, DO_SQLITE_VALUE_LIMIT, evaluateCrashParity, rawToolBytesT, semanticPayloadBytesT } from "../common/workload-t.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = resolve(HERE, "..");
const argv = process.argv.slice(2);
const flag = (name) => {
	const i = argv.indexOf("--" + name);
	return i >= 0 ? argv[i + 1] : undefined;
};
const has = (name) => argv.includes("--" + name);

const arm = flag("arm") ?? "ts-do-gatelog";
const mode = flag("mode") ?? "run";
const turns = Number(flag("turns") ?? 10);
const work = resolve(flag("work") ?? "/var/tmp/ndb-ts-do");
const WORKLOAD = normalizeWorkload(flag("workload") ?? process.env.BENCH_WORKLOAD ?? (mode === "crash" ? "T" : "W"));
const COMPACT_EVERY = Number(flag("compact-every") ?? process.env.BENCH_COMPACT_EVERY ?? COMPACT_EVERY_DEFAULT);
const MEM = arm === "ts-do-mem";
// The gate log arms keep fold snapshots, as nanocode-ts's App idle alarm does.
const SNAPSHOTS = arm === "ts-do-gatelog";
const ENFORCE_128MB = has("allow-over-128mb")
	? false
	: has("enforce-128mb")
		? true
		: (process.env.TS_DO_ENFORCE_128MB ?? "1") !== "0";
const ENFORCE_2MIB = has("allow-over-2mib")
	? false
	: has("enforce-2mib")
		? true
		: process.env.BENCH_ENFORCE_2MIB !== undefined
			? process.env.BENCH_ENFORCE_2MIB !== "0"
			: WORKLOAD === "T";

const ISOLATE_LIMIT_MIB = 128;
const MiB = 1024 * 1024;
const ISOLATE_LIMIT_BYTES = ISOLATE_LIMIT_MIB * MiB;

const DEFAULT_BUNDLE = join(ROOT, ".build", "do-bundle");
const BUNDLE = process.env.TS_DO_BUNDLE ?? DEFAULT_BUNDLE;
if (!existsSync(BUNDLE)) {
	throw new Error("bundle not found at " + BUNDLE + " (run build.sh)");
}
const log = (...m) => process.stderr.write("[ts-do] " + m.join(" ") + "\n");
const pins = (() => { try { return JSON.parse(readFileSync(join(BUNDLE, "pins.json"), "utf8")); } catch { return {}; } })();
const workerd = pins.workerd_bin ?? (await import("workerd")).default;

const storageDir = () => join(work, "do");

function config(dir, storage) {
	if (!MEM) mkdirSync(storage, { recursive: true });
	mkdirSync(join(dir, "bundle"), { recursive: true });
	for (const f of readdirSync(BUNDLE)) if (f !== "pins.json") copyFileSync(join(BUNDLE, f), join(dir, "bundle", f));
	const modules = JSON.parse(readFileSync(join(BUNDLE, "modules.json"), "utf8"));
	const services = ['    (name = "main", worker = .worker),'];
	if (!MEM) services.push('    (name = "storage", disk = (path = ' + JSON.stringify(storage) + ", writable = true)),");
	services.push('    (name = "internet", network = (allow = ["private", "local"])),');
	const workerLines = [
		"const worker :Workerd.Worker = (",
		"  modules = [" + modules.join(", ") + "],",
		'  compatibilityDate = "2026-10-01",',
		"  compatibilityFlags = [],",
	];
	if (MEM) {
		workerLines.push(
			'  bindings = [(name = "OBJ", durableObjectNamespace = "Obj")],',
			'  durableObjectNamespaces = [(className = "Obj", uniqueKey = "ndb-ts-do-mem")],',
			"  durableObjectStorage = (inMemory = void),",
		);
	} else {
		workerLines.push(
			'  bindings = [(name = "OBJ", durableObjectNamespace = "Obj")],',
			'  durableObjectNamespaces = [(className = "Obj", uniqueKey = "ndb-ts-do", enableSql = true)],',
			'  durableObjectStorage = (localDisk = "storage"),',
		);
	}
	workerLines.push('  globalOutbound = "internet",', ");", "");
	const text = [
		'using Workerd = import "/workerd/workerd.capnp";',
		"const config :Workerd.Config = (",
		"  services = [",
		...services,
		"  ],",
		'  sockets = [(name = "http", address = "127.0.0.1:0", http = (), service = "main")],',
		");",
		...workerLines,
	].join("\n");
	writeFileSync(join(dir, "bundle", "config.capnp"), text);
	return join(dir, "bundle", "config.capnp");
}

function serve(configFile, cwd, { inspector = 0, strace = null } = {}) {
	const flags = inspector ? ["--inspector-addr=127.0.0.1:" + inspector] : [];
	const argv = [workerd, "serve", configFile, "--experimental", "--control-fd=3", ...flags];
	const [cmd, ...rest] = strace ? ["strace", "-f", "-c", "-e", "trace=fsync,fdatasync,sync_file_range,msync", "-o", strace, ...argv] : argv;
	const t0 = performance.now();
	const proc = spawn(cmd, rest, { cwd, stdio: ["ignore", "pipe", "pipe", "pipe"] });
	let output = "";
	const gone = new AbortController();
	proc.on("exit", (code, signal) => gone.abort(new Error("workerd exited " + code + " " + signal)));
	proc.stdout.on("data", (c) => (output += c));
	proc.stderr.on("data", (c) => (output += c));
	if (process.env.TS_DO_LOG) proc.stdout.on("data", (c) => process.stderr.write(c));
	return new Promise((resolve, reject) => {
		let control = "";
		// workerd that never reports its http socket is a hang too (12-04: ts-do-mem N=1000 N=1000
		// sat with every thread in futex/epoll wait and no listener until the cell timeout). Fail it as a Hang, so a run
		// retries once and other modes fail fast instead of waiting out the bench's cell timeout.
		const startTimer = setTimeout(() => {
			const pid = strace ? children(proc.pid)[0] ?? proc.pid : proc.pid;
			let threads = "";
			try {
				threads = readdirSync("/proc/" + pid + "/task").map((t) => { try { return readFileSync("/proc/" + pid + "/task/" + t + "/comm", "utf8").trim() + ":" + readFileSync("/proc/" + pid + "/task/" + t + "/wchan", "utf8"); } catch { return t + ":?"; } }).join(", ");
			} catch {}
			// Under strace, SIGKILL on strace detaches workerd rather than killing it: kill the tracee too.
			if (pid !== proc.pid) try { process.kill(pid, "SIGKILL"); } catch {}
			proc.kill("SIGKILL");
			reject(new Hang("workerd did not listen within " + START_TIMEOUT_MS + " ms; pid " + pid + " threads " + threads + "; workerd log tail: " + output.slice(-1500)));
		}, START_TIMEOUT_MS);
		proc.stdio[3].on("data", (chunk) => {
			control += chunk;
			for (const line of control.split("\n")) {
				try {
					const e = JSON.parse(line);
					if (e.event === "listen" && e.socket === "http") {
						clearTimeout(startTimer);
						resolve({ url: "http://127.0.0.1:" + e.port, proc, traced: !!strace, pid: strace ? children(proc.pid)[0] ?? proc.pid : proc.pid, log: () => output, signal: gone.signal, t0, ready_ms: performance.now() - t0 });
					}
				} catch {}
			}
		});
		proc.on("error", (error) => { clearTimeout(startTimer); reject(error); });
		proc.on("exit", (code) => { clearTimeout(startTimer); reject(new Error("workerd exited " + code + "\n" + output)); });
	});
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
	const kb = (name) => Number(status.match(new RegExp(name + ":\\s+(\\d+) kB"))?.[1] ?? 0) * 1024;
	let cpu_ms = 0;
	try {
		const fields = readFileSync("/proc/" + pid + "/stat", "utf8").split(") ")[1].split(" ");
		cpu_ms = ((Number(fields[11]) + Number(fields[12])) * 1000) / 100;
	} catch {}
	return { ...io, hwm: kb("VmHWM"), rss: kb("VmRSS"), cpu_ms };
}

// A request workerd has not answered in TS_DO_CALL_TIMEOUT_MS (default 120 s; a turn takes milliseconds) is a hang:
// fail it with what workerd was doing instead of waiting out the bench's cell timeout. Twice (ts-do-mem N=100 and
// N=1000, third repeat, 12-04) a run's first /turn never came back after /open answered.
const CALL_TIMEOUT_MS = Number(process.env.TS_DO_CALL_TIMEOUT_MS ?? 120000);
// workerd reports its http socket within a second; TS_DO_START_TIMEOUT_MS (default 60 s) without it is a hang.
const START_TIMEOUT_MS = Number(process.env.TS_DO_START_TIMEOUT_MS ?? 60000);
class Hang extends Error {}
async function hangReport(server, path) {
	const a = proc(server.pid);
	await new Promise((r) => setTimeout(r, 1000));
	const b = proc(server.pid);
	return path + " unanswered after " + CALL_TIMEOUT_MS + " ms; workerd pid " + server.pid + " used " + r3(b.cpu_ms - a.cpu_ms) + " ms CPU in the next 1000 ms (" + (b.cpu_ms - a.cpu_ms > 500 ? "spinning" : "blocked") + "), rss " + r3(b.rss / MiB) + " MiB; workerd log tail: " + server.log().slice(-1500);
}
async function call(server, path, body, object) {
	const q = object ? "?object=" + encodeURIComponent(object) : "";
	const timeout = AbortSignal.timeout(CALL_TIMEOUT_MS);
	let response;
	try {
		response = await fetch(server.url + path + q, { method: body === undefined ? "GET" : "POST", signal: AbortSignal.any([server.signal, timeout]), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
	} catch (error) {
		if (timeout.aborted && !server.signal.aborted) throw new Hang(await hangReport(server, path));
		throw error;
	}
	const raw = await response.text();
	let reply;
	try { reply = JSON.parse(raw); } catch { reply = { error: raw + "\n" + server.log().slice(-4000) }; }
	if (reply.error) {
		const err = new Error(path + ": " + reply.error);
		err.reply = reply;
		throw err;
	}
	return reply;
}

function dirBytes(dir) {
	let total = 0;
	if (!existsSync(dir)) return 0;
	for (const e of readdirSync(dir, { withFileTypes: true, recursive: true })) if (e.isFile()) total += statSync(join(e.parentPath ?? e.path, e.name)).size;
	return total;
}

function probe() {
	const waiters = [];
	const server = createServer((req, res) => {
		req.on("data", () => {});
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

async function heapProbe(port) {
	const connect = () => new Promise((resolve, reject) => {
		const socket = new WebSocket("ws://127.0.0.1:" + port + "/main");
		socket.onopen = () => resolve(socket);
		socket.onerror = () => reject(new Error("inspector refused on port " + port));
	});
	let ws;
	for (let tries = 0; ; tries++) {
		try { ws = await connect(); break; } catch (error) { if (tries === 50) throw error; await new Promise((r) => setTimeout(r, 100)); }
	}
	let id = 0;
	const waiting = new Map();
	ws.onmessage = (m) => {
		const msg = JSON.parse(m.data);
		if (msg.id !== undefined && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
	};
	const send = (method, timeoutMs = 10000) => new Promise((resolve, reject) => {
		const n = ++id;
		const timer = setTimeout(() => { waiting.delete(n); reject(new Error("inspector did not answer " + method)); }, timeoutMs);
		waiting.set(n, (msg) => { clearTimeout(timer); resolve(msg); });
		ws.send(JSON.stringify({ id: n, method }));
	});
	const usage = async () => {
		const r = (await send("Runtime.getHeapUsage"))?.result ?? {};
		return { usedSize: r.usedSize ?? 0, totalSize: r.totalSize ?? 0 };
	};
	return {
		usage,
		// A full collection first, so the size read is what the isolate retains rather than what V8's
		// young generation has not collected yet.
		// workerd's inspector runs a message on the isolate's thread when the isolate next has work; with nothing to run
		// (a short run, or the Worker arms, whose requests leave no pending work) HeapProfiler.collectGarbage waits
		// for ever. kick() sends the isolate a request every 100 ms until the collection answers.
		retained: async (kick) => {
			const pumped = async (method) => {
				let done = false;
				const answer = send(method).finally(() => (done = true));
				while (kick && !done) {
					await Promise.race([answer.catch(() => {}), new Promise((r) => setTimeout(r, 100))]);
					if (!done) await kick().catch(() => {});
				}
				const msg = await answer;
				if (msg?.error) throw new Error("inspector rejected " + method + ": " + (msg.error.message ?? JSON.stringify(msg.error)));
				return msg;
			};
			await pumped("HeapProfiler.enable");
			await pumped("HeapProfiler.collectGarbage");
			return usage();
		},
		close: () => ws.close(),
	};
}

const freePort = () => new Promise((resolve) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });

// Under strace, SIGTERM goes to the traced workerd (strace keeps running until its tracee exits, then writes -c).
function children(pid) {
	const r = spawnSync("pgrep", ["-P", String(pid)], { encoding: "utf8" });
	return (r.stdout ?? "").trim().split(/\s+/).filter(Boolean).map(Number);
}
async function stop(server, signal = "SIGTERM") {
	if (server.proc.exitCode !== null) return;
	const exited = new Promise((r) => server.proc.once("exit", r));
	if (server.traced) for (const c of children(server.proc.pid)) process.kill(c, signal);
	server.proc.kill(signal);
	await exited;
}

// RSS of an idle workerd: a trivial worker after one request (the baseline server_peak_mb subtracts).
async function idleRss(dir) {
	const out = join(dir, "idle-workerd");
	mkdirSync(out, { recursive: true });
	writeFileSync(join(out, "idle.mjs"), 'export default { fetch() { return new Response("ok"); } };\n');
	writeFileSync(join(out, "config.capnp"), ['using Workerd = import "/workerd/workerd.capnp";', "const config :Workerd.Config = (", '  services = [(name = "main", worker = .worker)],', '  sockets = [(name = "http", address = "127.0.0.1:0", http = (), service = "main")],', ");", 'const worker :Workerd.Worker = (modules = [(name = "idle.mjs", esModule = embed "idle.mjs")], compatibilityDate = "2026-10-01");', ""].join("\n"));
	const server = await serve(join(out, "config.capnp"), out);
	await (await fetch(server.url)).text();
	const p = proc(server.pid);
	await stop(server);
	rmSync(out, { recursive: true, force: true });
	return p.rss;
}

const pct = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
const r3 = (x) => (x === null || x === undefined || Number.isNaN(x) ? null : Math.round(x * 1000) / 1000);
const identity = () => ({
	harness: "nanocode",
	version: pins.version ?? "unknown",
	arm,
	backend: MEM ? "memory" : "do",
	layout: "gatelog",
	guarantee: MEM ? "none" : "strict",
	mode,
	turns,
	workload: WORKLOAD,
	...(WORKLOAD === "compact" ? { compact_every: COMPACT_EVERY } : {}),
	...(SNAPSHOTS ? { gate_snapshots: true } : {}),
	storage: MEM
		? "pure in-memory GateShard (no SQLite, no persistence)"
		: "workerd localDisk (SQLite) on " + work,
});
const execToReady = (tReadyWall) => (process.env.BENCH_T0_NS ? r3((tReadyWall - Number(process.env.BENCH_T0_NS) / 1e6)) : undefined);

async function runTurns({ fsync }) {
	rmSync(work, { recursive: true, force: true });
	mkdirSync(work, { recursive: true });
	const idle = fsync ? 0 : await idleRss(work);
	const cfg = config(work, storageDir());
	const straceFile = fsync ? join(work, "strace.txt") : null;
	const inspector = fsync ? 0 : await freePort();
	const server = await serve(cfg, work, { inspector, strace: straceFile });
	log("workerd up", server.url, "pid", server.pid);
	const heap = inspector ? await heapProbe(inspector) : null;
	const p0 = proc(server.pid);
	const opened = await call(server, "/open", { resume: false, memory: MEM, snapshots: SNAPSHOTS, workload: WORKLOAD, enforce_2mib: ENFORCE_2MIB });
	log("opened");
	const p1 = proc(server.pid);
	const times = [];
	const sums = { rows_read: 0, rows_written: 0, statements: 0, write_statements: 0, bytes_bound: 0, requests: 0 };
	let maxSingle = opened.max_single_value_bytes ?? 0;
	let maxRow = opened.max_row_bound_bytes ?? 0;
	let maxStmt = opened.max_statement_bound_bytes ?? 0;
	let violations = opened.do_2mib_violations ?? 0;
	let heapMax = 0, heapTotalMax = 0, wasmMax = opened.wasm_bytes ?? 0, isoMax = 0, isoTotalMax = 0;
	let wasmNow = opened.wasm_bytes ?? 0;
	let compactionsRun = 0, compactionMsTotal = 0;
	let exceeded128 = false, exceededTurn = null;
	let dnf2mib = null;
	const t0 = performance.now();
	let sampling = 0;
	for (let at = 0; at < turns; at++) {
		const s = performance.now();
		let r;
		try {
			r = await call(server, "/turn", { at });
		} catch (err) {
			const msg = String(err?.message ?? err);
			if (msg.includes("SQLITE_TOOBIG")) {
				const mv = /binding value (\d+) bytes/.exec(msg);
				const mr = /row bound bytes (\d+) bytes/.exec(msg);
				maxSingle = Math.max(maxSingle, err.reply?.max_single_value_bytes ?? 0, mv ? Number(mv[1]) : 0);
				maxRow = Math.max(maxRow, err.reply?.max_row_bound_bytes ?? 0, mr ? Number(mr[1]) : 0, maxSingle);
				maxStmt = Math.max(maxStmt, err.reply?.max_statement_bound_bytes ?? 0, maxRow);
				violations = Math.max(violations, err.reply?.do_2mib_violations ?? 0, 1);
				dnf2mib = { dnf: true, dnf_reason: "SQLITE_TOOBIG", dnf_turn: at };
				log("SQLITE_TOOBIG at turn", at, "max_single_value_bytes=", maxSingle, "max_row_bound_bytes=", maxRow);
				break;
			}
			throw err;
		}
		if (fsync && at < 2) log("turn", at, performance.now() - s);
		times.push(performance.now() - s);
		for (const k of Object.keys(sums)) sums[k] += r[k] ?? 0;
		maxSingle = Math.max(maxSingle, r.max_single_value_bytes ?? 0);
		maxRow = Math.max(maxRow, r.max_row_bound_bytes ?? 0);
		maxStmt = Math.max(maxStmt, r.max_statement_bound_bytes ?? 0);
		violations = Math.max(violations, r.do_2mib_violations ?? 0);
		wasmMax = Math.max(wasmMax, r.wasm_bytes ?? 0);
		wasmNow = r.wasm_bytes ?? wasmNow;
		if (WORKLOAD === "compact" && COMPACT_EVERY > 0 && (at + 1) % COMPACT_EVERY === 0 && (at + 1) < turns) {
			const cs = performance.now();
			const cr = await call(server, "/compact", {});
			compactionMsTotal += performance.now() - cs;
			compactionsRun++;
			for (const k of Object.keys(sums)) sums[k] += cr[k] ?? 0;
			maxSingle = Math.max(maxSingle, cr.max_single_value_bytes ?? 0);
			maxRow = Math.max(maxRow, cr.max_row_bound_bytes ?? 0);
			maxStmt = Math.max(maxStmt, cr.max_statement_bound_bytes ?? 0);
			violations = Math.max(violations, cr.do_2mib_violations ?? 0);
			wasmMax = Math.max(wasmMax, cr.wasm_bytes ?? 0);
			wasmNow = cr.wasm_bytes ?? wasmNow;
		}
		if (heap) {
			const h0 = performance.now();
			const u = await heap.usage();
			heapMax = Math.max(heapMax, u.usedSize);
			heapTotalMax = Math.max(heapTotalMax, u.totalSize);
			const isoNow = u.usedSize + (r.wasm_bytes ?? 0);
			const isoTotalNow = u.totalSize + (r.wasm_bytes ?? 0);
			isoMax = Math.max(isoMax, isoNow);
			isoTotalMax = Math.max(isoTotalMax, isoTotalNow);
			sampling += performance.now() - h0;
			if (!exceeded128 && isoNow > ISOLATE_LIMIT_BYTES) {
				exceeded128 = true;
				exceededTurn = at;
				log("ISOLATE LIMIT EXCEEDED:", r3(isoNow / MiB), "MiB > 128 MiB at turn", at);
				if (!MEM && ENFORCE_128MB) break;
			}
		}
	}
	const completedCount = times.length;
	const completedTurns = Math.max(completedCount, 1);
	const loop = performance.now() - t0 - sampling;
	const p2 = proc(server.pid);
	// retained() pumps the isolate with /stats until the collection answers (Worker arms and N=1 included). Should the
	// inspector still stay silent, a short run (N<=5) or a 2 MiB DNF leaves the retained fields out; a longer one fails
	// (DNF), so the memory bar never quietly falls back to server_peak growth at the scoring N.
	const kept = heap ? await heap.retained(() => call(server, "/stats")).catch((error) => {
		if (!dnf2mib && completedCount > 5) throw error;
		console.error("[ts-do] retained heap not read after " + completedCount + "/" + turns + " turns: " + error.message);
		return null;
	}) : null;
	const heapGcSupported = kept !== null;
	const idled = SNAPSHOTS && !dnf2mib ? await idleSnapshot(server) : null;
	const stats = dnf2mib ? await call(server, "/stats").catch(() => ({})) : await call(server, "/stats");
	maxSingle = Math.max(maxSingle, stats.max_single_value_bytes ?? 0);
	maxRow = Math.max(maxRow, stats.max_row_bound_bytes ?? 0);
	maxStmt = Math.max(maxStmt, stats.max_statement_bound_bytes ?? 0);
	violations = Math.max(violations, stats.do_2mib_violations ?? 0);
	heap?.close();
	await stop(server);
	const sorted = [...times].sort((a, b) => a - b);
	const totalCompactions = Math.max(compactionsRun, Number(stats.compactions ?? 0));
	const rawPayload = WORKLOAD === "T" ? rawToolBytesT(completedCount) : rawPayloadBytes(turns, totalCompactions);
	const semanticPayload = WORKLOAD === "T" ? semanticPayloadBytesT(completedCount) : semanticPayloadBytes(turns, totalCompactions);
	const out = {
		...identity(),
		...(completedCount > 0 ? {
			turn_ms_mean: r3(times.reduce((a, b) => a + b, 0) / completedTurns),
			turn_ms_p50: r3(pct(sorted, 0.5)),
			turn_ms_p99: r3(pct(sorted, 0.99)),
		} : {}),
		loop_s: r3(loop / 1000),
		model_requests: Number(stats.model_requests ?? sums.requests),
		requests_per_turn: r3(sums.requests / completedTurns),
		rows_written: MEM ? 0 : sums.rows_written + (opened.rows_written ?? 0),
		rows_read: MEM ? 0 : sums.rows_read + (opened.rows_read ?? 0),
		statements: MEM ? 0 : sums.statements + (opened.statements ?? 0),
		write_statements: MEM ? 0 : sums.write_statements + (opened.write_statements ?? 0),
		bound_bytes: MEM ? 0 : sums.bytes_bound + (opened.bytes_bound ?? 0),
		rows_written_per_turn: MEM ? 0 : r3(sums.rows_written / completedTurns),
		rows_read_per_turn: MEM ? 0 : r3(sums.rows_read / completedTurns),
		statements_per_turn: MEM ? 0 : r3(sums.statements / completedTurns),
		bound_bytes_per_turn: MEM ? 0 : r3(sums.bytes_bound / completedTurns),
		open_rows_written: MEM ? 0 : (opened.rows_written ?? 0),
		max_single_value_bytes: MEM ? 0 : maxSingle,
		max_row_bound_bytes: MEM ? 0 : maxRow,
		max_statement_bound_bytes: MEM ? 0 : maxStmt,
		do_2mib_violations: MEM ? 0 : violations,
		do_2mib_compliant: dnf2mib ? false : (MEM ? true : (maxSingle <= DO_SQLITE_VALUE_LIMIT && maxRow <= DO_SQLITE_VALUE_LIMIT && violations === 0)),
		...(WORKLOAD === "T" ? {
			tool_calls_total: completedCount * CALLS_PER_TURN,
			raw_tool_bytes: rawPayload,
			tool_exec_mode: "in_process",
		} : {
			raw_payload_bytes: rawPayload,
		}),
		semantic_payload_bytes: semanticPayload,
		compactions: totalCompactions,
		...(stats.overflows !== undefined ? { overflows: Number(stats.overflows) } : {}),
		...(stats.max_input_tokens !== undefined ? { max_input_tokens: Number(stats.max_input_tokens) } : {}),
		...(WORKLOAD === "compact" || compactionsRun > 0 ? { compaction_ms_total: r3(compactionMsTotal) } : {}),
	};
	out.process_cpu_ms_per_turn = r3((p2.cpu_ms - p1.cpu_ms) / completedTurns);
	if (!fsync) {
		const wb = MEM ? 0 : ((p2.wchar ?? 0) - (p0.wchar ?? 0));
		Object.assign(out, {
			write_bytes: wb,
			wchar: wb,
			block_write_bytes: MEM ? 0 : ((p2.write_bytes ?? 0) - (p0.write_bytes ?? 0)),
			write_bytes_per_turn: MEM ? 0 : r3(((p2.wchar ?? 0) - (p1.wchar ?? 0)) / completedTurns),
			block_write_bytes_per_turn: MEM ? 0 : r3(((p2.write_bytes ?? 0) - (p1.write_bytes ?? 0)) / completedTurns),
			...(WORKLOAD === "T" ? { written_over_raw: MEM ? 0 : (rawPayload > 0 ? r3(wb / rawPayload) : 0) } : (!MEM && rawPayload > 0 ? { write_amp: r3(wb / rawPayload) } : {})),
			peak_rss_mb: r3(p2.hwm / MiB), workerd_rss_end_mb: r3(p2.rss / MiB), idle_workerd_rss_mb: r3(idle / MiB),
			server_peak_mb: r3((p2.hwm - idle) / MiB),
			isolate_limit_mib: ISOLATE_LIMIT_MIB,
			isolate_peak_mib: r3(isoMax / MiB),
			isolate_total_peak_mib: r3(isoTotalMax / MiB),
			isolate_headroom_mib: r3(ISOLATE_LIMIT_MIB - isoMax / MiB),
			isolate_limit_exceeded: exceeded128,
			heap_peak_mib: r3(heapMax / MiB),
			heap_total_peak_mib: r3(heapTotalMax / MiB),
			wasm_peak_mib: r3(wasmMax / MiB),
			heap_gc_supported: heapGcSupported,
			...(kept ? { heap_retained_mib: r3(kept.usedSize / MiB), isolate_retained_mib: r3((kept.usedSize + wasmNow) / MiB) } : {}),
		});
		if (dnf2mib) {
			out.dnf = true;
			out.dnf_reason = "SQLITE_TOOBIG";
			out.dnf_turn = dnf2mib.dnf_turn;
			out.completed_turns = completedCount;
			out.do_2mib_compliant = false;
		} else if (exceeded128) {
			out.isolate_limit_exceeded_turn = exceededTurn;
			if (!MEM && ENFORCE_128MB) {
				out.dnf = true;
				out.reason = "exceeded 128 MiB Cloudflare isolate memory limit (" + out.isolate_peak_mib + " MiB at turn " + exceededTurn + ")";
			}
		}
	} else {
		const text = readFileSync(straceFile, "utf8");
		const calls = {};
		for (const line of text.split("\n")) {
			const m = line.trim().split(/\s+/);
			if (m.length >= 5 && /^(fsync|fdatasync|sync_file_range|msync)$/.test(m.at(-1))) calls[m.at(-1)] = Number(m[3]);
		}
		out.fsyncs = Object.values(calls).reduce((a, b) => a + b, 0);
		out.fsync_calls = calls;
		out.fsyncs_per_turn = r3(out.fsyncs / completedTurns);
		out.note = "fsyncs: strace -f -c over workerd's whole life (start, open, N turns, SIGTERM); timings under strace";
		if (dnf2mib) {
			out.dnf = true;
			out.dnf_reason = "SQLITE_TOOBIG";
			out.dnf_turn = dnf2mib.dnf_turn;
			out.completed_turns = completedCount;
			out.do_2mib_compliant = false;
		}
	}
	// The close (the idle step after the turn loop): SQL rows it wrote and read, and its one /idle fetch.
	if (idled) Object.assign(out, { idle_ms: idled.ms, idle_rows_written: idled.rows_written, idle_rows_read: idled.rows_read, idle_bound_bytes: idled.bytes_bound, idle_do_rpcs: 1 });
	out.disk_bytes_after_close = MEM ? 0 : dirBytes(storageDir());
	out.db_rows = MEM ? {} : stats.rows;
	if (stats.queries) out.db_queries = stats.queries;
	out.database_size = MEM ? 0 : stats.database_size;
	return out;
}

// The session goes idle after its turns, as nanocode-ts's Cloudflare App does on its idle
// alarm (gateSnapshots): the runtime is disposed and the gate log keeps a fold snapshot for the next cold open.
async function idleSnapshot(server) {
	const t0 = performance.now();
	const idled = await call(server, "/idle", {});
	return { ms: r3(performance.now() - t0), rows_written: idled.rows_written, rows_read: idled.rows_read, bytes_bound: idled.bytes_bound };
}

async function resumeOnce(server, at, first, extra = {}) {
	const pa = proc(server.pid);
	const t0 = performance.now();
	const firstAt = first.next();
	const opened = await call(server, "/open", { resume: true, probe: first.url, snapshots: SNAPSHOTS, workload: WORKLOAD, enforce_2mib: ENFORCE_2MIB, ...extra });
	const openMs = performance.now() - t0;
	const turnPromise = call(server, "/turn", { at });
	const firstMs = (await firstAt) - t0;
	const turn = await turnPromise;
	const turnMs = performance.now() - t0;
	const pb = proc(server.pid);
	return {
		open_ms: openMs,
		first_request_ms: firstMs,
		first_turn_ms: turnMs,
		rows_read: (opened.rows_read ?? 0) + (turn.rows_read ?? 0),
		open_rows_read: opened.rows_read ?? 0,
		value_bytes: (opened.bytes_read ?? 0) + (turn.bytes_read ?? 0),
		read_bytes: (pb.read_bytes ?? 0) - (pa.read_bytes ?? 0),
		rchar: (pb.rchar ?? 0) - (pa.rchar ?? 0),
		rss: pb.rss,
		retention: turn.retention ?? null,
		max_single_value_bytes: Math.max(opened.max_single_value_bytes ?? 0, turn.max_single_value_bytes ?? 0),
		max_row_bound_bytes: Math.max(opened.max_row_bound_bytes ?? 0, turn.max_row_bound_bytes ?? 0),
		max_statement_bound_bytes: Math.max(opened.max_statement_bound_bytes ?? 0, turn.max_statement_bound_bytes ?? 0),
		do_2mib_violations: Math.max(opened.do_2mib_violations ?? 0, turn.do_2mib_violations ?? 0),
	};
}

async function resume() {
	if (MEM) throw new Error("ts-do-mem has no durable store to resume");
	const cfg = join(work, "bundle", "config.capnp");
	if (!existsSync(cfg)) throw new Error("resume: " + work + " holds no previous run");
	config(work, storageDir());
	const at = (() => { const m = readFileSync(join(work, "turns"), "utf8"); return Number(m.trim()); })();
	const first = await probe();
	const server = await serve(cfg, work);
	const cold = await resumeOnce(server, at, first, { expected_turns: WORKLOAD === "T" ? at : 0 });
	const coldTotal = cold.first_request_ms + server.ready_ms;
	if (SNAPSHOTS) await idleSnapshot(server);
	await fetch(server.url + "/evict", { method: "POST", body: "{}" }).then((r) => r.text()).catch(() => {});
	const warm = await resumeOnce(server, at + 1, first);
	if (SNAPSHOTS) await idleSnapshot(server);
	await fetch(server.url + "/evict", { method: "POST", body: "{}" }).then((r) => r.text()).catch(() => {});
	const counted = await resumeOnce(server, at + 2, first, { count_bytes: true });
	await stop(server);
	first.close();
	writeFileSync(join(work, "turns"), String(at + 3));
	const maxSingle = Math.max(cold.max_single_value_bytes, warm.max_single_value_bytes, counted.max_single_value_bytes);
	const maxRow = Math.max(cold.max_row_bound_bytes, warm.max_row_bound_bytes, counted.max_row_bound_bytes);
	const maxStmt = Math.max(cold.max_statement_bound_bytes, warm.max_statement_bound_bytes, counted.max_statement_bound_bytes);
	const violations = Math.max(cold.do_2mib_violations, warm.do_2mib_violations, counted.do_2mib_violations);
	return {
		...identity(), turns: at,
		resume_ms: r3(cold.first_request_ms), main_to_ready_ms: r3(server.ready_ms + cold.open_ms),
		resume_from_exec_ms: r3(coldTotal), workerd_ready_ms: r3(server.ready_ms), resume_open_ms: r3(cold.open_ms), resume_first_turn_ms: r3(cold.first_turn_ms),
		resume_read_bytes: counted.value_bytes, resume_block_read_bytes: cold.read_bytes, resume_rchar: cold.rchar, resume_rows_read: cold.rows_read, resume_open_rows_read: cold.open_rows_read,
		resume_warm_ms: r3(warm.first_request_ms), resume_warm_open_ms: r3(warm.open_ms), resume_warm_first_turn_ms: r3(warm.first_turn_ms),
		resume_warm_read_bytes: counted.value_bytes, resume_warm_rchar: warm.rchar, resume_warm_rows_read: warm.rows_read,
		resume_workerd_rss_mb: r3(cold.rss / MiB),
		...(cold.retention?.skipped ? { retention_skipped: cold.retention.skipped, retention_body_bytes: cold.retention.bytes } : cold.retention ? {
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
		note: "cold = new workerd (caches dropped by the orchestrator); resume_ms = /open sent to the first model request of turn N+1; main_to_ready_ms = workerd exec to /open answered; warm = after ctx.abort() in the same workerd; read_bytes = bytes of every value the cursors return in open + first turn (a third, untimed counted reopen)",
	};
}

async function crash() {
	if (MEM) throw new Error("ts-do-mem has no durable store for crash recovery");
	rmSync(work, { recursive: true, force: true });
	mkdirSync(work, { recursive: true });
	const cfg = config(work, storageDir());
	const observer = await crashObserver();
	const server1 = await serve(cfg, work);
	// Kill after Turn 2 Round 1 (post-edit External call, when mock sees turn=2, round=2)
	await call(server1, "/open", { resume: false, memory: false, snapshots: SNAPSHOTS, workload: "T", enforce_2mib: ENFORCE_2MIB, observer: observer.url, crash_at: { turn: 2, round: 2 } });
	await call(server1, "/turn", { at: 0 });
	await call(server1, "/turn", { at: 1 });
	const t2 = call(server1, "/turn", { at: 2 }).catch(() => null);
	await observer.waitCrashPoint();
	await stop(server1, "SIGKILL");
	await t2;

	const first = await probe();
	const server2 = await serve(cfg, work);
	const t0 = performance.now();
	const firstAt = first.next();
	const opened = await call(server2, "/open", { resume: true, probe: first.url, memory: false, snapshots: SNAPSHOTS, workload: "T", enforce_2mib: ENFORCE_2MIB, observer: observer.url, expected_turns: 2 });
	let t2Res = null, t2Err = null;
	let resumeMs = null;
	firstAt.then((ts) => { if (resumeMs === null) resumeMs = ts - t0; }).catch(() => {});
	const t2Promise = call(server2, "/turn", { at: 2, resume_existing: true }).then((r) => (t2Res = r), (e) => (t2Err = String(e?.message ?? e)));
	await t2Promise;
	if (t2Res?.skipped_lost_turn) t2Err = "no pending turn on reopen (store lost in-flight turn 2)";
	let t3Res = null, t3Err = null;
	try {
		t3Res = await call(server2, "/turn", { at: 3 });
	} catch (e) {
		t3Err = String(e?.message ?? e);
	}
	if (resumeMs === null) {
		const ts = await Promise.race([firstAt, new Promise((r) => setTimeout(() => r(performance.now()), 500))]);
		resumeMs = ts - t0;
	}
	const stats = await call(server2, "/stats").catch(() => ({}));
	const p = proc(server2.pid);
	await stop(server2);
	first.close();
	observer.close();

	const parity = evaluateCrashParity({
		turn2Completed: !t2Err && t2Res !== null && !t2Res.skipped_lost_turn,
		turn3Completed: !t3Err && t3Res !== null,
		records: observer.executions,
		expectedTurns: 4,
	});
	const ret = t2Res?.retention ?? t3Res?.retention ?? null;
	const maxSingle = Math.max(opened.max_single_value_bytes ?? 0, t2Res?.max_single_value_bytes ?? 0, t3Res?.max_single_value_bytes ?? 0, stats.max_single_value_bytes ?? 0);
	const maxRow = Math.max(opened.max_row_bound_bytes ?? 0, t2Res?.max_row_bound_bytes ?? 0, t3Res?.max_row_bound_bytes ?? 0, stats.max_row_bound_bytes ?? 0);
	const maxStmt = Math.max(opened.max_statement_bound_bytes ?? 0, t2Res?.max_statement_bound_bytes ?? 0, t3Res?.max_statement_bound_bytes ?? 0, stats.max_statement_bound_bytes ?? 0);
	const violations = Math.max(opened.do_2mib_violations ?? 0, t2Res?.do_2mib_violations ?? 0, t3Res?.do_2mib_violations ?? 0, stats.do_2mib_violations ?? 0);
	return {
		...identity(),
		mode: "crash",
		workload: "T",
		turns: 4,
		...(t2Res?.pending_before !== undefined ? { pending_turns_on_reopen: t2Res.pending_before } : {}),
		...parity,
		...(t2Err ? { turn2_err: t2Err } : {}),
		...(t3Err ? { turn3_err: t3Err } : {}),
		...(ret?.skipped ? { retention_skipped: ret.skipped, retention_body_bytes: ret.bytes } : {}),
		output_retention_ratio: ret?.output_retention_ratio,
		context_output_share: ret?.context_output_share,
		intact_outputs: ret?.intact_outputs,
		expected_outputs: ret?.expected_outputs,
		truncated_outputs: ret?.truncated_outputs,
		compacted_outputs: ret?.compacted_outputs,
		resume_ms: r3(resumeMs),
		max_single_value_bytes: maxSingle,
		max_row_bound_bytes: maxRow,
		max_statement_bound_bytes: maxStmt,
		do_2mib_violations: violations,
		do_2mib_compliant: maxSingle <= DO_SQLITE_VALUE_LIMIT && maxRow <= DO_SQLITE_VALUE_LIMIT && violations === 0,
		peak_rss_mb: r3(p.hwm / MiB),
	};
}

async function idle() {
	const K = Number(process.env.BENCH_IDLE_K ?? 1000);
	rmSync(work, { recursive: true, force: true });
	mkdirSync(work, { recursive: true });
	const cfg = config(work, storageDir());
	const server = await serve(cfg, work);
	await call(server, "/stats", undefined, "base");
	await new Promise((r) => setTimeout(r, 200));
	const r0 = proc(server.pid).rss;
	for (let i = 0; i < K; i++) await call(server, "/open", { resume: false, memory: MEM, workload: WORKLOAD }, "idle-" + i);
	await new Promise((r) => setTimeout(r, 200));
	const rK = proc(server.pid).rss;
	await stop(server);
	return { ...identity(), turns: 0, idle_k: K, idle_kib_per_session: r3((rK - r0) / K / 1024), idle_rss_0_mb: r3(r0 / MiB), idle_rss_k_mb: r3(rK / MiB), note: "K sessions = K opened nanocode-ts runtimes in one workerd, no turns; baseline = the same workerd after one request without a runtime" };
}

async function start() {
	rmSync(work, { recursive: true, force: true });
	mkdirSync(work, { recursive: true });
	const cfg = config(work, storageDir());
	const server = await serve(cfg, work);
	await call(server, "/open", { resume: false, memory: MEM, snapshots: SNAPSHOTS, workload: WORKLOAD });
	const ready = performance.now();
	const wall = Date.now();
	await stop(server);
	return { ...identity(), turns: 0, main_to_ready_ms: r3(ready - server.t0), workerd_ready_ms: r3(server.ready_ms), exec_to_ready_ms: execToReady(wall), note: "main_to_ready_ms = workerd exec to the first session's /open answered on a new store" };
}

let out;
if (mode === "run" || mode === "fsync") {
	// One retry on a hang, from a new store and a new workerd; the row says so (hang_retried) with the first report.
	try {
		out = await runTurns({ fsync: mode === "fsync" });
	} catch (error) {
		if (!(error instanceof Hang)) throw error;
		log("HANG, retrying once:", error.message);
		spawnSync("pkill", ["-KILL", "-f", join(work, "bundle", "config.capnp")]);
		out = await runTurns({ fsync: mode === "fsync" });
		out.hang_retried = 1;
		out.hang_report = error.message.slice(0, 600);
	}
	writeFileSync(join(work, "turns"), String(turns));
} else if (mode === "resume") out = await resume();
else if (mode === "crash") out = await crash();
else if (mode === "idle") out = await idle();
else if (mode === "start") out = await start();
else throw new Error("unknown mode " + mode);
console.log(JSON.stringify(out));
process.exit(0);
