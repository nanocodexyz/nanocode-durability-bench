#!/usr/bin/env bash
# run.sh --arm A --mode M --turns N --work DIR: one JSON line on stdout (the last line), logs on stderr.
set -euo pipefail
cd "$(dirname "$0")"
[ -x "$HOME/.local/node/bin/node" ] && ! command -v node >/dev/null && export PATH="$HOME/.local/node/bin:$PATH"
ARM= MODE= TURNS= WORK=
while [ $# -gt 0 ]; do
  case "$1" in
    --arm) ARM=$2; shift 2 ;;
    --mode) MODE=$2; shift 2 ;;
    --turns) TURNS=$2; shift 2 ;;
    --work) WORK=$2; shift 2 ;;
    *) echo "run.sh: unknown argument $1" >&2; exit 2 ;;
  esac
done
[ -n "$ARM" ] && [ -n "$MODE" ] && [ -n "$WORK" ] || { echo "usage: run.sh --arm A --mode M --turns N --work DIR" >&2; exit 2; }
TURNS=${TURNS:-1}
mkdir -p "$WORK"
export BENCH_T0_NS=$(date +%s%N)
NODE_FLAGS=()
[ "$MODE" = idle ] && NODE_FLAGS+=(--expose-gc)
if [ "$MODE" != fsync ]; then
  exec node "${NODE_FLAGS[@]}" drive.mjs --arm "$ARM" --mode "$MODE" --turns "$TURNS" --work "$WORK"
fi
# fsync: the run mode under strace, counting sync calls across every thread and child.
command -v strace >/dev/null || { echo "run.sh: strace not found" >&2; exit 1; }
OUT=$(strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync -o "$WORK/strace.txt" \
  node drive.mjs --arm "$ARM" --mode run --turns "$TURNS" --work "$WORK")
LINE=$(printf '%s\n' "$OUT" | tail -n 1)
STRACE_FILE="$WORK/strace.txt" LINE="$LINE" node -e '
const fs = require("fs");
const line = JSON.parse(process.env.LINE);
const counts = { fsync: 0, fdatasync: 0, sync_file_range: 0, msync: 0 };
// strace -c rows: "% time  seconds  usecs/call  calls  [errors]  syscall"; calls is the 4th column.
for (const row of fs.readFileSync(process.env.STRACE_FILE, "utf8").split("\n")) {
  const f = row.trim().split(/\s+/);
  if (f.length >= 5 && f[f.length - 1] in counts) counts[f[f.length - 1]] = Number(f[3]);
}
line.mode = "fsync";
line.fsyncs = Object.values(counts).reduce((a, b) => a + b, 0);
line.fsync_breakdown = counts;
process.stdout.write(JSON.stringify(line) + "\n");
'
