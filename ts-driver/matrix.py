#!/usr/bin/env python3
"""matrix.py: the full ts-driver matrix on this box, as SPEC.md describes (bench.sh's job, done here for this lane):
every arm of arms.txt x its modes x N in POINTS, REPEATS repeats for run/resume/idle/start (arm order rotates per
repeat), fsync once (counts are deterministic), resume on a fresh cp -a of repeat 1's run directory after
sync + drop_caches. One JSON line per invocation appended to --out, with host, repeat and driver added.
  python3 matrix.py --out results/lanes/ts.jsonl [--points 1,100,1000,6400] [--repeats 3] [--work /pg/ndb/work] [--arms a,b]
"""
import argparse, json, os, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))


def sh(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True).stdout.strip()


def host():
    gov = sh("cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null") or "n/a"
    return {"cpu": sh("lscpu | sed -n 's/^Model name: *//p'"), "vcpus": int(sh("nproc")), "kernel": sh("uname -r"),
            "governor": gov, "box": os.environ.get("BOX", sh("hostname")), "mem_gb": round(int(sh("awk '/MemTotal/{print $2}' /proc/meminfo")) / 1048576, 1)}


def drop_caches():
    subprocess.run("sync; echo 3 | sudo -n tee /proc/sys/vm/drop_caches >/dev/null", shell=True)


def invoke(arm, mode, turns, work, timeout):
    env = dict(os.environ, BENCH_T0_NS=str(time.time_ns()))
    t0 = time.time()
    try:
        p = subprocess.run([os.path.join(HERE, "run.sh"), "--arm", arm, "--mode", mode, "--turns", str(turns), "--work", work],
                           capture_output=True, text=True, timeout=timeout, env=env)
        lines = [l for l in p.stdout.splitlines() if l.startswith("{")]
        if p.returncode == 0 and lines:
            row = json.loads(lines[-1])
        else:
            row = {"arm": arm, "mode": mode, "turns": turns, "error": (p.stderr or p.stdout)[-1500:]}
    except subprocess.TimeoutExpired:
        row = {"arm": arm, "mode": mode, "turns": turns, "error": "timeout after %ds (DNF)" % timeout}
    row["wall_s"] = round(time.time() - t0, 3)
    return row


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--out", required=True)
    a.add_argument("--points", default="1,100,1000,6400")
    a.add_argument("--repeats", type=int, default=3)
    a.add_argument("--work", default="/pg/ndb/work")
    a.add_argument("--arms", default="")
    a.add_argument("--modes", default="run,resume,fsync,idle,start")
    a.add_argument("--timeout", type=int, default=3600)
    o = a.parse_args()
    arms = []
    for line in open(os.path.join(HERE, "arms.txt")):
        if line.strip() and not line.startswith("#"):
            f = line.split()
            arms.append({"arm": f[0], "modes": f[5].split(","), "max_turns": int(f[6])})
    if o.arms:
        arms = [x for x in arms if x["arm"] in o.arms.split(",")]
    points = [int(p) for p in o.points.split(",")]
    wanted = o.modes.split(",")
    h = host()
    os.makedirs(os.path.dirname(os.path.abspath(o.out)), exist_ok=True)
    done = set()
    if os.path.exists(o.out):
        for line in open(o.out):
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if not r.get("error"):
                done.add((r.get("repeat"), r.get("arm"), r.get("mode"), r.get("turns")))
    out = open(o.out, "a")

    def have(rep, arm, mode, n):
        # a rerun skips what the out file already holds (resume/idle/start lines record their own turns)
        return (rep, arm, mode, n) in done or (mode in ("idle", "start") and any(k[:3] == (rep, arm, mode) for k in done))

    def emit(row, rep):
        row.update({"host": h, "repeat": rep, "driver": "ts"})
        out.write(json.dumps(row) + "\n")
        out.flush()
        print(json.dumps({k: row.get(k) for k in ("repeat", "arm", "mode", "turns", "turn_ms_mean", "resume_ms", "fsyncs", "idle_kib_per_session", "main_to_ready_ms", "wall_s", "error")}), flush=True)

    def wdir(*parts):
        return os.path.join(o.work, "-".join(str(p) for p in parts))

    for rep in range(1, o.repeats + 1):
        k = (rep - 1) % len(arms)
        order = arms[k:] + arms[:k]
        for n in points:
            for arm in order:
                if n > arm["max_turns"]:
                    continue
                if "run" in arm["modes"] and "run" in wanted and not have(rep, arm["arm"], "run", n):
                    d = wdir(arm["arm"], n, "r%d" % rep)
                    shutil.rmtree(d, ignore_errors=True)
                    emit(invoke(arm["arm"], "run", n, d, o.timeout), rep)
                if "resume" in arm["modes"] and "resume" in wanted and not have(rep, arm["arm"], "resume", n):
                    src = wdir(arm["arm"], n, "r1")
                    d = wdir(arm["arm"], n, "resume", "r%d" % rep)
                    shutil.rmtree(d, ignore_errors=True)
                    subprocess.run(["cp", "-a", src, d])
                    drop_caches()
                    emit(invoke(arm["arm"], "resume", n, d, o.timeout), rep)
                    shutil.rmtree(d, ignore_errors=True)
                if rep == 1 and "fsync" in arm["modes"] and "fsync" in wanted and not have(rep, arm["arm"], "fsync", n):
                    d = wdir(arm["arm"], n, "fsync")
                    shutil.rmtree(d, ignore_errors=True)
                    emit(invoke(arm["arm"], "fsync", n, d, o.timeout), rep)
                    shutil.rmtree(d, ignore_errors=True)
                if rep > 1:
                    shutil.rmtree(wdir(arm["arm"], n, "r%d" % rep), ignore_errors=True)
        for arm in order:
            for mode in ("idle", "start"):
                if mode in arm["modes"] and mode in wanted and not have(rep, arm["arm"], mode, None):
                    d = wdir(arm["arm"], mode, "r%d" % rep)
                    shutil.rmtree(d, ignore_errors=True)
                    emit(invoke(arm["arm"], mode, min(points), d, o.timeout), rep)
                    shutil.rmtree(d, ignore_errors=True)


if __name__ == "__main__":
    main()
