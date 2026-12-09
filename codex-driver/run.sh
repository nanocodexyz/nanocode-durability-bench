#!/usr/bin/env bash
# run.sh --arm A --mode M --turns N --work DIR [--workload W|H|T|failure] [--scenario S]: one JSON line on stdout (last line), logs on stderr.
set -euo pipefail
export BENCH_T0_NS=$(date +%s%N)
DRIVER="$(cd "$(dirname "$0")" && pwd)"
cd "$DRIVER"
ARM="" MODE="" TURNS="1" WORK="" WORKLOAD="" SCENARIO="" COMPACT_EVERY="200"
while [ $# -gt 0 ]; do
  case "$1" in
    --arm) ARM="$2"; shift 2;;
    --mode) MODE="$2"; shift 2;;
    --turns) TURNS="$2"; shift 2;;
    --work) WORK="$2"; shift 2;;
    --workload) WORKLOAD="$2"; shift 2;;
    --scenario) SCENARIO="$2"; shift 2;;
    --compact-every) COMPACT_EVERY="$2"; shift 2;;
    *) echo "run.sh: unknown argument $1" >&2; exit 2;;
  esac
done
[ -n "$ARM" ] && [ -n "$MODE" ] && [ -n "$WORK" ] || { echo "usage: run.sh --arm A --mode M --turns N --work DIR [--workload W|H|T|failure]" >&2; exit 2; }
if [ -z "$WORKLOAD" ]; then
  if [ -n "${BENCH_WORKLOAD:-}" ]; then
    WORKLOAD="$BENCH_WORKLOAD"
  elif [ "$MODE" = "crash" ]; then
    WORKLOAD="T"
  else
    WORKLOAD="W"
  fi
fi
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"

if [ "$WORKLOAD" = "F" ] || [ "$WORKLOAD" = "f" ] || [ "$WORKLOAD" = "failure" ] || [ "$WORKLOAD" = "workload-f" ]; then
  [ -x ../workload-f/wf_tool ] || cc -O2 -o ../workload-f/wf_tool ../workload-f/wf_tool.c
  NODE="${NODE:-node}"
  SC="${SCENARIO:-${BENCH_SCENARIO:-f1}}"
  if [ "$MODE" = "fsync" ]; then
    command -v strace >/dev/null || { echo "run.sh: strace not installed" >&2; exit 1; }
    TRACE="$WORK/strace.txt"
    OUT="$WORK/fsync-run.json"
    strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync -o "$TRACE" \
      "$NODE" drive-f.mjs --arm "$ARM" --mode run --turns "$TURNS" --work "$WORK/store" --workload failure --scenario "$SC" > "$OUT"
    exec "$NODE" fsync.mjs "$OUT" "$TRACE"
  fi
  exec "$NODE" drive-f.mjs --arm "$ARM" --mode "$MODE" --turns "$TURNS" --work "$WORK" --workload failure --scenario "$SC"
fi

if [ "$WORKLOAD" = "T" ] || [ "$WORKLOAD" = "t" ] || [ "$WORKLOAD" = "workload-t" ] || [ "$WORKLOAD" = "heavy" ]; then
  [ -x ./wt_emit ] || cc -O2 -o ./wt_emit ../workload-t/wt_emit.c
  NODE="${NODE:-node}"
  if [ "$MODE" = "fsync" ]; then
    command -v strace >/dev/null || { echo "run.sh: strace not installed" >&2; exit 1; }
    TRACE="$WORK/strace.txt"
    OUT="$WORK/fsync-run.json"
    strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync -o "$TRACE" \
      "$NODE" drive-t.mjs --arm "$ARM" --mode run --turns "$TURNS" --work "$WORK/store" --workload T > "$OUT"
    exec "$NODE" fsync.mjs "$OUT" "$TRACE"
  fi
  exec "$NODE" drive-t.mjs --arm "$ARM" --mode "$MODE" --turns "$TURNS" --work "$WORK" --workload T
fi

case "$WORKLOAD" in
  W|w|default|uncompacted) WL="W" ;;
  H|h|hetero|heterogeneous) WL="H" ;;
  *) echo "run.sh: workload $WORKLOAD not supported (expected W, H, T, or failure)" >&2; exit 2 ;;
esac

if [ "$MODE" = "fsync" ]; then
  command -v strace >/dev/null || { echo "run.sh: strace not installed" >&2; exit 1; }
  OUT="$(strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync -o "$WORK/strace.txt" \
    node drive.mjs --arm "$ARM" --mode run --report-mode fsync --turns "$TURNS" --work "$WORK" --workload "$WL" --compact-every "$COMPACT_EVERY")"
  LINE="$(printf '%s\n' "$OUT" | tail -n 1)"
  exec node -e '
    const fs = require("node:fs");
    const line = JSON.parse(process.argv[1]);
    const breakdown = { fsync: 0, fdatasync: 0, sync_file_range: 0, msync: 0 };
    for (const row of fs.readFileSync(process.argv[2], "utf8").split("\n")) {
      const f = row.trim().split(/\s+/);
      const name = f[f.length - 1];
      if (name in breakdown && f.length >= 5) breakdown[name] = Number(f[3]);
    }
    line.fsyncs = Object.values(breakdown).reduce((a, b) => a + b, 0);
    line.fsync_breakdown = breakdown;
    process.stdout.write(JSON.stringify(line) + "\n");
  ' "$LINE" "$WORK/strace.txt"
fi
exec node drive.mjs --arm "$ARM" --mode "$MODE" --turns "$TURNS" --work "$WORK" --workload "$WL" --compact-every "$COMPACT_EVERY"
