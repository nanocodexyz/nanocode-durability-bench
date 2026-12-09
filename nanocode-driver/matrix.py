#!/usr/bin/env python3
"""Lane matrix for this driver alone (bench.sh runs every driver; this is the nc lane's own full matrix):
every arm x mode x N, REPEATS timed repeats, arm order rotated per repeat, one timed run at a time.
counts (fsync) come from repeat 1; resume repeats resume a cp -a copy of repeat 1's run, after dropping the OS caches.

  matrix.py --out ../results/lanes/nc.jsonl [--points 1,100,1000,6400] [--repeats 3] [--arms a,b] [--work /pg/ndb-nc]
"""
import argparse, json, os, platform, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))


def sh(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True).stdout.strip()


def host():
    gov = sh("cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null") or "unknown"
    return {"cpu": sh("lscpu | sed -n 's/^Model name: *//p'"), "vcpus": os.cpu_count(), "kernel": platform.release(),
            "governor": gov, "box": os.environ.get("BOX_NAME", platform.node())}


def arms():
    out = []
    with open(os.path.join(HERE, "arms.txt")) as f:
        for line in f:
            if line.strip() and not line.startswith("#"):
                p = line.split()
                out.append((p[0], p[5].split(","), int(p[6])))
    return out


def drop():
    subprocess.run("sync && echo 3 | sudo -n tee /proc/sys/vm/drop_caches >/dev/null", shell=True)


def call(arm, mode, n, work):
    t = time.time()
    p = subprocess.run([os.path.join(HERE, "run.sh"), "--arm", arm, "--mode", mode, "--turns", str(n), "--work", work],
                       capture_output=True, text=True)
    if p.returncode != 0:
        return {"arm": arm, "mode": mode, "turns": n, "error": (p.stderr or p.stdout)[-2000:]}
    out = json.loads([l for l in p.stdout.splitlines() if l.startswith("{")][-1])
    out["cell_s"] = round(time.time() - t, 3)
    return out


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--out", required=True)
    a.add_argument("--points", default="1,100,1000,6400")
    a.add_argument("--repeats", type=int, default=3)
    a.add_argument("--rep-from", type=int, default=1, help="first repeat to run (resume always copies repeat 1's run)")
    a.add_argument("--arms", default="")
    a.add_argument("--modes", default="run,resume,fsync,idle,start")
    a.add_argument("--work", default="/pg/ndb-nc")
    o = a.parse_args()
    table = [x for x in arms() if not o.arms or x[0] in o.arms.split(",")]
    modes = o.modes.split(",")
    points = [int(x) for x in o.points.split(",")]
    h = host()
    os.makedirs(os.path.dirname(os.path.abspath(o.out)), exist_ok=True)
    if o.rep_from == 1:
        shutil.rmtree(o.work, ignore_errors=True)
    os.makedirs(o.work, exist_ok=True)
    f = open(o.out, "a")

    def emit(out, rep):
        out.update(host=h, repeat=rep, driver="nanocode-driver")
        f.write(json.dumps(out) + "\n")
        f.flush()
        print(json.dumps({k: out.get(k) for k in ("arm", "mode", "turns", "repeat", "turn_ms_mean", "write_bytes", "resume_ms", "fsyncs", "idle_kib_per_session", "main_to_ready_ms", "error")}), flush=True)

    for rep in range(o.rep_from, o.repeats + 1):
        order = table[(rep - 1) % len(table):] + table[:(rep - 1) % len(table)]
        for n in points:
            for arm, am, cap in order:
                if n > cap:
                    continue
                if "run" in modes and "run" in am:
                    work = os.path.join(o.work, f"run-{arm}-{n}-{rep}")
                    emit(call(arm, "run", n, work), rep)
                    if rep > 1 and "resume" in am:
                        shutil.rmtree(work, ignore_errors=True)
            if "resume" in modes:
                for arm, am, cap in order:
                    if n > cap or "resume" not in am:
                        continue
                    src = os.path.join(o.work, f"run-{arm}-{n}-1")
                    if not os.path.isdir(src):
                        continue
                    work = os.path.join(o.work, f"resume-{arm}-{n}-{rep}")
                    shutil.rmtree(work, ignore_errors=True)
                    subprocess.run(["cp", "-a", src, work], check=True)
                    drop()
                    emit(call(arm, "resume", n, work), rep)
                    shutil.rmtree(work, ignore_errors=True)
            if rep == 1 and "fsync" in modes:
                for arm, am, cap in order:
                    if n <= cap and "fsync" in am:
                        work = os.path.join(o.work, f"fsync-{arm}-{n}")
                        emit(call(arm, "fsync", n, work), rep)
                        shutil.rmtree(work, ignore_errors=True)
        for arm, am, cap in order:
            for mode in ("idle", "start"):
                if mode in modes and mode in am:
                    work = os.path.join(o.work, f"{mode}-{arm}-{rep}")
                    emit(call(arm, mode, points[0], work), rep)
                    shutil.rmtree(work, ignore_errors=True)
    subprocess.run([os.path.join(HERE, "run.sh"), "--mode", "gc"])


if __name__ == "__main__":
    main()
