// Workload W and measurement helpers shared by the JS drivers (pi-driver, fx-driver, omp-driver each keep a copy of
// this file so a driver directory stands alone). filler() is a byte-for-byte port of nanocode-driver/src/main.rs.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const WORDS = ["ledger", "settlement", "payout", "invoice", "batch", "transfer", "account", "routing", "currency", "balance", "receipt", "merchant", "network", "fee", "window", "report"];
// Rust: at = seed.len(); loop { push ' ' + words[at % 16]; at = at.wrapping_mul(31).wrapping_add(7) } (usize).
// 16 divides 2^64, so at % 16 follows (at % 16) * 31 + 7 mod 16 exactly. All text is ASCII, so chars == bytes.
export function filler(seed, bytes) {
	let text = seed;
	let at = Buffer.byteLength(seed) % 16;
	while (text.length < bytes) {
		text += " " + WORDS[at];
		at = (at * 31 + 7) % 16;
	}
	return text.slice(0, bytes);
}
export const PROMPT_BYTES = 200;
export const TOOL_OUTPUT_BYTES = 1200;
export const ANSWER_BYTES = 300;
export const COMPACT_SUMMARY_BYTES = 600;
export const CONTEXT_WINDOW_TOKENS = 200000;
export const CONTEXT_LENGTH_EXCEEDED = JSON.stringify({
	error: {
		message: "Your input exceeds the context window of this model. Please adjust your input and try again.",
		type: "invalid_request_error",
		param: "input",
		code: "context_length_exceeded",
	},
});
export const TOOL = "read";
export const TOOL_INPUT = { path: "docs/settlement-notes.txt" };
export const prompt = (turn) => filler("Turn " + turn + ": please read the settlement notes for batch " + turn + " and summarize", PROMPT_BYTES);
export const TOOL_OUTPUT = filler("Settlement notes v1.", TOOL_OUTPUT_BYTES);
export const ANSWER = filler("Summary: the batch settled on time.", ANSWER_BYTES);
export const COMPACT_SUMMARY = filler("Compaction summary: prior settlement batches reconciled.", COMPACT_SUMMARY_BYTES);
export const turnOf = (text) => Number(/^Turn (\d+):/.exec(text ?? "")?.[1] ?? -1);

const HETERO_DIRS = [
	"crates/runtime/gates/src", "crates/core/gatelog/src", "crates/store/sqlite/src", "crates/store/pg/src",
	"services/ledger/internal", "services/settlement/pkg", "services/router/handlers", "packages/worker/src",
	"packages/durable/src", "packages/sync/src", "cmd/sequencer/rpc", "cmd/validator/net",
	"apps/console/server", "apps/gateway/edge", "lib/consensus/wal", "lib/telemetry/export",
];
const HETERO_MODULES = [
	"checkpoint", "reconciler", "dispatcher", "compactor", "validator", "sequencer", "wal_reader", "snapshot",
	"batcher", "verifier", "router", "scheduler", "journal", "ingestor", "indexer", "flusher",
];
const HETERO_VERBS = [
	"apply", "verify", "commit", "replay", "flush", "dispatch", "reconcile", "decode",
	"encode", "compact", "promote", "drain", "acquire", "seal", "checkpoint", "recover",
];
const HETERO_NOUNS = [
	"frame", "segment", "batch", "epoch", "cursor", "envelope", "receipt", "digest",
	"shard", "window", "lease", "manifest", "snapshot", "delta", "record", "cursor_page",
];
const HETERO_SERVICES = [
	"gate-writer", "wal-sync", "tx-router", "batch-settler", "state-fold", "edge-proxy",
	"rpc-ingest", "pg-pool", "sqlite-host", "blob-store", "event-bus", "lease-mgr",
];
const HETERO_LEVELS = ["INFO", "WARN", "ERROR", "DEBUG"];
const HETERO_ERRORS = [
	"deadline exceeded waiting for quorum",
	"checksum mismatch on tail frame",
	"busy timeout acquiring write lease",
	"sequence gap detected during replay",
	"connection reset by upstream peer",
	"page cache pressure above watermark",
	"codec dictionary version skew",
	"stale fencing token rejected",
	"wal checkpoint deferred by active reader",
	"backpressure threshold crossed",
	"snapshot header crc verification failed",
	"partial write recovered from journal",
];
const HETERO_REGIONS = ["us-east-1", "us-west-2", "eu-central-1", "eu-west-1", "ap-northeast-1", "ap-southeast-1", "us-central-1", "ca-central-1"];
const HETERO_STATUS = [200, 201, 202, 204, 409, 429, 502, 503];
const HETERO_EXTS = ["rs", "ts", "go"];

// Deterministic unique 1,200-byte realistic code + structured log output for Workload H (byte-for-byte port of nanocode-driver/src/main.rs).
export function heteroToolOutput(turn) {
	const t = Number(turn) >>> 0;
	let state = (Math.imul(t, 0x9e3779b9) + 0x85ebca6b) >>> 0;
	if (state === 0) state = 0x6d2b79f5;
	const nextU32 = () => {
		let x = state;
		x = (x ^ (x << 13)) >>> 0;
		x = (x ^ (x >>> 17)) >>> 0;
		x = (x ^ (x << 5)) >>> 0;
		state = x;
		return x;
	};
	const pick = (arr) => arr[nextU32() % arr.length];
	const range = (lo, hi) => lo + (nextU32() % (hi - lo));
	const hex8 = () => nextU32().toString(16).padStart(8, "0");
	const hexWords = (n) => {
		let s = "";
		for (let i = 0; i < n; i++) s += hex8();
		return s;
	};
	const pad2 = (n) => String(n).padStart(2, "0");
	const pad3 = (n) => String(n).padStart(3, "0");

	nextU32();
	nextU32();

	const lang = t % 3;
	const ext = HETERO_EXTS[lang];
	const dir = pick(HETERO_DIRS);
	const modName = pick(HETERO_MODULES);
	const verb = pick(HETERO_VERBS);
	const noun = pick(HETERO_NOUNS);
	const lineStart = range(12, 640);
	const lineEnd = lineStart + range(18, 48);
	const commit = hexWords(5);

	let out = "// path: " + dir + "/" + modName + "." + ext + ":" + lineStart + "-" + lineEnd + " commit=" + commit + " seq=" + turn + "\n";

	const limit = range(64, 4096);
	const timeoutMs = range(50, 2500);
	const retries = range(1, 8);
	const shard = range(0, 64);
	const tag = hex8();
	const errMsg = pick(HETERO_ERRORS);
	const svc = pick(HETERO_SERVICES);
	const region = pick(HETERO_REGIONS);

	if (lang === 0) {
		out +=
			"pub async fn " + verb + "_" + noun + "(ctx: &mut Context, shard: u16, limit: usize) -> Result<u64, Error> {\n" +
			'    let token = format!("' + svc + "-" + region + "-" + tag + '");\n' +
			"    let deadline_ms = " + timeoutMs + "_u64;\n" +
			"    if limit > " + limit + " || shard == " + shard + " {\n" +
			'        return Err(Error::new("' + errMsg + '", token, deadline_ms));\n' +
			"    }\n" +
			"    let mut applied = 0_u64;\n" +
			"    for attempt in 0.." + retries + " {\n" +
			"        applied = ctx.commit_frame(shard, attempt, limit).await?;\n" +
			"    }\n" +
			"    Ok(applied)\n" +
			"}\n";
	} else if (lang === 1) {
		out +=
			"export async function " + verb + "_" + noun + "(ctx: Context, shard: number, limit: number): Promise<number> {\n" +
			'  const token = "' + svc + "-" + region + "-" + tag + '";\n' +
			"  const deadlineMs = " + timeoutMs + ";\n" +
			"  if (limit > " + limit + " || shard === " + shard + ") {\n" +
			'    throw new Error("' + errMsg + ': " + token + " (" + deadlineMs + "ms)");\n' +
			"  }\n" +
			"  let applied = 0;\n" +
			"  for (let attempt = 0; attempt < " + retries + "; attempt++) {\n" +
			"    applied = await ctx.commitFrame(shard, attempt, limit);\n" +
			"  }\n" +
			"  return applied;\n" +
			"}\n";
	} else {
		out +=
			"func (c *Context) " + verb + "_" + noun + "(shard uint16, limit int) (uint64, error) {\n" +
			'    token := "' + svc + "-" + region + "-" + tag + '"\n' +
			"    deadlineMs := " + timeoutMs + "\n" +
			"    if limit > " + limit + " || shard == " + shard + " {\n" +
			'        return 0, fmt.Errorf("' + errMsg + ': %s (%dms)", token, deadlineMs)\n' +
			"    }\n" +
			"    var applied uint64\n" +
			"    for attempt := 0; attempt < " + retries + "; attempt++ {\n" +
			"        applied = c.CommitFrame(shard, attempt, limit)\n" +
			"    }\n" +
			"    return applied, nil\n" +
			"}\n";
	}

	let iter = 0;
	while (out.length < TOOL_OUTPUT_BYTES) {
		const mon = 1 + (nextU32() % 12);
		const day = 1 + (nextU32() % 28);
		const hr = nextU32() % 24;
		const min = nextU32() % 60;
		const sec = nextU32() % 60;
		const ms = nextU32() % 1000;
		const lvl = pick(HETERO_LEVELS);
		const req = hexWords(2);
		if (iter % 2 === 0) {
			const span = hex8();
			const lsvc = pick(HETERO_SERVICES);
			const lverb = pick(HETERO_VERBS);
			const lnoun = pick(HETERO_NOUNS);
			const status = pick(HETERO_STATUS);
			const latWhole = range(0, 450);
			const latFrac = range(0, 1000);
			const bytes = range(128, 65536);
			const ip3 = range(1, 255);
			const ip4 = range(1, 255);
			const port = range(4000, 9999);
			out += "2026-" + pad2(mon) + "-" + pad2(day) + "T" + pad2(hr) + ":" + pad2(min) + ":" + pad2(sec) + "." + pad3(ms) + "Z " +
				lvl + " svc=" + lsvc + " op=" + lverb + "_" + lnoun + " req=" + req + " span=" + span + " status=" + status +
				" lat_ms=" + latWhole + "." + pad3(latFrac) + " bytes=" + bytes + " peer=10.42." + ip3 + "." + ip4 + ":" + port + "\n";
		} else {
			const ldir = pick(HETERO_DIRS);
			const lmod = pick(HETERO_MODULES);
			const lline = range(10, 950);
			const lerr = pick(HETERO_ERRORS);
			const lret = range(0, 6);
			const lshard = range(0, 64);
			out += "2026-" + pad2(mon) + "-" + pad2(day) + "T" + pad2(hr) + ":" + pad2(min) + ":" + pad2(sec) + "." + pad3(ms) + "Z " +
				lvl + " src=" + ldir + "/" + lmod + "." + ext + ":" + lline + " req=" + req + ' msg="' + lerr + '" retry=' + lret + " shard=" + lshard + "\n";
		}
		iter++;
	}
	return out.slice(0, TOOL_OUTPUT_BYTES - 1) + "\n";
}

export function normalizeWorkload(raw) {
	const s = String(raw ?? "W").toLowerCase();
	if (s === "w" || s === "default" || s === "uncompacted") return "W";
	if (s === "h" || s === "hetero" || s === "heterogeneous") return "H";
	if (s === "t" || s === "workload-t" || s === "heavy") return "T";
	throw new Error("unknown --workload " + raw + " (expected W, H, or T)");
}

export function parseArgs(argv = process.argv.slice(2)) {
	const out = {};
	for (let i = 0; i < argv.length; i++) {
		if (!argv[i].startsWith("--")) continue;
		const next = argv[i + 1];
		out[argv[i].slice(2)] = next === undefined || next.startsWith("--") ? "1" : argv[++i];
	}
	return out;
}
export function procIo() {
	const out = {};
	for (const line of readFileSync("/proc/self/io", "utf8").split("\n")) {
		const [k, v] = line.split(": ");
		if (k) out[k] = Number(v);
	}
	return out;
}
const statusKb = (name) => Number(readFileSync("/proc/self/status", "utf8").match(new RegExp(name + ":\\s+(\\d+) kB"))?.[1] ?? 0);
export const hwmMb = () => statusKb("VmHWM") / 1024;
export const rssKb = () => statusKb("VmRSS");
// ms since this process started (performance.timeOrigin is the process start in Node and Bun).
export const sinceMainMs = () => performance.now();
export function dirBytes(path) {
	if (!existsSync(path)) return 0;
	const st = statSync(path);
	if (!st.isDirectory()) return st.size;
	let total = 0;
	for (const e of readdirSync(path, { withFileTypes: true, recursive: true })) if (e.isFile()) total += statSync(join(e.parentPath ?? e.path, e.name)).size;
	return total;
}
const r3 = (x) => Math.round(x * 1000) / 1000;
export function timing(times) {
	if (!times.length) return {};
	const sorted = [...times].sort((a, b) => a - b);
	const pct = (p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];
	return { turn_ms_mean: times.reduce((a, b) => a + b, 0) / times.length, turn_ms_p50: pct(0.5), turn_ms_p99: pct(0.99) };
}
export function emit(fields) {
	const out = {};
	for (const [k, v] of Object.entries(fields)) {
		if (v === undefined || v === null || (typeof v === "number" && !Number.isFinite(v))) continue;
		out[k] = typeof v === "number" && !Number.isInteger(v) ? r3(v) : v;
	}
	process.stdout.write(JSON.stringify(out) + "\n");
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Let pending work settle and collect garbage (when run with --expose-gc) before an RSS sample.
export async function settle() {
	for (let i = 0; i < 3; i++) {
		await new Promise((r) => setImmediate(r));
		globalThis.gc?.();
	}
	await sleep(50);
}
