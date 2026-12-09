#!/usr/bin/env bash
# Box-local adapter over the pre-SPEC nanocode-driver CLI (--config mem|durable|jsonl --turns --dir --resume
# --idle-sessions). Maps SPEC modes onto it and renames fields. Deviations: resume_ms is time to session ready (not to
# the first model request); resume_warm is a second process with a warm page cache; start = run with --turns 0
# (main_to_ready_ms); idle exists only for the in-memory store.
set -euo pipefail
cd "$(dirname "$0")"
BIN=$PWD/target/release/nanocode-driver
arm="" mode="" turns="" work=""
while [ $# -gt 0 ]; do case "$1" in --arm) arm=$2;; --mode) mode=$2;; --turns) turns=$2;; --work) work=$2;; *) exit 2;; esac; shift 2; done
extra=()
case "$arm" in
  nc-mem) cfg=mem ;;
  nc-rowstore-sqlite-process) cfg=durable ;;
  nc-rowstore-sqlite-strict) cfg=durable; extra=(--sqlite-synchronous FULL) ;;
  nc-jsonl-strict) cfg=jsonl ;;
  *) echo "unknown arm $arm" >&2; exit 2 ;;
esac
mkdir -p "$work"
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
case "$mode" in
  run|start) n=$turns; [ "$mode" = start ] && n=0
    "$BIN" --config $cfg "${extra[@]}" --turns $n --dir "$work" > $t/a ;;
  fsync) strace -f -c -o $t/st -e trace=fsync,fdatasync,sync_file_range,msync "$BIN" --config $cfg "${extra[@]}" --turns $turns --dir "$work" > $t/a ;;
  resume) "$BIN" --config $cfg "${extra[@]}" --resume "$work" > $t/a; "$BIN" --config $cfg "${extra[@]}" --resume "$work" > $t/b ;;
  idle) [ $cfg = mem ] || { echo "idle: in-memory only" >&2; exit 3; }; "$BIN" --idle-sessions ${BENCH_IDLE_K:-1000} --dir "$work" > $t/a ;;
  *) exit 2 ;;
esac
python3 - "$arm" "$mode" "$turns" "$t" <<'PY'
import json, os, sys
arm, mode, turns, t = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
last = lambda f: json.loads([l for l in open(f) if l.strip().startswith("{")][-1])
o = last(t + "/a")
ident = {"nc-mem": ("memory", "memory", "none"), "nc-rowstore-sqlite-process": ("sqlite", "rowstore", "process"),
         "nc-rowstore-sqlite-strict": ("sqlite", "rowstore", "strict"), "nc-jsonl-strict": ("jsonl", "journal", "strict")}[arm]
r = {"harness": "nanocode", "version": o.get("commit"), "arm": arm, "backend": ident[0], "layout": ident[1],
     "guarantee": ident[2], "mode": mode, "turns": turns, "adapter": "core-lane pre-SPEC CLI"}
if mode in ("run", "fsync"):
    for k in ("turn_ms_p50", "turn_ms_p99", "wchar", "peak_rss_mb", "main_to_ready_ms"):
        if o.get(k) is not None: r[k] = o[k]
    r["turn_ms_mean"] = (o["turn_ms_p50"] if turns == 1 else round(o["total_s"] * 1000 / turns, 3)) if turns else None  # total_s has 1 ms resolution
    r["loop_s"] = o.get("total_s")
    if ident[0] != "memory":
        r["write_bytes"] = o.get("write_bytes"); r["disk_bytes_after_close"] = o.get("disk_bytes_after_close")
if mode == "fsync":
    calls = {}
    for line in open(t + "/st"):
        x = line.split()
        if len(x) >= 5 and x[-1] in ("fsync", "fdatasync", "sync_file_range", "msync"): calls[x[-1]] = int(x[3])
    r["fsyncs"] = sum(calls.values()); r["fsync_calls"] = calls
if mode == "start":
    r["main_to_ready_ms"] = o.get("main_to_ready_ms"); r["peak_rss_mb"] = o.get("peak_rss_mb")
if mode == "resume":
    w = last(t + "/b")
    for k in ("resume_ms", "main_to_ready_ms", "resume_read_bytes", "resume_rchar", "peak_rss_mb"): r[k] = o.get(k)
    r["resume_warm_ms"] = w.get("resume_ms"); r["resume_warm_read_bytes"] = w.get("resume_read_bytes")
    r["resume_warm_rchar"] = w.get("resume_rchar"); r["resume_warm_kind"] = "second process, warm page cache"
if mode == "idle":
    r["idle_kib_per_session"] = o.get("kib_per_session"); r["peak_rss_mb"] = o.get("peak_rss_mb")
print(json.dumps({k: v for k, v in r.items() if v is not None}))
PY
