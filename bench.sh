#!/usr/bin/env bash
# bench.sh: the one command. Provisions the box (setup.sh), builds every driver (build.sh, in parallel), runs the full
# matrix serially (SPEC.md), writes results/<UTC date>-<short SHAs>/{results.jsonl,pins.json,logs/} and SCOREBOARD.md.
#
#   ./bench.sh                                   # everything: all drivers, N in 1,10,100,1000,6400, 3 repeats
#   ./bench.sh --drivers nanocode-driver,allen-driver --turns 1,100 --repeats 1
#   ./bench.sh --workload compact --compact-every 200 --drivers nanocode-driver,ts-driver --turns 200,1000,6400
#   ./bench.sh --no-setup --no-build --modes run,resume --base results/<earlier>/results.jsonl
#
# Options: --drivers a,b (default: every *-driver dir; missing ones are skipped with a warning), --turns 1,100,...,
# --workload W|H|hetero|compact|T (default W; compact compacts every --compact-every turns, default 200), --compact-every K,
# --repeats N (timed modes run/resume/start; fsync and idle always run once), --modes run,resume,fsync,idle,start,
# --arms a,b (only these arms of the drivers), --timeout SEC per cell (default 900), --repeat-offset K (label repeats K+1.., to add repeats in a later invocation), --out DIR, --no-setup, --no-build, --base FILE (older results.jsonl from the same box the
# scoreboard merges under this run's rows, for partial reruns), --work DIR (scratch, default /var/tmp/ndb/work).
set -euo pipefail
ROOT=$(cd "$(dirname "$0")" && pwd)
cd "$ROOT"
DRIVERS="" TURNS="1,10,100,1000,6400" REPEATS=3 MODES="run,resume,fsync,idle,start" TIMEOUT=900 OUT="" SETUP=1 BUILD=1
BASE=() WORK=/var/tmp/ndb/work ROFF=0 ARMS="" WORKLOAD="W" COMPACT_EVERY=200
CMDLINE="./bench.sh $*"
while [ $# -gt 0 ]; do
  case "$1" in
    --drivers) DRIVERS=$2; shift 2 ;;
    --turns) TURNS=$2; shift 2 ;;
    --workload) WORKLOAD=$2; shift 2 ;;
    --compact-every) COMPACT_EVERY=$2; shift 2 ;;
    --repeats) REPEATS=$2; shift 2 ;;
    --modes) MODES=$2; shift 2 ;;
    --timeout) TIMEOUT=$2; shift 2 ;;
    --repeat-offset) ROFF=$2; shift 2 ;;
    --arms) ARMS=$2; shift 2 ;;
    --out) OUT=$2; shift 2 ;;
    --work) WORK=$2; shift 2 ;;
    --base) BASE+=("$2"); shift 2 ;;
    --no-setup) SETUP=0; shift ;;
    --no-build) BUILD=0; shift ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "bench.sh: unknown option $1" >&2; exit 2 ;;
  esac
done
case "$WORKLOAD" in
  W|w|default|uncompacted) WORKLOAD="W" ;;
  H|h|hetero|heterogeneous) WORKLOAD="H" ;;
  compact|W-compact|w-compact) WORKLOAD="compact" ;;
  T|t|workload-t|heavy) WORKLOAD="T" ;;
  *) echo "bench.sh: unknown --workload $WORKLOAD (expected W, H, compact, or T)" >&2; exit 2 ;;
esac
set -a; [ -f pins.env ] && . ./pins.env; set +a
export BENCH_SRC=${BENCH_SRC:-/var/tmp/ndb/src} PATH="$HOME/.cargo/bin:$PATH"
export PGHOST=127.0.0.1 PGPORT=5544 PGUSER=h2h BENCH_IDLE_K=${BENCH_IDLE_K:-1000}
export BENCH_WORKLOAD="$WORKLOAD" BENCH_COMPACT_EVERY="$COMPACT_EVERY"
log(){ echo "[bench $(date -u +%H:%M:%S)] $*" >&2; }

[ $SETUP = 1 ] && { log "setup.sh"; ./setup.sh >&2; }

# Drivers: requested (or every *-driver dir), keeping those with build.sh, run.sh and arms.txt.
if [ -z "$DRIVERS" ]; then DRIVERS=$(ls -d *-driver 2>/dev/null | tr '\n' ',' | sed 's/,$//'); fi
OK=()
for d in ${DRIVERS//,/ }; do
  d=${d%/}
  if [ ! -d "$d" ]; then log "warning: $d does not exist yet, skipped"; continue; fi
  for f in build.sh run.sh arms.txt; do
    [ -f "$d/$f" ] || { log "warning: $d has no $f yet, skipped"; continue 2; }
  done
  OK+=("$d")
done
[ ${#OK[@]} -gt 0 ] || { log "no runnable drivers"; exit 1; }

STAGE=$(mktemp -d /var/tmp/ndb/out.XXXX)
mkdir -p "$STAGE/logs"
export BENCH_OUT=$STAGE
if [ $BUILD = 1 ]; then
  log "building ${OK[*]} in parallel"
  pids=()
  for d in "${OK[@]}"; do (bash "$d/build.sh" > "$STAGE/logs/build-$d.log" 2>&1) & pids+=($!); done
  BUILT=()
  for i in "${!OK[@]}"; do
    if wait "${pids[$i]}"; then BUILT+=("${OK[$i]}"); else log "warning: ${OK[$i]} build failed, skipped (tail of its log follows)"; tail -20 "$STAGE/logs/build-${OK[$i]}.log" >&2; fi
  done
  OK=("${BUILT[@]}")
else
  # Reuse the pins the last build wrote.
  for d in "${OK[@]}"; do [ -f "/var/tmp/ndb/pins/pins-$d.json" ] && cp "/var/tmp/ndb/pins/pins-$d.json" "$STAGE/"; done
fi
mkdir -p /var/tmp/ndb/pins && cp "$STAGE"/pins-*.json /var/tmp/ndb/pins/ 2>/dev/null || true
[ ${#OK[@]} -gt 0 ] || { log "every build failed"; exit 1; }

# Results directory: results/<UTC date>-<harness-sha7 ...>[-compact].
if [ -z "$OUT" ]; then
  shas=$(python3 -c '
import json,glob,sys
out=[]
for f in sorted(glob.glob(sys.argv[1]+"/pins-*.json")):
    p=json.load(open(f)); v=str(p.get("version","x")); out.append(p.get("harness","x")+"-"+(v[:7] if len(v)>=20 else v))
print("-".join(dict.fromkeys(out)))' "$STAGE")
  suffix=""
  [ "$WORKLOAD" != "W" ] && suffix="-$WORKLOAD"
  OUT=results/$(date -u +%F)-$shas$suffix
  n=2; base=$OUT; while [ -e "$OUT" ]; do OUT=$base-$n; n=$((n+1)); done
fi
mkdir -p "$OUT"; OUT=$(cd "$OUT" && pwd)
# Merge into OUT (an --out DIR from an earlier run may already hold logs/ and results.jsonl).
cp -a "$STAGE"/. "$OUT"/ && rm -rf "$STAGE"
export BENCH_OUT=$OUT
log "results -> $OUT (workload=$WORKLOAD compact_every=$COMPACT_EVERY)"

BENCH_ROFF=$ROFF BENCH_ARMS=$ARMS BENCH_WORKLOAD=$WORKLOAD BENCH_COMPACT_EVERY=$COMPACT_EVERY python3 - "$OUT" "$WORK" "$TURNS" "$REPEATS" "$MODES" "$TIMEOUT" "$CMDLINE" "${OK[@]}" <<'PY'
import json, os, platform, resource, shutil, signal, subprocess, sys, tempfile, time, glob, datetime
out, work, turns_s, repeats, modes_s, timeout, cmdline = sys.argv[1:8]
drivers = sys.argv[8:]
root = os.getcwd()
turns = [int(x) for x in turns_s.split(",") if x]
repeats, timeout = int(repeats), float(timeout)
modes = set(modes_s.split(","))
workload = os.environ.get("BENCH_WORKLOAD", "W")
compact_every = int(os.environ.get("BENCH_COMPACT_EVERY", "200"))

def sh(c):
    try: return subprocess.run(c, shell=True, capture_output=True, text=True, timeout=30).stdout.strip()
    except Exception: return ""
host = {
    "cpu": sh("lscpu | sed -n 's/^Model name: *//p'"),
    "vcpus": os.cpu_count(),
    "kernel": platform.release(),
    "governor": sh("cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null") or "n/a",
    "box": os.environ.get("BOX_NAME") or platform.node(),
    "mem_gib": round(os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30, 1),
}
bench_sha = sh("git -C %s rev-parse HEAD 2>/dev/null" % root) or "unknown"

arms = []  # (driver, arm, harness, backend, layout, guarantee, modes, max_turns)
for d in drivers:
    for line in open(os.path.join(d, "arms.txt")):
        t = line.split("#")[0].split()
        if len(t) < 7: continue
        arms.append(dict(driver=d, arm=t[0], harness=t[1], backend=t[2], layout=t[3], guarantee=t[4],
                         modes=set(t[5].split(",")), max_turns=int(t[6])))
only = [x for x in os.environ.get("BENCH_ARMS", "").split(",") if x]
if only:
    arms = [a for a in arms if a["arm"] in only]

pins = {"bench_sha": bench_sha, "command": cmdline, "workload": workload,
        "compact_every": compact_every if workload == "compact" else None, "host": host,
        "date": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "drivers": {}, "toolchain": {"node": sh("node --version"), "rustc": sh("rustc --version"),
        "postgres": sh("/usr/lib/postgresql/18/bin/postgres --version"), "strace": sh("strace -V | head -1")}}
for f in sorted(glob.glob(out + "/pins-*.json")):
    try: pins["drivers"][os.path.basename(f)[5:-5]] = json.load(open(f))
    except Exception as e: pins["drivers"][os.path.basename(f)[5:-5]] = {"error": str(e)}
json.dump(pins, open(out + "/pins.json", "w"), indent=1)

res = open(out + "/results.jsonl", "a")
def drop_caches(driver):
    subprocess.run("sync; echo 3 | sudo -n tee /proc/sys/vm/drop_caches >/dev/null", shell=True)
    # Read the driver's executables back in (globs in <driver>/warm.txt), so a cold resume's read bytes count the
    # store, not the program.
    wf = os.path.join(root, driver, "warm.txt")
    if os.path.exists(wf):
        for pat in open(wf).read().split():
            for f in glob.glob(pat if os.path.isabs(pat) else os.path.join(root, driver, pat), recursive=True):
                if os.path.isfile(f):
                    with open(f, "rb") as fh:
                        while fh.read(1 << 20): pass

def kstat(p):
    st = os.stat(p)
    return [str(st.st_ino), str((os.major(st.st_dev) << 20) | os.minor(st.st_dev))]

def trace_start(wdir):
    t = subprocess.Popen(["sudo", "-n", "bpftrace", "-B", "none", "-f", "json", os.path.join(root, "lib", "logbytes.bt")]
                         + kstat(wdir) + kstat(tempfile.gettempdir()),
                         stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL, text=True)
    for line in t.stdout:
        if '"ready' in line:
            return t
    raise SystemExit("bench: the write tracer (lib/logbytes.bt) did not start")

def trace_stop(t):
    t.send_signal(signal.SIGINT)
    m = {}
    for line in t.stdout:
        try: o = json.loads(line)
        except ValueError: continue
        if o.get("type") == "map": m.update(o["data"])
    t.wait()
    return {"log_write_bytes": m.get("@log", 0), "log_writes": m.get("@logw", 0),
            "tmp_write_bytes": m.get("@tmp", 0), "tmp_writes": m.get("@tmpw", 0)}

def emit(a, mode, n, rep, obj):
    base = {k: a[k] for k in ("arm", "harness", "backend", "layout", "guarantee")}
    base.update(mode=mode, turns=n, workload=workload)
    if workload == "compact":
        base["compact_every"] = compact_every
    for k, v in base.items(): obj.setdefault(k, v)
    obj.update(driver=a["driver"], repeat=rep + int(os.environ.get("BENCH_ROFF", "0")), host=host, bench_sha=bench_sha)
    res.write(json.dumps(obj) + "\n"); res.flush()
    return obj

def cell(a, mode, n, rep, wdir):
    if n > a["max_turns"]:
        return emit(a, mode, n, rep, {"dnf": True, "reason": "max_turns %d" % a["max_turns"]})
    logf = "%s/logs/%s-%s-%d-r%d.log" % (out, a["arm"], mode, n, rep)
    cmd = [os.path.join(root, a["driver"], "run.sh"), "--arm", a["arm"], "--mode", mode, "--turns", str(n), "--work", wdir]
    if workload != "W":
        cmd += ["--workload", workload]
    if workload == "compact":
        cmd += ["--compact-every", str(compact_every)]
    tracer = trace_start(wdir) if mode == "run" else None
    t0 = time.monotonic()
    ru0 = resource.getrusage(resource.RUSAGE_CHILDREN)
    with open(logf, "w") as lf:
        p = subprocess.Popen(cmd, cwd=os.path.join(root, a["driver"]), stdout=subprocess.PIPE, stderr=lf,
                             stdin=subprocess.DEVNULL, text=True, start_new_session=True)
        try:
            so, _ = p.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            os.killpg(p.pid, signal.SIGKILL); p.communicate()
            if tracer: trace_stop(tracer)
            print("[bench] DNF timeout %s %s N=%d r%d" % (a["arm"], mode, n, rep), file=sys.stderr)
            return emit(a, mode, n, rep, {"dnf": True, "reason": "timeout %ds" % timeout})
    wall = round(time.monotonic() - t0, 3)
    # Kill whatever the cell left behind in its session (workerd, node children): leaked processes add up over a
    # matrix, skew memory and CPU of later cells and can exhaust the host's process limit.
    try: os.killpg(p.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError): pass
    written = trace_stop(tracer) if tracer else {}
    ru1 = resource.getrusage(resource.RUSAGE_CHILDREN)
    # user+sys CPU of the cell's reaped process tree (driver, node/workerd, client; not the Postgres server)
    cell_cpu_s = round((ru1.ru_utime - ru0.ru_utime) + (ru1.ru_stime - ru0.ru_stime), 4)
    lines = [l for l in so.splitlines() if l.strip().startswith("{")]
    if p.returncode != 0 or not lines:
        tail = open(logf).read()[-400:]
        print("[bench] DNF error %s %s N=%d r%d rc=%s: %s" % (a["arm"], mode, n, rep, p.returncode, tail[-200:]), file=sys.stderr)
        return emit(a, mode, n, rep, {"dnf": True, "reason": "exit %s" % p.returncode, "stderr_tail": tail})
    try: obj = json.loads(lines[-1])
    except Exception as e: return emit(a, mode, n, rep, {"dnf": True, "reason": "bad json: %s" % e})
    obj["wall_s"] = wall
    obj.update(written)
    obj.setdefault("cell_cpu_s", cell_cpu_s)
    o = emit(a, mode, n, rep, obj)
    print("[bench] %s %s N=%d r%d %.1fs" % (a["arm"], mode, n, rep, wall), file=sys.stderr)
    return o

def rot(xs, r): return xs[r % len(xs):] + xs[:r % len(xs)] if xs else xs
def wd(*p):
    d = os.path.join(work, *p); shutil.rmtree(d, ignore_errors=True); os.makedirs(d); return d
shutil.rmtree(work, ignore_errors=True); os.makedirs(work, exist_ok=True)
with_mode = lambda m: [a for a in arms if m in a["modes"] and m in modes]

for n in turns:
    stores = {}
    for r in range(repeats):
        for a in rot(with_mode("run") or [a for a in arms if "resume" in a["modes"] and "resume" in modes], r):
            d = wd(a["arm"], str(n), "run-r%d" % (r + 1))
            o = cell(a, "run", n, r + 1, d)
            if r == 0 and not o.get("dnf"): stores[a["arm"]] = d
            elif r > 0 and a["driver"]: shutil.rmtree(d, ignore_errors=True)
    for r in range(repeats):
        for a in rot(with_mode("resume"), r):
            if a["arm"] not in stores:
                emit(a, "resume", n, r + 1, {"dnf": True, "reason": "no store from run r1"}); continue
            d = os.path.join(work, a["arm"], str(n), "resume-r%d" % (r + 1))
            shutil.rmtree(d, ignore_errors=True)
            subprocess.run(["cp", "-a", stores[a["arm"]], d], check=True)
            prep = os.path.join(root, a["driver"], "prepare-resume.sh")
            if os.path.exists(prep):
                subprocess.run([prep, "--work", d], check=True)
            drop_caches(a["driver"])
            cell(a, "resume", n, r + 1, d)
            shutil.rmtree(d, ignore_errors=True)
    for a in with_mode("fsync"):
        d = wd(a["arm"], str(n), "fsync"); cell(a, "fsync", n, 1, d); shutil.rmtree(d, ignore_errors=True)
    for d in stores.values(): shutil.rmtree(d, ignore_errors=True)

n0 = min(turns)
for a in with_mode("idle"):
    d = wd(a["arm"], "idle"); cell(a, "idle", n0, 1, d); shutil.rmtree(d, ignore_errors=True)
for r in range(repeats):
    for a in rot(with_mode("start"), r):
        d = wd(a["arm"], "start-r%d" % (r + 1)); cell(a, "start", n0, r + 1, d); shutil.rmtree(d, ignore_errors=True)
res.close()
PY

for d in "${OK[@]}"; do
  if [ -x "$d/extra.sh" ]; then log "$d/extra.sh"; "$d/extra.sh" "$OUT/$d" >&2 || log "warning: $d/extra.sh failed"; fi
done
python3 scoreboard.py --out SCOREBOARD.md "${BASE[@]}" "$OUT/results.jsonl"
cp SCOREBOARD.md "$OUT/SCOREBOARD.md"
log "done: $OUT/results.jsonl, SCOREBOARD.md"
