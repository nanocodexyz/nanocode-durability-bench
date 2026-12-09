#!/usr/bin/env bash
# run.sh --arm A --mode run|resume|fsync|idle|start --turns N --work DIR: one JSON line on stdout (SPEC.md).
cd "$(dirname "$0")" && exec python3 -I run.py "$@"
