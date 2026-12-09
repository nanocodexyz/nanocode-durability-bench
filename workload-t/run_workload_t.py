#!/usr/bin/env python3
"""
Workload T (Heavy / Massive Parallel Tool-Calling Durability) bare-metal orchestrator.
Runs N in {1, 10, 50, 100, 250} across nanocode (DO, SQLite, Postgres), Pi (DO, SQLite),
Claude Code, and Codex, plus cold-resume retention verification, fsync measurement,
and mid-tool-batch crash/resume recovery.
"""
import argparse, glob, json, os, resource, shutil, socket, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

DEFAULT_ARMS = [
    ("nanocode-driver", "nc-mem", False, False, False, 250),
    ("nanocode-driver", "nc-gatelog-sqlite-strict", True, True, True, 250),
    ("nanocode-driver", "nc-gatelog-sqlite-process", True, True, False, 250),
    ("nanocode-driver", "nc-gatelog-pg-strict", True, True, True, 250),
    ("nanocode-driver", "nc-gatelog-pg-process", True, True, False, 250),
    ("ts-driver", "ts-do-mem", False, False, False, 250),
    ("ts-driver", "ts-do-gatelog", True, True, True, 250),
    ("pi-driver", "pi-mem", False, False, False, 250),
    ("pi-driver", "pi-sqlite-strict", True, True, True, 250),
    ("pi-driver", "pi-sqlite-process", True, True, False, 250),
    ("pi-driver", "pi-do-mem", False, False, False, 250),
    ("pi-driver", "pi-do", True, True, True, 250),
    ("claude-code-driver", "claude-code-jsonl", True, True, True, 250),
    ("codex-driver", "codex-jsonl", True, True, True, 250),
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

def drop_caches(driver_dir):
    """Drop OS page cache and warm the driver's runtime binaries listed in <driver_dir>/warm.txt
    so cold resume reads only the session store from disk (matching nanocode-driver/run.py)."""
    dropped = False
    try:
        subprocess.run(["sync"], check=True, timeout=30)
        p = subprocess.run(["sudo", "-n", "tee", "/proc/sys/vm/drop_caches"], input="3\n", text=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
        dropped = (p.returncode == 0)
    except Exception:
        dropped = False
    warmed = 0
    warm_list = ROOT / driver_dir / "warm.txt"
    if warm_list.exists():
        for raw in warm_list.read_text().splitlines():
            pat = raw.strip()
            if not pat or pat.startswith("#"):
                continue
            full_pat = pat if pat.startswith("/") else str(ROOT / driver_dir / pat)
            for match in glob.glob(full_pat, recursive=True):
                mp = Path(match)
                if not mp.is_file():
                    continue
                try:
                    with open(mp, "rb") as f:
                        while f.read(1 << 20):
                            pass
                    warmed += 1
                except OSError:
                    pass
    return dropped, warmed

def run_cell(driver_dir, arm, mode, turns, work_dir, timeout_s, extra_env=None):
    run_sh = ROOT / driver_dir / "run.sh"
    if not run_sh.exists():
        return {"arm": arm, "mode": mode, "turns": turns, "workload": "T", "dnf": True, "dnf_reason": f"missing {run_sh}"}
    env = os.environ.copy()
    env["BENCH_WORKLOAD"] = "T"
    env["BENCH_T0_NS"] = str(time.time_ns())
    if extra_env: env.update(extra_env)
    cmd = [str(run_sh), "--arm", arm, "--mode", mode, "--turns", str(turns), "--work", str(work_dir), "--workload", "T"]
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
            rec.setdefault("turns", turns)
            rec["workload"] = "T"
            rec["wall_s"] = wall_s
            rec["cell_cpu_s"] = cpu_s
            if p.returncode != 0 and not rec.get("dnf"):
                rec["exit_code"] = p.returncode
                rec["stderr_tail"] = (p.stderr or "")[-800:]
            return rec
        return {"arm": arm, "mode": mode, "turns": turns, "workload": "T", "dnf": True, "dnf_reason": f"exit={p.returncode}", "wall_s": wall_s, "cell_cpu_s": cpu_s, "stderr_tail": (p.stderr or "")[-1200:], "stdout_tail": (p.stdout or "")[-400:]}
    except subprocess.TimeoutExpired as e:
        wall_s = round(time.monotonic() - t0, 3)
        err_s = (e.stderr or b"").decode("utf-8", "replace") if isinstance(e.stderr, bytes) else (e.stderr or "")
        return {"arm": arm, "mode": mode, "turns": turns, "workload": "T", "dnf": True, "dnf_reason": f"timeout>{timeout_s}s", "wall_s": wall_s, "stderr_tail": err_s[-800:]}

def write_jsonl(path, rec):
    with open(path, "a") as f:
        f.write(json.dumps(rec) + "\n")
        f.flush()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--turns", default="1,10,50,100,250")
    ap.add_argument("--arms", default="")
    ap.add_argument("--timeout", type=int, default=420)
    ap.add_argument("--work-root", default="/var/tmp/ndb-wt")
    ap.add_argument("--skip-crash", action="store_true")
    ap.add_argument("--skip-fsync", action="store_true")
    ap.add_argument("--skip-matched-spawn", action="store_true")
    args = ap.parse_args()
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    jsonl_path = out_dir / "results.jsonl"
    work_root = Path(args.work_root)
    work_root.mkdir(parents=True, exist_ok=True)
    ns = [int(x) for x in args.turns.split(",") if x.strip()]
    arm_filter = {x.strip() for x in args.arms.split(",") if x.strip()}
    arms = [a for a in DEFAULT_ARMS if not arm_filter or a[1] in arm_filter]
    meta = host_meta()
    (out_dir / "host.json").write_text(json.dumps(meta, indent=2) + "\n")
    print(f"[workload-t] host={meta}", flush=True)
    dnf_at = {}
    for n in ns:
        print(f"\n=== SWEEP N={n} ===", flush=True)
        for driver_dir, arm, needs_resume, needs_fsync, _needs_crash, max_n in arms:
            if n > max_n: continue
            if arm in dnf_at:
                rec = {"arm": arm, "mode": "run", "turns": n, "workload": "T", "dnf": True, "dnf_reason": f"skipped (DNF at N={dnf_at[arm][0]}: {dnf_at[arm][1]})", "host": meta}
                write_jsonl(jsonl_path, rec)
                print(f"  [{arm} N={n}] SKIP (prior DNF at N={dnf_at[arm][0]})", flush=True)
                continue
            wdir = work_root / f"{arm}-n{n}"
            shutil.rmtree(wdir, ignore_errors=True)
            wdir.mkdir(parents=True, exist_ok=True)
            print(f"  [{arm} N={n}] run...", end=" ", flush=True)
            rec = run_cell(driver_dir, arm, "run", n, wdir, args.timeout)
            rec["host"] = meta
            write_jsonl(jsonl_path, rec)
            if rec.get("dnf"):
                dnf_at[arm] = (n, (rec.get("dnf_reason") or rec.get("reason") or "dnf"))
                print(f"DNF ({rec.get('dnf_reason')}) wall={rec.get('wall_s')}s", flush=True)
                shutil.rmtree(wdir, ignore_errors=True)
                continue
            print(f"OK turn={rec.get('turn_ms_mean')}ms rss={rec.get('peak_rss_mb')}MB iso={rec.get('isolate_peak_mib','-')}MiB disk={rec.get('disk_bytes_after_close')}B maxVal={rec.get('max_single_value_bytes','-')} wall={rec.get('wall_s')}s", flush=True)
            if needs_resume:
                dropped, warmed = drop_caches(driver_dir)
                print(f"  [{arm} N={n}] resume (drop_caches={dropped}, warmed={warmed})...", end=" ", flush=True)
                rrec = run_cell(driver_dir, arm, "resume", n, wdir, args.timeout)
                rrec["host"] = meta
                rrec["caches_dropped"] = dropped
                rrec["warm_files_read"] = warmed
                write_jsonl(jsonl_path, rrec)
                print(f"{'DNF' if rrec.get('dnf') else 'OK'} resume={rrec.get('resume_ms')}ms retention={rrec.get('output_retention_ratio','-')} intact={rrec.get('intact_outputs','-')}/{rrec.get('expected_outputs','-')}", flush=True)
            shutil.rmtree(wdir, ignore_errors=True)
            if needs_fsync and not args.skip_fsync and n == 10:
                fdir = work_root / f"{arm}-fsync-n{n}"
                shutil.rmtree(fdir, ignore_errors=True)
                fdir.mkdir(parents=True, exist_ok=True)
                print(f"  [{arm} N={n}] fsync...", end=" ", flush=True)
                frec = run_cell(driver_dir, arm, "fsync", n, fdir, args.timeout)
                frec["host"] = meta
                write_jsonl(jsonl_path, frec)
                print(f"{'DNF' if frec.get('dnf') else 'OK'} fsyncs={frec.get('fsyncs')}", flush=True)
                shutil.rmtree(fdir, ignore_errors=True)
    if not args.skip_matched_spawn:
        wt_emit = ROOT / "workload-t" / "wt_emit"
        if not wt_emit.exists():
            wt_emit = ROOT / "claude-code-driver" / "wt_emit"
        control_arms = [a for a in [("nanocode-driver", "nc-gatelog-sqlite-strict"), ("pi-driver", "pi-sqlite-strict")] if not arm_filter or a[1] in arm_filter]
        control_ns = [n for n in [10, 100, 250] if n in ns]
        if control_arms and control_ns and wt_emit.exists():
            print("\n=== MATCHED TOOL-EXEC CONTROL (24x bash -c wt_emit/turn) ===", flush=True)
            for n in control_ns:
                for driver_dir, arm in control_arms:
                    wdir = work_root / f"{arm}-matched-n{n}"
                    shutil.rmtree(wdir, ignore_errors=True)
                    wdir.mkdir(parents=True, exist_ok=True)
                    print(f"  [{arm} N={n}] matched-spawn...", end=" ", flush=True)
                    mrec = run_cell(driver_dir, arm, "run", n, wdir, args.timeout, extra_env={"BENCH_TOOL_EXEC": "wt_emit", "BENCH_WT_EMIT": str(wt_emit)})
                    mrec["mode"] = "run_matched_spawn"
                    mrec["host"] = meta
                    write_jsonl(jsonl_path, mrec)
                    print(f"{'DNF' if mrec.get('dnf') else 'OK'} turn={mrec.get('turn_ms_mean')}ms tool={mrec.get('tool_exec_ms_per_turn','-')}ms harness={mrec.get('harness_ms_per_turn','-')}ms wall={mrec.get('wall_s')}s", flush=True)
                    shutil.rmtree(wdir, ignore_errors=True)
    if not args.skip_crash:
        print("\n=== CRASH RECOVERY (mid-turn kill after Round 1 of 3, post-edit) ===", flush=True)
        for driver_dir, arm, _nr, _nf, needs_crash, _mn in arms:
            if not needs_crash: continue
            cdir = work_root / f"{arm}-crash"
            shutil.rmtree(cdir, ignore_errors=True)
            cdir.mkdir(parents=True, exist_ok=True)
            print(f"  [{arm}] crash...", end=" ", flush=True)
            crec = run_cell(driver_dir, arm, "crash", 4, cdir, args.timeout)
            crec["host"] = meta
            write_jsonl(jsonl_path, crec)
            print(f"{'DNF' if crec.get('dnf') else 'OK'} dupes={crec.get('duplicate_tool_executions','-')} ext_dupes={crec.get('duplicate_external_executions','-')} parity={crec.get('state_parity','-')} ret={crec.get('output_retention_ratio','-')}", flush=True)
            shutil.rmtree(cdir, ignore_errors=True)
    print(f"\n[workload-t] done -> {jsonl_path}", flush=True)

if __name__ == "__main__":
    main()
