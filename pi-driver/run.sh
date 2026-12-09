#!/usr/bin/env bash
# run.sh --arm A --mode run|resume|fsync|idle|start|crash --turns N --work DIR [--workload W|H|T|failure] [--scenario S]: one JSON line on stdout.
set -euo pipefail
cd "$(dirname "$0")"
ARM= MODE=run TURNS=100 WORK= WORKLOAD="${BENCH_WORKLOAD:-}" SCENARIO="${BENCH_SCENARIO:-}" EXTRA=()
while [ $# -gt 0 ]; do
  case "$1" in
    --arm) ARM=$2; shift 2 ;;
    --mode) MODE=$2; shift 2 ;;
    --turns) TURNS=$2; shift 2 ;;
    --work) WORK=$2; shift 2 ;;
    --workload) WORKLOAD=$2; EXTRA+=("$1" "$2"); shift 2 ;;
    --scenario) SCENARIO=$2; EXTRA+=("$1" "$2"); shift 2 ;;
    --compact-every) shift 2 ;;
    --enforce-2mib|--allow-over-2mib) EXTRA+=("$1"); shift ;;
    *) echo "unknown argument $1" >&2; exit 2 ;;
  esac
done
[ -n "$ARM" ] && [ -n "$WORK" ] || { echo "usage: run.sh --arm A --mode M --turns N --work DIR" >&2; exit 2; }
mkdir -p "$WORK"
WORK=$(cd "$WORK" && pwd)
NODE=${NODE:-node}

if [ "$WORKLOAD" = "F" ] || [ "$WORKLOAD" = "f" ] || [ "$WORKLOAD" = "failure" ] || [ "$WORKLOAD" = "workload-f" ]; then
  SC="${SCENARIO:-${BENCH_SCENARIO:-f1}}"
  if [ "$MODE" = fsync ]; then
    TRACE="$WORK/strace.txt"
    OUT="$WORK/fsync-run.json"
    strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync -o "$TRACE" \
      $NODE --expose-gc drive-f.mjs --arm "$ARM" --mode run --turns "$TURNS" --work "$WORK/store" --workload failure --scenario "$SC" > "$OUT"
    exec $NODE fsync.mjs "$OUT" "$TRACE"
  fi
  export BENCH_T0_NS=$(date +%s%N)
  exec $NODE --expose-gc drive-f.mjs --arm "$ARM" --mode "$MODE" --turns "$TURNS" --work "$WORK" --workload failure --scenario "$SC"
fi

case "$ARM" in pi-do*) SCRIPT=do-run.mjs ;; *) SCRIPT=drive.mjs ;; esac
if [ "$MODE" = fsync ]; then
  TRACE="$WORK/strace.txt"
  OUT="$WORK/fsync-run.json"
  strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync -o "$TRACE" \
    $NODE --expose-gc $SCRIPT --arm "$ARM" --mode run --turns "$TURNS" --work "$WORK/store" "${EXTRA[@]}" > "$OUT"
  exec $NODE fsync.mjs "$OUT" "$TRACE"
fi
export BENCH_T0_NS=$(date +%s%N)
exec $NODE --expose-gc $SCRIPT --arm "$ARM" --mode "$MODE" --turns "$TURNS" --work "$WORK" "${EXTRA[@]}"
