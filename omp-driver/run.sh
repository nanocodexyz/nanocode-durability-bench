#!/usr/bin/env bash
# run.sh --arm A --mode M --turns N --work DIR: one JSON line on stdout (last line), logs on stderr.
set -euo pipefail
export BENCH_T0_NS=$(date +%s%N)
DRIVER="$(cd "$(dirname "$0")" && pwd)"
cd "$DRIVER"
ARM="" MODE="" TURNS="1" WORK=""
while [ $# -gt 0 ]; do
  case "$1" in
    --arm) ARM="$2"; shift 2;;
    --mode) MODE="$2"; shift 2;;
    --turns) TURNS="$2"; shift 2;;
    --work) WORK="$2"; shift 2;;
    *) echo "run.sh: unknown argument $1" >&2; exit 2;;
  esac
done
[ -n "$ARM" ] && [ -n "$MODE" ] && [ -n "$WORK" ] || { echo "usage: run.sh --arm A --mode M --turns N --work DIR" >&2; exit 2; }
BUN="${BUN:-$(command -v bun || echo "$HOME/.bun/bin/bun")}"
[ -x "$BUN" ] || { echo "run.sh: bun not found (run build.sh)" >&2; exit 1; }
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
# Keep everything omp writes under --work: its config root is $HOME/.omp (logs, session-owner locks), which Bun
# resolves from HOME at startup, so it is set here rather than in drive.ts. drive.ts also points the agent dir
# (agent.db, models.db, ...) at $WORK/agent. Bun's transpiler cache stays in the driver dir (warmed by build.sh), so
# every run starts with the same warm cache.
export HOME="$WORK/home"
mkdir -p "$HOME"
export BUN_RUNTIME_TRANSPILER_CACHE_PATH="$DRIVER/.bun-transpiler-cache"
export NO_COLOR=1

if [ "$MODE" = "fsync" ]; then
  command -v strace >/dev/null || { echo "run.sh: strace not installed" >&2; exit 1; }
  OUT="$(strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync -o "$WORK/strace.txt" \
    "$BUN" drive.ts --arm "$ARM" --mode run --report-mode fsync --turns "$TURNS" --work "$WORK")"
  LINE="$(printf '%s\n' "$OUT" | tail -n 1)"
  exec "$BUN" -e '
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
exec "$BUN" drive.ts --arm "$ARM" --mode "$MODE" --turns "$TURNS" --work "$WORK"
