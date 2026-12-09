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
export const CONTEXT_WINDOW_TOKENS = 200_000;
export const TOOL = "read";
export const TOOL_INPUT = { path: "docs/settlement-notes.txt" };
export const prompt = (turn) => filler("Turn " + turn + ": please read the settlement notes for batch " + turn + " and summarize", PROMPT_BYTES);
export const TOOL_OUTPUT = filler("Settlement notes v1.", TOOL_OUTPUT_BYTES);
export const ANSWER = filler("Summary: the batch settled on time.", ANSWER_BYTES);
function compactSummary(bytes) {
	let out = "## Goal\nCompaction summary: prior settlement batches reconciled.\n";
	for (let i = 1; Buffer.byteLength(out) < bytes; i++) out += "Batch " + String(i).padStart(4, "0") + " reconciled. ";
	return out.slice(0, bytes);
}
export const COMPACT_SUMMARY = compactSummary(COMPACT_SUMMARY_BYTES);
export const turnOf = (text) => Number(/^Turn (\d+):/.exec(text ?? "")?.[1] ?? -1);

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
