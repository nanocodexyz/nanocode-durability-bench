#!/usr/bin/env python3
"""One SPEC.md invocation of the nanocode driver: prints exactly one JSON line on stdout, logs to stderr.

  run.py --arm A --mode run|resume|fsync|idle|start --turns N --work DIR      (run.py --mode gc drops ndb_nc_* databases)

SQLite / JSONL / memory arms: the driver measures itself (/proc/self/io, VmHWM, SQLite total_changes); fsync mode runs
it under strace -f -c. Postgres arms (standard h2h measurement method): a fresh database per run with
synchronous_commit on (strict) or off (process), CHECKPOINT before, then WAL bytes from pg_current_wal_lsn, rows from
pg_stat_user_tables, server fsyncs from pg_stat_io, backend peak private memory (summed RssAnon, 50 ms samples) and
pg_total_relation_size. resume on Postgres clones the run's database (CREATE DATABASE ... TEMPLATE, FILE_COPY), drops
the OS caches again when sudo allows it, resumes the clone and drops it, so every repeat resumes the same N turns.
"""
import argparse, signal, glob, json, os, subprocess, sys, threading, time, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
BIN = os.environ.get("NC_DRIVER_BIN", os.path.join(HERE, "bin", "nanocode-driver"))
PGHOST = os.environ.get("PGHOST", "127.0.0.1"); PGPORT = os.environ.get("PGPORT", "5544"); PGUSER = os.environ.get("PGUSER", "h2h")
PSQL = ["psql", "-h", PGHOST, "-p", PGPORT, "-U", PGUSER, "-qAt", "-v", "ON_ERROR_STOP=1"]
SETTLE = float(os.environ.get("NC_SETTLE", "1.2"))
FSYNC_CALLS = ("fsync", "fdatasync", "sync_file_range", "msync")


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def arms():
    out = {}
    with open(os.path.join(HERE, "arms.txt")) as f:
        for line in f:
            if line.strip() and not line.startswith("#"):
                p = line.split()
                out[p[0]] = {"backend": p[2], "layout": p[3], "guarantee": p[4], "modes": p[5].split(","), "max_turns": int(p[6])}
    return out


def q(sql, db="postgres"):
    return subprocess.run(PSQL + ["-d", db, "-c", sql], capture_output=True, text=True, check=True).stdout.strip()


def url(db):
    return f"postgres://{PGUSER}@{PGHOST}:{PGPORT}/{db}"


def driver(args, strace=None):
    cmd = [BIN] + args
    if strace:
        cmd = ["strace", "-f", "-c", "-e", "trace=" + ",".join(FSYNC_CALLS), "-o", strace] + cmd
    env = dict(os.environ)
    env["BENCH_T0_NS"] = str(time.time_ns())
    p = subprocess.run(cmd, capture_output=True, text=True, env=env)
    if p.stderr:
        log(p.stderr[-4000:])
    if p.returncode != 0:
        raise SystemExit(f"nanocode-driver failed ({p.returncode}): {' '.join(cmd)}")
    lines = [l for l in p.stdout.splitlines() if l.startswith("{")]
    if not lines:
        raise SystemExit("nanocode-driver printed no JSON line")
    return json.loads(lines[-1])


def strace_count(path):
    n = 0
    with open(path) as f:
        for line in f:
            parts = line.split()
            if len(parts) >= 5 and parts[-1] in FSYNC_CALLS:
                n += int(parts[3])
    return n


def drop_caches():
    """Drops the OS caches, then reads back the files warm.txt lists (the driver binary), as bench.sh does, so a cold
    resume's read bytes count the store, not the program."""
    p = subprocess.run("sync && echo 3 | sudo -n tee /proc/sys/vm/drop_caches >/dev/null", shell=True, capture_output=True)
    wf = os.path.join(HERE, "warm.txt")
    if os.path.exists(wf):
        for pat in open(wf).read().split():
            for f in glob.glob(pat if os.path.isabs(pat) else os.path.join(HERE, pat), recursive=True):
                if os.path.isfile(f):
                    with open(f, "rb") as fh:
                        while fh.read(1 << 20):
                            pass
    return p.returncode == 0


def counters(db):
    lsn = int(q("SELECT pg_current_wal_lsn() - '0/0'::pg_lsn"))
    io = q("SELECT coalesce(sum(fsyncs), 0), coalesce(sum(fsyncs) FILTER (WHERE object = 'wal'), 0), "
           "coalesce(sum(write_bytes) FILTER (WHERE object = 'wal'), 0), "
           "coalesce(sum(write_bytes) FILTER (WHERE object = 'relation'), 0) FROM pg_stat_io").split("|")
    t = q("SELECT coalesce(sum(n_tup_ins), 0), coalesce(sum(n_tup_upd), 0), coalesce(sum(n_tup_del), 0) FROM pg_stat_user_tables", db).split("|")
    return {"lsn": lsn, "fsyncs": int(io[0]), "wal_fsyncs": int(io[1]), "wal_write": int(io[2]), "rel_write": int(io[3]),
            "ins": int(t[0]), "upd": int(t[1]), "del": int(t[2])}


def disk(db):
    return int(q("SELECT coalesce(sum(pg_total_relation_size(c.oid)), 0) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
                 "WHERE n.nspname = 'public' AND c.relkind IN ('r', 'm')", db))


class Backends(threading.Thread):
    """Peak of the summed RssAnon (and VmRSS) of the database's backends.

    Samples every 5 ms for the first 100 ms so short runs (N=1, N=10) are caught, then backs off to 50 ms
    so long runs carry minimal harness /proc polling overhead.
    """

    def __init__(self, db):
        super().__init__(daemon=True)
        self.title = f"postgres: {PGUSER} {db} ".encode()
        self.halt = threading.Event()
        self.pids, self.peak, self.peak_rss, self.cpu_s = [], 0, 0, 0.0

    def scan(self):
        out = []
        for name in os.listdir("/proc"):
            if name.isdigit():
                try:
                    with open(f"/proc/{name}/cmdline", "rb") as f:
                        if f.read().startswith(self.title):
                            out.append(int(name))
                except OSError:
                    pass
        return out

    def run(self):
        t0 = time.monotonic()
        cpu0 = time.thread_time()
        last = 0.0
        while not self.halt.is_set():
            now = time.monotonic()
            fast = (now - t0) < 0.1
            rescan_every = 0.25 if self.pids else (0.005 if fast else 0.05)
            if now - last > rescan_every:
                self.pids, last = self.scan(), now
            anon, rss = 0, 0
            for pid in self.pids:
                try:
                    with open(f"/proc/{pid}/status") as f:
                        for line in f:
                            if line.startswith("RssAnon:"):
                                anon += int(line.split()[1]) * 1024
                            elif line.startswith("VmRSS:"):
                                rss += int(line.split()[1]) * 1024
                except OSError:
                    pass
            self.peak = max(self.peak, anon)
            self.peak_rss = max(self.peak_rss, rss)
            self.halt.wait(0.005 if fast else 0.05)
        self.cpu_s = time.thread_time() - cpu0

    def finish(self):
        self.halt.set()
        self.join()
        return self.peak


def new_db(guarantee, name=None, template=None):
    db = name or "ndb_nc_" + uuid.uuid4().hex[:12]
    q(f"DROP DATABASE IF EXISTS {db}")
    q(f"CREATE DATABASE {db} TEMPLATE {template} STRATEGY FILE_COPY" if template else f"CREATE DATABASE {db} TEMPLATE template0")
    q(f"ALTER DATABASE {db} SET synchronous_commit = {'off' if guarantee == 'process' else 'on'}")
    return db


def pg_measured(db, base):
    q("CHECKPOINT")
    time.sleep(SETTLE)
    c0 = counters(db)
    sampler = Backends(db)
    sampler.start()
    out = driver(base + ["--url", url(db)])
    peak = sampler.finish()
    time.sleep(SETTLE)
    c1 = counters(db)
    # Device-level bytes: flush the run's dirty relation pages so they count too (WAL alone leaves out the heap and
    # index pages a later checkpoint writes). pg_stat_io is cluster-wide; nothing else runs on this cluster.
    q("CHECKPOINT")
    time.sleep(SETTLE)
    c2 = counters(db)
    out["client_write_bytes"] = out.pop("write_bytes", None)
    wal_bytes = c1["lsn"] - c0["lsn"]
    raw_payload = out.get("raw_payload_bytes")
    write_amp = round(wal_bytes / raw_payload, 3) if raw_payload else None
    wal_written = c1["wal_write"] - c0["wal_write"]
    relation_written = c2["rel_write"] - c0["rel_write"]
    device_write_bytes = wal_written + relation_written
    sem_payload = out.get("semantic_payload_bytes")
    if out.get("workload") == "T" and sem_payload:
        out["written_over_raw"] = round(device_write_bytes / sem_payload, 3)
    out.update(write_bytes=wal_bytes, wal_bytes=wal_bytes, wal_written=wal_written, relation_write_bytes=relation_written,
               device_write_bytes=device_write_bytes, device_write_src="pg WAL+pages",
               rows_written=(c1["ins"] - c0["ins"]) + (c1["upd"] - c0["upd"]) + (c1["del"] - c0["del"]),
               **({"write_amp": write_amp} if write_amp is not None else {}),
               rows_inserted=c1["ins"] - c0["ins"], rows_updated=c1["upd"] - c0["upd"], rows_deleted=c1["del"] - c0["del"],
               fsyncs=c1["fsyncs"] - c0["fsyncs"], wal_fsyncs=c1["wal_fsyncs"] - c0["wal_fsyncs"],
               **({"server_peak_mb": round(peak / 2**20, 3)} if peak > 0 else {}),
               **({"server_peak_rss_mb": round(sampler.peak_rss / 2**20, 3)} if sampler.peak_rss > 0 else {}),
               server_sampler_cpu_ms=round(sampler.cpu_s * 1000, 3),
               disk_bytes_after_close=disk(db), pg_db=db,
               fsync_source="server pg_stat_io (cluster-wide, CHECKPOINT before the run)")
    return out



def run_workload_f(o, arm, work, base):
    sc = o.scenario or "f1"
    fbase = base + ["--scenario", sc]
    is_pg = arm["backend"] == "postgres"
    if is_pg:
        if o.mode in ("run", "fsync"):
            db = new_db(arm["guarantee"])
            try:
                return pg_measured(db, fbase)
            finally:
                q(f"DROP DATABASE IF EXISTS {db}")
        if o.mode == "crash" and sc == "f4b":
            raise SystemExit("f4b local SQLite WAL corruption is not applicable to Postgres arms")
    if o.mode == "fsync":
        trace = os.path.join(work, "strace-fsync.txt")
        out = driver(fbase, strace=trace)
        out["fsyncs"] = strace_count(trace)
        out["fsync_source"] = "strace -f -c (" + ",".join(FSYNC_CALLS) + ")"
        return out
    if o.mode != "crash":
        return driver(fbase)
    db = new_db(arm["guarantee"]) if is_pg else None
    try:
        return _run_workload_f_crash(sc, work, fbase + (["--url", url(db)] if db else []), is_pg)
    finally:
        if db:
            q(f"DROP DATABASE IF EXISTS {db}")

def _run_workload_f_crash(sc, work, fbase, is_pg):
    exec_log = os.path.join(work, "f-exec.jsonl")
    kill_ready = os.path.join(work, "kill-ready.txt")
    for p in (exec_log, kill_ready, os.path.join(work, "external-ledger.jsonl")):
        if os.path.exists(p): os.unlink(p)
    env = dict(os.environ)
    env["BENCH_T0_NS"] = str(time.time_ns())
    proc = subprocess.Popen([BIN] + fbase + ["--crash-phase", "kill"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env)
    t_wait = time.monotonic()
    killed = False
    while time.monotonic() - t_wait < 45.0:
        if proc.poll() is not None: break
        if sc == "f1":
            done = set()
            if os.path.exists(exec_log):
                try:
                    for ln in open(exec_log):
                        ln = ln.strip()
                        if not ln: continue
                        r = json.loads(ln)
                        if r.get("turn") == 1 and r.get("phase") == "kill" and r.get("event") == "complete": done.add(r.get("call"))
                except Exception: pass
            if len(done) >= 5:
                time.sleep(0.20)
                os.kill(proc.pid, signal.SIGKILL)
                killed = True
                break
        else:
            if os.path.exists(kill_ready) and os.path.getsize(kill_ready) > 0:
                time.sleep(0.05)
                os.kill(proc.pid, signal.SIGKILL)
                killed = True
                break
        time.sleep(0.01)
    if not killed and proc.poll() is None: os.kill(proc.pid, signal.SIGKILL)
    _, err = proc.communicate()
    if not killed:
        raise SystemExit(f"nanocode workload-f kill phase did not reach crash point for {sc} (rc={proc.returncode}): {err[-1000:]}")
    corrupted_target = None
    corrupted_bytes = 0
    if sc == "f4b" and not is_pg:
        wal_path = os.path.join(work, "nanocode.sqlite-wal")
        if not os.path.exists(wal_path) or os.path.getsize(wal_path) == 0:
            raise SystemExit(f"expected live nanocode.sqlite-wal after SIGKILL for f4b in {work}")
        torn = bytes([0xA5]) * 512
        with open(wal_path, "ab") as wf:
            wf.write(torn)
            wf.flush()
            os.fsync(wf.fileno())
        corrupted_target = "nanocode.sqlite-wal"
        corrupted_bytes = len(torn)
    drop_caches()
    out = driver(fbase + ["--crash-phase", "recover"])
    if corrupted_target is not None:
        out["corrupted_target"] = corrupted_target
        out["corrupted_bytes_added"] = corrupted_bytes
    return out

def main():
    a = argparse.ArgumentParser()
    a.add_argument("--arm")
    a.add_argument("--mode", required=True)
    a.add_argument("--turns", type=int, default=1000)
    a.add_argument("--work", default=None)
    a.add_argument("--workload", default=os.environ.get("BENCH_WORKLOAD", "W"))
    a.add_argument("--compact-every", type=int, default=int(os.environ.get("BENCH_COMPACT_EVERY", "200")))
    a.add_argument("--scenario", default=os.environ.get("BENCH_SCENARIO", ""))
    o = a.parse_args()
    if o.mode == "gc":
        for db in q("SELECT datname FROM pg_database WHERE datname LIKE 'ndb_nc_%'").split():
            q(f"DROP DATABASE IF EXISTS {db}")
        return
    table = arms()
    if o.arm not in table:
        raise SystemExit(f"unknown arm {o.arm}; see arms.txt")
    arm = table[o.arm]
    if o.mode not in arm["modes"]:
        raise SystemExit(f"{o.arm} does not run mode {o.mode}")
    work = os.path.abspath(o.work or ".")
    os.makedirs(work, exist_ok=True)
    base = ["--arm", o.arm, "--mode", o.mode, "--turns", str(o.turns), "--dir", work,
            "--workload", o.workload, "--compact-every", str(o.compact_every)]
    if o.workload.lower() in ("f", "failure", "workload-f"):
        out = run_workload_f(o, arm, work, base)
        print(json.dumps(out), flush=True)
        return
    if arm["backend"] != "postgres":
        if o.mode == "fsync":
            trace = os.path.join(work, "strace-fsync.txt")
            out = driver(base, strace=trace)
            out["fsyncs"] = strace_count(trace)
            out["fsync_source"] = "strace -f -c (" + ",".join(FSYNC_CALLS) + ")"
        elif o.mode == "crash":
            env = dict(os.environ)
            env["BENCH_T0_NS"] = str(time.time_ns())
            p1 = subprocess.run([BIN] + base + ["--crash-phase", "kill"], capture_output=True, text=True, env=env)
            if p1.returncode != 137:
                raise SystemExit(f"crash kill phase expected 137, got {p1.returncode}: {p1.stderr[-1000:]}")
            drop_caches()
            out = driver(base + ["--crash-phase", "recover"])
        else:
            out = driver(base)
    elif o.mode in ("run", "fsync"):
        db = new_db(arm["guarantee"])
        out = pg_measured(db, base)
        with open(os.path.join(work, "pg.json"), "w") as f:
            json.dump({"db": db, "turns": o.turns}, f)
        if o.mode == "fsync":
            q(f"DROP DATABASE IF EXISTS {db}")
    elif o.mode == "resume":
        with open(os.path.join(work, "pg.json")) as f:
            src = json.load(f)["db"]
        clone = new_db(arm["guarantee"], name=src + "_r" + uuid.uuid4().hex[:4], template=src)
        dropped = drop_caches()
        # Do not connect to clone between drop_caches() and the driver (that would pre-warm catalogs),
        # and do not run the /proc sampler during resume (not used by scoreboard; avoids timing jitter).
        # nanocode-driver measures physical pg_statio_user_tables reads over the exact first-request window.
        try:
            out = driver(base + ["--url", url(clone)])
        finally:
            q(f"DROP DATABASE IF EXISTS {clone}")
        out["pg_caches_dropped_after_clone"] = dropped
    elif o.mode == "crash":
        db = new_db(arm["guarantee"])
        try:
            env = dict(os.environ)
            env["BENCH_T0_NS"] = str(time.time_ns())
            p1 = subprocess.run([BIN] + base + ["--url", url(db), "--crash-phase", "kill"], capture_output=True, text=True, env=env)
            if p1.returncode != 137:
                raise SystemExit(f"pg crash kill phase expected 137, got {p1.returncode}: {p1.stderr[-1000:]}")
            drop_caches()
            out = driver(base + ["--url", url(db), "--crash-phase", "recover"])
        finally:
            q(f"DROP DATABASE IF EXISTS {db}")
    else:
        db = new_db(arm["guarantee"])
        try:
            sampler = Backends(db)
            sampler.start()
            out = driver(base + ["--url", url(db)])
            peak = sampler.finish()
            if peak > 0:
                out["server_peak_mb"] = round(peak / 2**20, 3)
        finally:
            q(f"DROP DATABASE IF EXISTS {db}")
    print(json.dumps(out), flush=True)


if __name__ == "__main__":
    main()
