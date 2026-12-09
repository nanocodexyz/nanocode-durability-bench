// Merge a run line with strace -c counts: fsyncs = fsync + fdatasync + sync_file_range + msync calls (every process).
import { readFileSync } from "node:fs";
const [line, trace] = process.argv.slice(2).map((f) => readFileSync(f, "utf8"));
const run = JSON.parse(line.trim().split("\n").pop());
const breakdown = {};
for (const l of trace.split("\n")) {
  const m = /^\s*[\d.]+\s+[\d.]+\s+\d+\s+(\d+)(?:\s+\d+)?\s+(fsync|fdatasync|sync_file_range|msync)\s*$/.exec(l);
  if (m) breakdown[m[2]] = Number(m[1]);
}
const fsyncs = Object.values(breakdown).reduce((a, b) => a + b, 0);
process.stdout.write(JSON.stringify({ ...run, mode: "fsync", fsyncs, fsync_breakdown: breakdown, fsyncs_per_turn: Math.round((fsyncs / Math.max(1, run.turns)) * 1000) / 1000 }) + "\n");
