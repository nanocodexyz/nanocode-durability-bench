#!/usr/bin/env python3
"""Workload F (Failure, Crash-Recovery & Parallel Tool-Call Tradeoffs) bare-metal orchestrator."""
import argparse, json, os, resource, shutil, socket, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

DEFAULT_ARMS = [
    ("nanocode-driver", "nc-gatelog-sqlite-strict"),
    ("nanocode-driver", "nc-gatelog-sqlite-process"),
    ("pi-driver", "pi-sqlite-strict"),
    ("pi-driver", "pi-sqlite-process"),
    ("claude-code-driver", "claude-code-jsonl"),
    ("codex-driver", "codex-jsonl"),
]

def host_meta():
    def cmd_out(c):
        try: return subprocess.check_output(c, shell=True, text=True, stderr=subprocess.DEVNULL).strip()
        except Exception: return ""
    return {
        "hostname": socket.gethostname(),
        "kernel": cmd_out("uname -r"),
        "cpu": cmd_out("lscpu | sed -n 's/^Model name: *//p' | head -n1"),
        "cpus": os.cpu_count(),
        "mem_gib": round(os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / (1024**3), 1),
    }

def write_jsonl(path, rec):
    with open(path, "a") as f:
        f.write(json.dumps(rec) + "\n")
        f.flush()

def ensure_wf_tool():
    src = ROOT / "workload-f" / "wf_tool.c"
    dst = ROOT / "workload-f" / "wf_tool"
    if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
        subprocess.run(["cc", "-O2", "-o", str(dst), str(src)], check=True)
    return dst

def run_cell(driver_dir, arm, mode, scenario, turns, work_dir, timeout_s):
    run_sh = ROOT / driver_dir / "run.sh"
    if not run_sh.exists():
        return {"arm": arm, "mode": mode, "scenario": scenario, "workload": "F", "dnf": True, "dnf_reason": f"missing {run_sh}"}
    env = os.environ.copy()
    env["BENCH_WORKLOAD"] = "failure"
    env["BENCH_SCENARIO"] = scenario
    env["BENCH_T0_NS"] = str(time.time_ns())
    cmd = [str(run_sh), "--arm", arm, "--mode", mode, "--turns", str(turns), "--work", str(work_dir), "--workload", "failure", "--scenario", scenario]
    r0 = resource.getrusage(resource.RUSAGE_CHILDREN)
    t0 = time.monotonic()
    try:
        p = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=timeout_s)
        wall_s = round(time.monotonic() - t0, 3)
        r1 = resource.getrusage(resource.RUSAGE_CHILDREN)
        cpu_s = round((r1.ru_utime - r0.ru_utime) + (r1.ru_stime - r0.ru_stime), 4)
        lines = [ln.strip() for ln in (p.stdout or "").splitlines() if ln.strip().startswith("{")]
        if lines:
            rec = json.loads(lines[-1])
            rec.setdefault("arm", arm)
            rec.setdefault("mode", mode)
            rec.setdefault("scenario", scenario)
            rec["workload"] = "F"
            rec["wall_s"] = wall_s
            rec["cell_cpu_s"] = cpu_s
            if p.returncode != 0 and not rec.get("dnf"):
                rec["exit_code"] = p.returncode
                rec["stderr_tail"] = (p.stderr or "")[-1200:]
            return rec
        return {"arm": arm, "mode": mode, "scenario": scenario, "workload": "F", "dnf": True, "dnf_reason": f"exit={p.returncode}", "wall_s": wall_s, "cell_cpu_s": cpu_s, "stderr_tail": (p.stderr or "")[-1500:], "stdout_tail": (p.stdout or "")[-400:]}
    except subprocess.TimeoutExpired as e:
        wall_s = round(time.monotonic() - t0, 3)
        err_s = (e.stderr or b"").decode("utf-8", "replace") if isinstance(e.stderr, bytes) else (e.stderr or "")
        return {"arm": arm, "mode": mode, "scenario": scenario, "workload": "F", "dnf": True, "dnf_reason": f"timeout>{timeout_s}s", "wall_s": wall_s, "stderr_tail": err_s[-1200:]}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--arms", default="")
    ap.add_argument("--scenarios", default="f1,f2,f3,f4a,f4b")
    ap.add_argument("--cost-fast-turns", type=int, default=10)
    ap.add_argument("--cost-stream-turns", type=int, default=5)
    ap.add_argument("--skip-cost", action="store_true")
    ap.add_argument("--timeout", type=int, default=240)
    ap.add_argument("--work-root", default="/var/tmp/ndb-wf")
    args = ap.parse_args()
    ensure_wf_tool()
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    jsonl_path = out_dir / "results.jsonl"
    if jsonl_path.exists(): jsonl_path.unlink()
    work_root = Path(args.work_root)
    work_root.mkdir(parents=True, exist_ok=True)
    arm_filter = {x.strip() for x in args.arms.split(",") if x.strip()}
    arms = [a for a in DEFAULT_ARMS if not arm_filter or a[1] in arm_filter]
    scenarios = [x.strip() for x in args.scenarios.split(",") if x.strip()]
    meta = host_meta()
    (out_dir / "host.json").write_text(json.dumps(meta, indent=2) + "\n")
    print(f"[workload-f] host={meta}", flush=True)
    for sc in scenarios:
        print(f"\n=== SCENARIO {sc.upper()} ===", flush=True)
        for driver_dir, arm in arms:
            wdir = work_root / f"{arm}-{sc}"
            shutil.rmtree(wdir, ignore_errors=True)
            wdir.mkdir(parents=True, exist_ok=True)
            print(f"  [{arm} {sc}]...", end=" ", flush=True)
            rec = run_cell(driver_dir, arm, "crash", sc, 2, wdir, args.timeout)
            rec["host"] = meta
            write_jsonl(jsonl_path, rec)
            if rec.get("dnf"):
                print(f"DNF ({rec.get('dnf_reason')}) err={rec.get('stderr_tail','')[-200:]}", flush=True)
            else:
                print(f"OK behavior={rec.get('behavior')} rec_ms={rec.get('recovery_ms')} wall={rec.get('wall_s')}s", flush=True)
            shutil.rmtree(wdir, ignore_errors=True)
    if not args.skip_cost:
        for sc, n_turns in [("cost-fast", args.cost_fast_turns), ("cost-stream", args.cost_stream_turns)]:
            print(f"\n=== MATCHED COST-OF-DURABILITY: {sc} (N={n_turns}) ===", flush=True)
            for driver_dir, arm in arms:
                for mode in ("run", "fsync"):
                    wdir = work_root / f"{arm}-{sc}-{mode}"
                    shutil.rmtree(wdir, ignore_errors=True)
                    wdir.mkdir(parents=True, exist_ok=True)
                    print(f"  [{arm} {sc} {mode}]...", end=" ", flush=True)
                    rec = run_cell(driver_dir, arm, mode, sc, n_turns, wdir, args.timeout)
                    rec["host"] = meta
                    write_jsonl(jsonl_path, rec)
                    if rec.get("dnf"):
                        print(f"DNF ({rec.get('dnf_reason')})", flush=True)
                    else:
                        print(f"OK turn_ms={rec.get('turn_ms_mean')} harness_ms={rec.get('harness_ms_per_turn','-')} wb={rec.get('write_bytes')} fsyncs={rec.get('fsyncs','-')} wall={rec.get('wall_s')}s", flush=True)
                    shutil.rmtree(wdir, ignore_errors=True)
    print(f"\n[workload-f] wrote {jsonl_path}", flush=True)

if __name__ == "__main__":
    main()
