#!/usr/bin/env bash
# run.sh --arm A --mode run|resume|fsync --turns N --work DIR: one JSON line (SPEC.md) from vercel-driver's own
# nc.ts / pi.ts output, renamed to the SPEC fields. Deviations: resume_ms = ready (modules loaded, harness built) ->
# the resumed turn done (the whole turn, not only to its first model request); resume_warm_* = a second process on a
# warm page cache (these scripts open once per process); fsync = strace -f -c around node; no idle/start modes; no
# in-memory arm (pi.ts has none, nc.ts has none), so overhead is not computed for these arms.
set -euo pipefail
cd "$(dirname "$0")"
HERE=$(pwd)
ARM=; MODE=; TURNS=; WORK=
WORKLOAD="${BENCH_WORKLOAD:-W}"; COMPACT_EVERY="${BENCH_COMPACT_EVERY:-200}"
while [ $# -gt 0 ]; do
  case "$1" in --arm) ARM=$2;; --mode) MODE=$2;; --turns) TURNS=$2;; --work) WORK=$2;; --workload) WORKLOAD=$2;; --compact-every) COMPACT_EVERY=$2;; *) echo "run.sh: unknown argument $1" >&2; exit 2;; esac
  shift 2
done
case "$WORKLOAD" in
  W|w|default|uncompacted) WORKLOAD="W" ;;
  *) echo "vercel-driver/run.sh: unsupported --workload $WORKLOAD (only W is supported)" >&2; exit 2 ;;
esac
mkdir -p "$WORK"; WORK=$(cd "$WORK" && pwd)
export NANOCODE_TS=$(cat .ndb-nanocode-ts)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
ST=(strace -f -c -o "$T/st" -e trace=fsync,fdatasync,sync_file_range,msync)
nc() { node --disable-warning=ExperimentalWarning "$HERE/nanocode/nc.ts" "$@" --gates --wasm dist/nanocode_wasm_gates.wasm; }
pi() { (cd "$HERE/pi" && node --disable-warning=ExperimentalWarning pi.ts "$@"); }
fx() { (cd "$HERE/fx" && node --disable-warning=ExperimentalWarning fx.ts "$@"); }
export OMP_PG_URL=${OMP_PG_URL:-postgres://${PGUSER:-h2h}@${PGHOST:-127.0.0.1}:${PGPORT:-5544}/postgres}
BUN=$(command -v bun || echo "$HOME/.bun/bin/bun")
omp() { (cd "$HERE/omp" && HOME="$WORK.home" BUN_RUNTIME_TRANSPILER_CACHE_PATH="$HERE/omp/.bun-transpiler-cache" NO_COLOR=1 "$BUN" omp.ts "$@"); }
mkdir -p "$WORK.home"
case "$ARM:$MODE" in
  vercel-nc-gatelog:run) nc run --turns "$TURNS" --dir "$WORK" > "$T/a" ;;
  vercel-nc-gatelog:fsync) "${ST[@]}" node --disable-warning=ExperimentalWarning "$HERE/nanocode/nc.ts" run --turns "$TURNS" --dir "$WORK" --gates --wasm dist/nanocode_wasm_gates.wasm > "$T/a" ;;
  vercel-nc-gatelog:resume) nc resume --dir "$WORK" > "$T/a"; nc resume --dir "$WORK" > "$T/b" ;;
  vercel-pi:run) pi run --turns "$TURNS" --dir "$WORK" > "$T/a" ;;
  vercel-pi:fsync) (cd "$HERE/pi" && "${ST[@]}" node --disable-warning=ExperimentalWarning pi.ts run --turns "$TURNS" --dir "$WORK") > "$T/a" ;;
  vercel-pi:resume) S=$(cat "$WORK/.session"); pi resume --dir "$WORK" --session "$S" > "$T/a"; pi resume --dir "$WORK" --session "$S" > "$T/b" ;;
  vercel-fx:run) fx run --turns "$TURNS" --dir "$WORK" > "$T/a" ;;
  vercel-fx:fsync) (cd "$HERE/fx" && "${ST[@]}" node --disable-warning=ExperimentalWarning fx.ts run --turns "$TURNS" --dir "$WORK") > "$T/a" ;;
  vercel-fx:resume) rm -rf "$WORK.r"; cp -a "$WORK" "$WORK.r"; fx resume --dir "$WORK.r" > "$T/a"; rm -rf "$WORK.r"; cp -a "$WORK" "$WORK.r"; fx resume --dir "$WORK.r" > "$T/b"; rm -rf "$WORK.r" ;;
  vercel-omp-pg:run) omp run --turns "$TURNS" --dir "$WORK" > "$T/a" ;;
  vercel-omp-pg:resume) omp resume --turns "$TURNS" --dir "$WORK" > "$T/a"; omp resume --turns "$TURNS" --dir "$WORK" > "$T/b" ;;
  *) echo "run.sh: unsupported $ARM $MODE" >&2; exit 2 ;;
esac
python3 - "$ARM" "$MODE" "$TURNS" "$T" "$WORK" "$WORKLOAD" "$COMPACT_EVERY" <<'PY'
import json, os, sys
arm, mode, turns, t, work, workload, compact_every = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4], sys.argv[5], sys.argv[6], int(sys.argv[7])
last = lambda f: json.loads([l for l in open(f) if l.strip().startswith("{")][-1])
o = last(t + "/a")
nc = arm.startswith("vercel-nc-gatelog")
fxa, ompa = arm == "vercel-fx", arm == "vercel-omp-pg"
r = {"harness": "nanocode" if nc else "fx" if fxa else "omp" if ompa else "pi-durable", "arm": arm,
     "backend": "vercel-postgres" if ompa else "vercel",
     "layout": "gatelog" if nc else "sql-session-row" if ompa else "world-local",
     "guarantee": "strict" if ompa else "process", "mode": mode, "turns": turns, "workload": workload,
     "driver_output": "vercel-driver " + ("nanocode/nc.ts" if nc else "fx/fx.ts" if fxa else "omp/omp.ts" if ompa else "pi/pi.ts")}
if workload == "compact":
    r["compact_every"] = compact_every
if nc:
    ts = open(os.path.join(os.getcwd(), ".ndb-nanocode-ts")).read().strip()
    import subprocess
    tsh = subprocess.run(["git", "-C", ts, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    sdk = open(os.path.join(ts, "dist", ".ndb-sdk")).read().strip()
    r["version"] = "nanocode-ts@%s+sdk@%s" % (tsh[:12], sdk[:12])
    r["live"] = o.get("live", True)
elif fxa or ompa:
    r["version"] = o.get("version")
else:
    r["version"] = (o.get("versions") or {}).get("@earendil-works/pi-durable") or json.load(open(os.path.join(os.getcwd(), "pi/node_modules/@earendil-works/pi-durable/package.json")))["version"]
if mode in ("run", "fsync"):
    if not nc and o.get("session_id"):
        open(os.path.join(work, ".session"), "w").write(o["session_id"])
    r.update(turn_ms_mean=round(o["total_ms"] / turns, 3), turn_ms_p50=o.get("turn_p50_ms"), turn_ms_p99=o.get("turn_p99_ms"),
             loop_s=round(o["total_ms"] / 1000, 3), write_bytes=round(o["write_bytes_per_turn"] * turns),
             wchar=round(o["wchar_per_turn"] * turns), disk_bytes_after_close=o.get("data_bytes"),
             peak_rss_mb=o.get("peak_rss_mb"), world_events=o.get("world_events"),
             rotate_events=o.get("rotate_events"), world_runs=o.get("runs"))
    if o.get("cancelled_write_bytes_per_turn") is not None:
        r["cancelled_write_bytes"] = round(o["cancelled_write_bytes_per_turn"] * turns)
    if nc:
        r.update(rows_written=round(o["sql_transactions_per_turn"] * turns), statements=round(o["sql_statements_per_turn"] * turns),
                 main_to_ready_ms=o.get("ready_ms"), compactions=o.get("compactions"), model_requests=o.get("model_requests"))
    if ompa:  # the store is the Postgres server: written = its WAL bytes, rows = pg_stat_user_tables, disk = the table
        r.update(write_bytes=round(o["wal_bytes_per_turn"] * turns), client_write_bytes=round(o["write_bytes_per_turn"] * turns),
                 rows_written=round(o["pg_rows_per_turn"] * turns), statements=round(o["sql_statements_per_turn"] * turns),
                 main_to_ready_ms=o.get("ready_ms"))
    raw_payload = 4750 + 480 * turns + 350 * (r.get("compactions") or 0)
    r["raw_payload_bytes"] = raw_payload
    r["semantic_payload_bytes"] = 1700 * turns + 600 * (r.get("compactions") or 0)
    if r.get("write_bytes") is not None and raw_payload > 0:
        r["write_amp"] = round(r["write_bytes"] / raw_payload, 3)
    if mode == "fsync":
        calls = {}
        for line in open(t + "/st"):
            x = line.split()
            if len(x) >= 5 and x[-1] in ("fsync", "fdatasync", "sync_file_range", "msync"):
                calls[x[-1]] = int(x[3])
        r["fsyncs"] = sum(calls.values()); r["fsync_calls"] = calls
if mode == "resume":
    w = last(t + "/b")
    ready = lambda x: x["process_to_turn_done_ms"] - x["process_to_ready_ms"]
    r.update(resume_ms=round(ready(o), 3), main_to_ready_ms=o.get("process_to_turn_done_ms"),
             resume_read_bytes=o.get("read_bytes"), resume_rchar=o.get("rchar"), peak_rss_mb=o.get("peak_rss_mb"),
             resume_warm_ms=round(ready(w), 3), resume_warm_read_bytes=w.get("read_bytes"), resume_warm_rchar=w.get("rchar"),
             resume_warm_kind="second process, warm page cache", resume_turn_ms=o.get("resumed_turn_ms"))
print(json.dumps({k: v for k, v in r.items() if v is not None}))
PY
