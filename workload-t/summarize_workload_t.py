#!/usr/bin/env python3
"""Summarize Workload T results.jsonl into SUMMARY.md and validate single-host consistency."""
import json, sys
from pathlib import Path

def load_rows(path):
    rows = []
    for line in Path(path).read_text().splitlines():
        line = line.strip()
        if not line:
            continue
        rows.append(json.loads(line))
    return rows

def fmt_bytes(b):
    if b is None:
        return "-"
    if b >= 1024**3:
        return f"{b/1024**3:.2f} GB"
    if b >= 1024**2:
        return f"{b/1024**2:.2f} MB"
    if b >= 1024:
        return f"{b/1024:.1f} KB"
    return f"{int(b)} B"

def device_bytes(r):
    '''Device-level bytes written during a run, matching scoreboard.py device_bytes().

    Returns (bytes_or_none, suffix) where suffix marks pre-#139 Postgres rows that
    recorded WAL page writes (wal_written) without post-run CHECKPOINT relation_write_bytes.
    '''
    if r.get("device_write_bytes") is not None:
        return r["device_write_bytes"], ""
    if r.get("wal_written") is not None:
        rel = r.get("relation_write_bytes")
        return r["wal_written"] + (rel or 0), ("" if rel is not None else " ʷ")
    if r.get("block_write_bytes") is not None:
        return r["block_write_bytes"], ""
    if "postgres" in str(r.get("backend", "")):
        return None, ""
    return r.get("write_bytes"), ""

def main():
    if len(sys.argv) < 2:
        print("usage: summarize_workload_t.py <results.jsonl>", file=sys.stderr)
        sys.exit(1)
    path = Path(sys.argv[1])
    rows = load_rows(path)
    out_dir = path.parent

    # Host-consistency check against host.json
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

    idx = {}
    for r in rows:
        idx[(r.get("arm"), r.get("mode"), r.get("turns"))] = r
    arms = sorted({r.get("arm") for r in rows if r.get("arm")})
    ns = sorted({r.get("turns") for r in rows if r.get("mode") == "run" and r.get("turns") is not None})
    md = ["# Workload T (Heavy Parallel Tool-Calling Durability) Summary", ""]
    if hosts:
        md.append("Host: " + chr(96) + hosts[0] + chr(96) + f" (all {len(rows)} rows verified on single host)")
        md.append("")
    md.append("Written / turn reports device-level bytes across every backend (device_write_bytes for Postgres WAL + flushed relation pages; block_write_bytes for DO/Worker; /proc block write_bytes for native stores). ʷ marks pre-#139 Postgres runs with WAL page writes only (without flushed relation pages).")
    md.append("")
    for n in ns:
        md.append(f"## N = {n} turns ({n * 24:,} tool calls)")
        md.append("")
        md.append("| Arm | Guarantee | Exec mode | Turn ms | Tool ms | Harness ms | Cold resume ms | Peak mem | Written / turn | Disk | Rows / turn | Max DO val | Retention | Status |")
        md.append("|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|")
        for arm in arms:
            r = idx.get((arm, "run", n))
            if not r:
                continue
            res = idx.get((arm, "resume", n), {})
            g = r.get("guarantee", "-")
            em = r.get("tool_exec_mode", "in_process")
            a = chr(96) + arm + chr(96)
            if r.get("dnf"):
                md.append(f"| {a} | {g} | {em} | DNF | - | - | - | - | - | - | - | {fmt_bytes(r.get('max_single_value_bytes'))} | - | DNF: {r.get('dnf_reason') or r.get('reason') or '?'} |")
                continue
            tms = f"{r.get('turn_ms_mean', 0):.2f}" if r.get("turn_ms_mean") is not None else "-"
            tool_ms = f"{r['tool_exec_ms_per_turn']:.2f}" if r.get("tool_exec_ms_per_turn") is not None else "-"
            h_ms = f"{r['harness_ms_per_turn']:.2f}" if r.get("harness_ms_per_turn") is not None else "-"
            rms = f"{res.get('resume_ms', 0):.1f}" if res.get("resume_ms") is not None else "-"
            mem = f"{r['isolate_peak_mib']:.1f} MiB (iso)" if r.get("isolate_peak_mib") is not None else (f"{r['peak_rss_mb']:.1f} MB" if r.get("peak_rss_mb") is not None else "-")
            dev_b, wb_suffix = device_bytes(r)
            if dev_b is not None and n > 0:
                wb = dev_b / n
            elif "postgres" not in str(r.get("backend", "")):
                wb = r.get("write_bytes_per_turn")
            else:
                wb = None
            wb_str = f"{fmt_bytes(wb)}{wb_suffix}" if wb is not None else "-"
            disk = fmt_bytes(r.get("disk_bytes_after_close"))
            rwt = f"{r['rows_written_per_turn']:.1f}" if r.get("rows_written_per_turn") is not None else (f"{r['rows_written']/n:.1f}" if r.get("rows_written") is not None else "-")
            mv = fmt_bytes(r.get("max_single_value_bytes"))
            ret = f"{res['output_retention_ratio']*100:.1f}%" if res.get("output_retention_ratio") is not None else "-"
            st = "OK" if r.get("do_2mib_compliant", True) else "OVER 2 MiB"
            md.append(f"| {a} | {g} | {em} | {tms} | {tool_ms} | {h_ms} | {rms} | {mem} | {wb_str} | {disk} | {rwt} | {mv} | {ret} | {st} |")
        md.append("")

    matched_rows = [r for r in rows if r.get("mode") == "run_matched_spawn"]
    if matched_rows:
        md.append("## Matched Tool-Exec Control (24x bash -c wt_emit / turn)")
        md.append("")
        md.append("| Arm | N | Exec mode | Turn ms | Tool ms (WT_TIMING_LOG) | Spawn wall ms | Harness ms | Max par | Peak mem |")
        md.append("|---|---:|---|---:|---:|---:|---:|---:|---:|")
        for r in matched_rows:
            tms = f"{r.get('turn_ms_mean', 0):.2f}" if r.get("turn_ms_mean") is not None else "-"
            tool_ms = f"{r['tool_exec_ms_per_turn']:.2f}" if r.get("tool_exec_ms_per_turn") is not None else "-"
            sw_ms = f"{r['tool_spawn_wall_ms_per_turn']:.2f}" if r.get("tool_spawn_wall_ms_per_turn") is not None else "-"
            h_ms = f"{r['harness_ms_per_turn']:.2f}" if r.get("harness_ms_per_turn") is not None else "-"
            par = str(r["tool_parallelism_max"]) if r.get("tool_parallelism_max") is not None else "-"
            mem = f"{r['peak_rss_mb']:.1f} MB" if r.get("peak_rss_mb") is not None else "-"
            a = chr(96) + str(r.get("arm")) + chr(96)
            md.append(f"| {a} | {r.get('turns')} | {r.get('tool_exec_mode', 'wt_emit')} | {tms} | {tool_ms} | {sw_ms} | {h_ms} | {par} | {mem} |")
        md.append("")

    crash_rows = [r for r in rows if r.get("mode") == "crash"]
    if crash_rows:
        md.append("## Mid-Turn Crash Recovery (kill/evict after Round 1 of 3, post-edit)")
        md.append("")
        md.append("| Arm | Pending on reopen | Dup tools | Dup external | State parity | Retention | Behavior |")
        md.append("|---|---:|---:|---:|---|---:|---|")
        for r in crash_rows:
            ret = f"{r['output_retention_ratio']*100:.1f}%" if r.get("output_retention_ratio") is not None else "-"
            a = chr(96) + str(r.get("arm")) + chr(96)
            md.append(f"| {a} | {r.get('pending_turns_on_reopen', '-')} | {r.get('duplicate_tool_executions','-')} | {r.get('duplicate_external_executions','-')} | {r.get('state_parity','-')} | {ret} | {r.get('crash_recovery_behavior', r.get('dnf_reason', 'ok'))} |")
        md.append("")

    (out_dir / "SUMMARY.md").write_text("\n".join(md))
    print("\n".join(md))

if __name__ == "__main__":
    main()
