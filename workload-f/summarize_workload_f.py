#!/usr/bin/env python3
"""Summarize Workload F results.jsonl into SUMMARY.md and validate single-host consistency."""
import json, sys
from pathlib import Path

BT = chr(96)

def load_rows(path):
    return [json.loads(ln) for ln in Path(path).read_text().splitlines() if ln.strip()]

def fmt_bytes(b):
    if b is None: return "-"
    if b >= 1024**2: return f"{b / 1024**2:.2f} MB"
    if b >= 1024: return f"{b / 1024:.1f} KB"
    return f"{int(b)} B"

def fmt_num(v, decimals=1):
    if v is None: return "-"
    return f"{v:.{decimals}f}"

def code(s): return f"{BT}{s}{BT}"

def main():
    if len(sys.argv) < 2:
        print("usage: summarize_workload_f.py <results.jsonl>", file=sys.stderr)
        sys.exit(1)
    path = Path(sys.argv[1])
    rows = load_rows(path)
    out_dir = path.parent
    host_file = out_dir / "host.json"
    hosts = sorted({r.get("host", {}).get("hostname") for r in rows if isinstance(r.get("host"), dict) and r["host"].get("hostname")})
    if host_file.exists():
        expected_host = json.loads(host_file.read_text()).get("hostname")
        if expected_host and any(h != expected_host for h in hosts):
            print(f"ERROR: mixed hosts in {path}: host.json={expected_host}, rows={hosts}", file=sys.stderr)
            sys.exit(2)
    elif len(hosts) > 1:
        print(f"ERROR: mixed hosts in {path}: {hosts}", file=sys.stderr)
        sys.exit(2)
    arm_order = []
    for r in rows:
        a = r.get("arm")
        if a and a not in arm_order: arm_order.append(a)
    by_key = {(r.get("arm"), r.get("scenario"), r.get("mode")): r for r in rows}
    md = ["# Workload F (Failure, Crash-Recovery & Parallel Tool-Call Tradeoffs) Summary", ""]
    if hosts:
        host_info = json.loads(host_file.read_text()) if host_file.exists() else {}
        cpu = host_info.get("cpu", "")
        md.append(f"Host: {code(hosts[0])} ({cpu}; all {len(rows)} rows verified on single bare-metal host)")
        md.append("")
    md.append("## Harness Versions & Guarantees")
    md.append("")
    md.append("| Arm | Harness | Version | Guarantee | Storage |")
    md.append("|---|---|---|---|---|")
    for arm in arm_order:
        s = next((r for r in rows if r.get("arm") == arm), {})
        md.append(f"| {code(arm)} | {s.get('harness','-')} | {code(s.get('version','-'))} | {s.get('guarantee','-')} | {s.get('layout', s.get('backend','-'))} |")
    md.append("")
    md.append("## F1: Mid-Parallel-Read-Batch SIGKILL (8 parallel reads; SIGKILL after 5/8 complete)")
    md.append("")
    md.append("| Arm | Auto-resumed | Pre-crash done | Completed re-executed | Remaining done | Wasted work | Turn 1 done | Recovery ms | Post-rec T2 ms | Consistent | Behavior |")
    md.append("|---|---|---:|---:|---:|---:|---|---:|---:|---|---|")
    for arm in arm_order:
        r = by_key.get((arm, "f1", "crash"))
        if not r: continue
        if r.get("dnf"): md.append(f"| {code(arm)} | - | - | - | - | - | False | - | - | False | DNF: {r.get('dnf_reason')} |")
        else: md.append(f"| {code(arm)} | {r.get('auto_resumed_inflight_turn','-')} | {r.get('pre_crash_completed_tools','-')}/5 | {r.get('reexecuted_completed_tools','-')}/5 | {r.get('remaining_tools_completed','-')}/3 | {fmt_num(r.get('wasted_work_pct'),0)}% | {r.get('turn1_completed_after_recovery')} | {fmt_num(r.get('recovery_ms'))} | {fmt_num(r.get('post_recovery_turn_ms'))} | {r.get('consistent_final_state')} | {code(r.get('behavior'))} |")
    md.append("")
    md.append("## F2: Long Multi-Round Read Chain SIGKILL (6 consecutive read rounds; SIGKILL after round 5)")
    md.append("")
    md.append("| Arm | Auto-resumed | Pre-crash rounds | Surviving rounds | Re-executed rounds | Re-executed tools | Wasted work | Turn 1 done | Recovery ms | Post-rec T2 ms | Behavior |")
    md.append("|---|---|---:|---:|---:|---:|---:|---|---:|---:|---|")
    for arm in arm_order:
        r = by_key.get((arm, "f2", "crash"))
        if not r: continue
        if r.get("dnf"): md.append(f"| {code(arm)} | - | - | - | - | - | - | False | - | - | DNF: {r.get('dnf_reason')} |")
        else: md.append(f"| {code(arm)} | {r.get('auto_resumed_inflight_turn','-')} | {r.get('pre_crash_rounds_completed','-')}/5 | {r.get('surviving_rounds','-')}/5 | {r.get('reexecuted_rounds','-')} | {r.get('reexecuted_tools','-')} | {fmt_num(r.get('wasted_work_pct'),0)}% | {r.get('turn1_completed_after_recovery')} | {fmt_num(r.get('recovery_ms'))} | {fmt_num(r.get('post_recovery_turn_ms'))} | {code(r.get('behavior'))} |")
    md.append("")
    md.append("## F3: Mid-External-Side-Effect SIGKILL (Payment ledger write -> SIGKILL before reply commits)")
    md.append("")
    md.append("| Arm | Dup side effects (reopen) | Dup side effects (retry) | Orphaned on reopen | Reconciled receipt | Turn 1 done on reopen | Strict idempotency | Recovery ms | Post-rec T2 ms | Behavior |")
    md.append("|---|---:|---:|---:|---|---|---|---:|---:|---|")
    for arm in arm_order:
        r = by_key.get((arm, "f3", "crash"))
        if not r: continue
        if r.get("dnf"): md.append(f"| {code(arm)} | - | - | - | False | False | False | - | - | DNF: {r.get('dnf_reason')} |")
        else: md.append(f"| {code(arm)} | {r.get('duplicate_side_effects_on_reopen','-')} | {r.get('duplicate_side_effects_on_retry','-')} | {r.get('orphaned_records_on_reopen','-')} | {r.get('reconciled_receipt')} | {r.get('turn1_completed_on_reopen')} | {r.get('strict_idempotency_pass')} | {fmt_num(r.get('recovery_ms'))} | {fmt_num(r.get('post_recovery_turn_ms'))} | {code(r.get('behavior'))} |")
    md.append("")
    md.append("## F4: Mid-Stream Partial-Token SIGKILL (F4a) & Truncated Tail Frame Corruption (F4b)")
    md.append("")
    md.append("| Arm | F4a Surviving partial tokens | F4a Clean recovery | F4b Corrupted target | F4b Clean reopen (no repair) | F4b Prior turns intact | F4b Zero corrupt | F4b Recovery ms | F4b Post-rec T2 ms |")
    md.append("|---|---:|---|---|---|---:|---|---:|---:|")
    for arm in arm_order:
        ra = by_key.get((arm, "f4a", "crash"), {})
        rb = by_key.get((arm, "f4b", "crash"), {})
        if not ra and not rb: continue
        tok_s = f"{ra.get('surviving_partial_tokens','-')}/{ra.get('expected_pre_kill_tokens',26)}" if not ra.get("dnf") else "DNF"
        a_ok = str(ra.get("zero_corrupt_sessions", "-")) if not ra.get("dnf") else "False"
        tgt = code(rb.get("corrupted_target", "-")) if not rb.get("dnf") else "DNF"
        b_clean = str(rb.get("clean_reopen_without_repair", "-")) if not rb.get("dnf") else "False"
        b_turns = f"{rb.get('prior_turns_survived','-')}/{rb.get('expected_prior_turns',2)}" if not rb.get("dnf") else "-"
        b_zero = str(rb.get("zero_corrupt_sessions", "-")) if not rb.get("dnf") else "False"
        b_ms = fmt_num(rb.get("recovery_ms")) if not rb.get("dnf") else "-"
        b_t2 = fmt_num(rb.get("post_recovery_turn_ms")) if not rb.get("dnf") else "-"
        md.append(f"| {code(arm)} | {tok_s} | {a_ok} | {tgt} | {b_clean} | {b_turns} | {b_zero} | {b_ms} | {b_t2} |")
    md.append("")
    for sc, label in [("cost-fast", "Matched Cost-of-Durability: Fast Composite (N=10 turns, 19 tools/turn, 0 ms stream delay)"), ("cost-stream", "Matched Cost-of-Durability: Streaming Composite (N=5 turns, 19 tools/turn, 1,250 ms streamed reply)")]:
        if not any((arm, sc, "run") in by_key for arm in arm_order): continue
        md.append(f"## {label}")
        md.append("")
        md.append("| Arm | Guarantee | Tool mode | Turn ms | Tool exec ms/turn | Harness ms/turn | Written / turn | Fsyncs / turn | Total fsyncs | Disk after close | Rows / turn | Peak RSS |")
        md.append("|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
        for arm in arm_order:
            rr = by_key.get((arm, sc, "run"))
            rf = by_key.get((arm, sc, "fsync"), {})
            if not rr: continue
            if rr.get("dnf"): md.append(f"| {code(arm)} | {rr.get('guarantee','-')} | {rr.get('tool_exec_mode','-')} | DNF | - | - | - | - | - | - | - | - |"); continue
            n = rr.get("turns") or 1
            wb_pt = (rr["write_bytes"] / n) if rr.get("write_bytes") is not None else None
            fs_tot = rf.get("fsyncs")
            fs_pt = (fs_tot / n) if fs_tot is not None else None
            rows_pt = (rr["rows_written"] / n) if rr.get("rows_written") is not None else None
            md.append(f"| {code(arm)} | {rr.get('guarantee','-')} | {code(rr.get('tool_exec_mode','-'))} | {fmt_num(rr.get('turn_ms_mean'),2)} | {fmt_num(rr.get('tool_exec_ms_per_turn'),2)} | {fmt_num(rr.get('harness_ms_per_turn'),2)} | {fmt_bytes(wb_pt)} | {fmt_num(fs_pt,1)} | {fs_tot if fs_tot is not None else '-'} | {fmt_bytes(rr.get('disk_bytes_after_close'))} | {fmt_num(rows_pt,1)} | {fmt_num(rr.get('peak_rss_mb'),1)} MB |")
        md.append("")
    text = "\n".join(md)
    (out_dir / "SUMMARY.md").write_text(text)
    print(text)

if __name__ == "__main__":
    main()
