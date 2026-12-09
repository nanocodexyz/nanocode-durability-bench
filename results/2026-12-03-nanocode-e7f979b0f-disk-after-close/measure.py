
import subprocess, json, sys, os, shutil, statistics, time
OUT = sys.argv[1]; REPS = int(sys.argv[2]); VARIANTS = sys.argv[3].split(","); NS = [int(x) for x in sys.argv[4].split(",")]
ARMS = sys.argv[5].split(",") if len(sys.argv) > 5 else ["nc-gatelog-sqlite-process", "nc-gatelog-sqlite-strict"]
MODES = sys.argv[6].split(",") if len(sys.argv) > 6 else ["run"]
H = os.path.expanduser("~/bench")
f = open(OUT, "a")
for rep in range(REPS):
    order = VARIANTS[rep % len(VARIANTS):] + VARIANTS[:rep % len(VARIANTS)]
    for n in NS:
        for arm in ARMS:
            for mode in MODES:
                for v in order:
                    if v == "omp" and (arm != ARMS[0] or mode != "run"):
                        continue
                    work = f"/var/tmp/m/{v}-{arm}-{n}"
                    shutil.rmtree(work, ignore_errors=True); os.makedirs(work)
                    if v == "omp":
                        cmd = [f"{H}/omp-driver/run.sh", "--arm", "omp-jsonl", "--mode", "run", "--turns", str(n), "--work", work]
                        env = dict(os.environ)
                    else:
                        if mode == "resume":
                            env = dict(os.environ, NC_DRIVER_BIN=os.path.expanduser(f"~/drv/{v}/target/dist/nanocode-driver"))
                            subprocess.run([f"{H}/nanocode-driver/run.sh", "--arm", arm, "--mode", "run", "--turns", str(n), "--work", work], capture_output=True, env=env, check=True)
                        cmd = [f"{H}/nanocode-driver/run.sh", "--arm", arm, "--mode", mode, "--turns", str(n), "--work", work]
                        env = dict(os.environ, NC_DRIVER_BIN=os.path.expanduser(f"~/drv/{v}/target/dist/nanocode-driver"))
                    p = subprocess.run(cmd, capture_output=True, text=True, env=env)
                    lines = [l for l in p.stdout.splitlines() if l.startswith("{")]
                    if not lines:
                        print("FAIL", v, arm, n, mode, p.stderr[-800:], flush=True); continue
                    o = json.loads(lines[-1]); o.update(bin=v, rep=rep, n=n, measured_mode=mode)
                    o["files_after"] = sorted(os.listdir(work))
                    f.write(json.dumps(o) + "\n"); f.flush()
                if arm != ARMS[0] and "omp" in order: pass
    print("rep", rep, "done", time.strftime("%H:%M:%S"), flush=True)
