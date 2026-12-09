#!/usr/bin/env bash
# run.sh --arm A --mode M --turns N --work DIR [--workload W|compact|T] [--compact-every K] [--enforce-128mb|--allow-over-128mb] [--enforce-2mib|--allow-over-2mib]:
# one JSON line on stdout (SPEC.md), logs on stderr.
set -euo pipefail
cd "$(dirname "$0")"
ARM=; MODE=; TURNS=; WORK=; EXTRA=()
while [ $# -gt 0 ]; do
  case "$1" in
    --arm) ARM=$2; shift 2 ;;
    --mode) MODE=$2; shift 2 ;;
    --turns) TURNS=$2; shift 2 ;;
    --work) WORK=$2; shift 2 ;;
    --workload|--compact-every) EXTRA+=("$1" "$2"); shift 2 ;;
    --enforce-128mb|--allow-over-128mb|--enforce-2mib|--allow-over-2mib) EXTRA+=("$1"); shift ;;
    *) echo "run.sh: unknown argument $1" >&2; exit 2 ;;
  esac
done
[ -n "$WORK" ] || { echo "run.sh: --work DIR is required" >&2; exit 2; }
WORK=$(realpath -m -- "$WORK")
case "$PWD/" in "${WORK%/}/"*) echo "run.sh: --work $WORK is the driver directory or one of its parents" >&2; exit 2 ;; esac
case "$ARM" in
  ts-do-*|ts-cf-*) exec node do/run.mjs --arm "$ARM" --mode "$MODE" --turns "$TURNS" --work "$WORK" "${EXTRA[@]}" ;;
  ts-vercel-*) exec node --expose-gc --disable-warning=ExperimentalWarning vercel/run.mjs --arm "$ARM" --mode "$MODE" --turns "$TURNS" --work "$WORK" "${EXTRA[@]}" ;;
  *) echo "run.sh: unknown arm $ARM" >&2; exit 2 ;;
esac
