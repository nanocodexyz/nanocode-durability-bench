#!/usr/bin/env bash
# run.sh --arm A --mode run|resume|fsync|idle|start --turns N --work DIR -> one JSON line on stdout (SPEC.md).
set -euo pipefail
cd "$(dirname "$0")"
BIN=$PWD/target/release/allen-driver
arm="" mode="" turns="" work=""
while [ $# -gt 0 ]; do
  case "$1" in
    --arm) arm=$2; shift 2 ;;
    --mode) mode=$2; shift 2 ;;
    --turns) turns=$2; shift 2 ;;
    --work) work=$2; shift 2 ;;
    *) echo "run.sh: unknown argument $1" >&2; exit 2 ;;
  esac
done
[ -n "$arm" ] && [ -n "$mode" ] && [ -n "$turns" ] && [ -n "$work" ] || { echo "usage: run.sh --arm A --mode M --turns N --work DIR" >&2; exit 2; }
mkdir -p "$work"
if [ "$mode" = fsync ]; then
  # The run mode under strace; fsyncs = every fsync/fdatasync/sync_file_range/msync call of every thread, incl. close.
  st=$(mktemp) js=$(mktemp)
  trap 'rm -f "$st" "$js"' EXIT
  strace -f -c -o "$st" -e trace=fsync,fdatasync,sync_file_range,msync "$BIN" --arm "$arm" --mode run --turns "$turns" --work "$work" > "$js"
  python3 - "$st" "$js" <<'PY'
import json, sys
calls = {}
for line in open(sys.argv[1]):
    t = line.split()
    if len(t) >= 5 and t[-1] in ("fsync", "fdatasync", "sync_file_range", "msync"):
        calls[t[-1]] = int(t[3])
o = json.loads([l for l in open(sys.argv[2]) if l.strip().startswith("{")][-1])
o["mode"] = "fsync"
o["fsyncs"] = sum(calls.values())
o["fsync_calls"] = calls
print(json.dumps(o))
PY
  exit 0
fi
export BENCH_T0_NS=$(date +%s%N)
exec "$BIN" --arm "$arm" --mode "$mode" --turns "$turns" --work "$work"
