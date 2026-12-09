#!/usr/bin/env python3
"""matrix.py: run the js lane's full matrix (pi-driver, fx-driver, omp-driver) on one box, per SPEC.md.

python3 pi-driver/matrix.py --out results/lanes/js.jsonl [--drivers pi-driver,fx-driver,omp-driver] [--points 1,100,1000,6400]
  [--repeats 3] [--work /var/tmp/ndb/js] [--cell-timeout 900]

Order: for repeat r in 1..R the arm order rotates by r; every arm runs run mode at every N (<= its max_turns) and keeps
repeat 1's store; then resume (fresh cp -a of repeat 1's store, caches dropped), idle and start x R; fsync once per N.
No two cells overlap. A cell that exceeds --cell-timeout is killed and recorded as {"dnf": true}; larger N for that arm
are skipped (recorded as dnf too). Every line gets host, driver, repeat.
"""
import argparse, glob, json, os, shutil, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def host():
    def sh(c):
        try:
            return subprocess.run(c, shell=True, capture_output=True, text=True).stdout.strip()
        except Exception:
            return ""
    return {"box": os.environ.get("BENCH_BOX", sh("hostname")), "cpu": sh("lscpu | sed -n 's/^Model name: *//p'"), "vcpus": int(sh("nproc") or 0),
            "kernel": sh("uname -r"), "governor": sh("cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null") or None,
            "fs": sh("df -T %s | tail -1 | awk '{print $2}'" % os.environ.get("BENCH_WORK_FS", "/var/tmp"))}

def drop_caches(driver):
    subprocess.run("sync; echo 3 | sudo -n tee /proc/sys/vm/drop_caches >/dev/null", shell=True)
    # As bench.sh: read the driver's program back in (globs in <driver>/warm.txt), so cold read bytes count the store.
    wf = os.path.join(ROOT, driver, "warm.txt")
    if os.path.exists(wf):
        for pat in open(wf).read().split():
            for f in glob.glob(pat if os.path.isabs(pat) else os.path.join(ROOT, driver, pat), recursive=True):
                if os.path.isfile(f):
                    with open(f, "rb") as fh:
                        while fh.read(1 << 20):
                            pass

def arms(driver):
    out = []
    for line in open(os.path.join(ROOT, driver, "arms.txt")):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        f = line.split()
        out.append({"arm": f[0], "harness": f[1], "backend": f[2], "layout": f[3], "guarantee": f[4], "modes": f[5].split(","), "max_turns": int(f[6]), "driver": driver})
    return out

def cell(a, mode, n, work, timeout, extra_env=None):
    env = dict(os.environ, BENCH_IDLE_K=os.environ.get("BENCH_IDLE_K", "1000"), **(extra_env or {}))
    t0 = time.time()
    try:
        p = subprocess.run([os.path.join(ROOT, a["driver"], "run.sh"), "--arm", a["arm"], "--mode", mode, "--turns", str(n), "--work", work],
                           cwd=os.path.join(ROOT, a["driver"]), capture_output=True, text=True, timeout=timeout, env=env)
    except subprocess.TimeoutExpired as e:
        subprocess.run("pkill -9 -f workerd; true", shell=True)
        return {"arm": a["arm"], "harness": a["harness"], "mode": mode, "turns": n, "dnf": True, "reason": "cell timeout %ds" % timeout, "cell_s": round(time.time() - t0, 1)}
    lines = [l for l in p.stdout.splitlines() if l.strip().startswith("{")]
    if p.returncode != 0 or not lines:
        sys.stderr.write(p.stderr[-3000:] + "\n")
        return {"arm": a["arm"], "harness": a["harness"], "mode": mode, "turns": n, "error": (p.stderr.strip().splitlines() or ["exit %d" % p.returncode])[-1][:500], "cell_s": round(time.time() - t0, 1)}
    r = json.loads(lines[-1])
    r["cell_s"] = round(time.time() - t0, 1)
    return r

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--drivers", default="pi-driver,fx-driver,omp-driver")
    ap.add_argument("--points", default="1,100,1000,6400")
    ap.add_argument("--repeats", type=int, default=3)
    ap.add_argument("--work", default="/var/tmp/ndb/js")
    ap.add_argument("--cell-timeout", type=int, default=900)
    ap.add_argument("--modes", default="run,resume,fsync,idle,start")
    ap.add_argument("--arms", default="")
    ap.add_argument("--keep-work", action="store_true", help="reuse --work (resume-only reruns on an earlier run's stores)")
    o = ap.parse_args()
    points = [int(x) for x in o.points.split(",")]
    modes = o.modes.split(",")
    all_arms = [a for d in o.drivers.split(",") if os.path.exists(os.path.join(ROOT, d, "arms.txt")) for a in arms(d)]
    if o.arms:
        all_arms = [a for a in all_arms if a["arm"] in o.arms.split(",")]
    h = host()
    if not o.keep_work:
        shutil.rmtree(o.work, ignore_errors=True)
    os.makedirs(o.work, exist_ok=True)
    out = open(o.out, "a")
    dnf = {}  # arm -> smallest N that did not finish

    def write(a, rep, r):
        r.update({"host": h, "driver": a["driver"], "repeat": rep})
        for k in ("backend", "layout", "guarantee"):
            r.setdefault(k, a[k])
        out.write(json.dumps(r) + "\n")
        out.flush()
        print(a["arm"], r.get("mode"), r.get("turns"), rep, "dnf" if r.get("dnf") else ("ERR " + r["error"]) if r.get("error") else "ok", r.get("cell_s"), flush=True)

    def skip(a, n):
        return n > a["max_turns"] or (a["arm"] in dnf and n >= dnf[a["arm"]])

    def dnf_line(a, mode, n, why):
        return {"arm": a["arm"], "harness": a["harness"], "mode": mode, "turns": n, "dnf": True, "reason": why}

    for rep in range(1, o.repeats + 1):
        order = all_arms[rep % len(all_arms):] + all_arms[:rep % len(all_arms)]
        if "run" in modes:
            for n in points:
                for a in order:
                    if "run" not in a["modes"]:
                        continue
                    if skip(a, n):
                        if rep == 1:
                            write(a, rep, dnf_line(a, "run", n, "above max_turns %d" % a["max_turns"] if n > a["max_turns"] else "smaller N did not finish"))
                        continue
                    w = os.path.join(o.work, "run", a["arm"], str(n), str(rep))
                    os.makedirs(w)
                    r = cell(a, "run", n, w, o.cell_timeout)
                    if r.get("dnf") or r.get("error"):
                        dnf[a["arm"]] = min(dnf.get(a["arm"], 1 << 30), n)
                    write(a, rep, r)
                    if rep > 1:
                        shutil.rmtree(w, ignore_errors=True)
        if "resume" in modes:
            for n in points:
                for a in order:
                    if "resume" not in a["modes"] or skip(a, n):
                        continue
                    src = os.path.join(o.work, "run", a["arm"], str(n), "1")
                    if not os.path.exists(src):
                        continue
                    w = os.path.join(o.work, "resume", a["arm"], str(n), str(rep))
                    os.makedirs(os.path.dirname(w), exist_ok=True)
                    subprocess.run(["cp", "-a", src, w], check=True)
                    drop_caches(a["driver"])
                    write(a, rep, cell(a, "resume", n, w, o.cell_timeout))
                    shutil.rmtree(w, ignore_errors=True)
        for mode in ("idle", "start"):
            if mode not in modes:
                continue
            for a in order:
                if mode not in a["modes"]:
                    continue
                w = os.path.join(o.work, mode, a["arm"], str(rep))
                os.makedirs(w)
                write(a, rep, cell(a, mode, points[0], w, o.cell_timeout))
                shutil.rmtree(w, ignore_errors=True)
    if "fsync" in modes:
        for n in points:
            for a in all_arms:
                if "fsync" not in a["modes"] or skip(a, n):
                    continue
                w = os.path.join(o.work, "fsync", a["arm"], str(n))
                os.makedirs(w)
                write(a, 1, cell(a, "fsync", n, w, o.cell_timeout))
                shutil.rmtree(w, ignore_errors=True)

if __name__ == "__main__":
    main()
