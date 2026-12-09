#!/usr/bin/env python3
"""summarize.py results/lanes/nc.jsonl: Markdown tables (medians of repeats, [min-max]) for the README.
overhead = arm turn_ms_mean - the same N's nc-mem median."""
import json, statistics, sys
from collections import defaultdict

rows = [json.loads(l) for l in open(sys.argv[1]) if l.strip()]
errors = [r for r in rows if r.get("error")]
rows = [r for r in rows if not r.get("error")]
by = defaultdict(list)
for r in rows:
    by[(r["arm"], r["mode"], r.get("turns"))].append(r)
for key, cell_rows in by.items():
    measured = [r for r in cell_rows if not r.get("dnf")]
    if not measured:
        continue
    newest = measured[-1].get("allocator", "system")
    kept = [r for r in cell_rows if r.get("dnf") or r.get("allocator", "system") == newest]
    if len(kept) < len(cell_rows):
        print(f"summarize: {key}: dropped {len(cell_rows) - len(kept)} rows measured under another allocator than {newest}",
              file=sys.stderr)
    by[key] = kept
arms = []
for r in rows:
    if r["arm"] not in arms:
        arms.append(r["arm"])
points = sorted({r["turns"] for r in rows if r["mode"] == "run"})


def med(xs):
    xs = [x for x in xs if x is not None]
    return statistics.median(xs) if xs else None


def cell(xs, fmt="{:.2f}"):
    xs = [x for x in xs if x is not None]
    if not xs:
        return "-"
    m = statistics.median(xs)
    return fmt.format(m) + (f" [{fmt.format(min(xs))}-{fmt.format(max(xs))}]" if len(xs) > 1 else "")


def rep1(arm, mode, n):
    r = [x for x in by[(arm, mode, n)] if x.get("repeat") == 1]
    return r[0] if r else None


g = {r["arm"]: r.get("guarantee") for r in rows}
for n in points:
    mem = med([r["turn_ms_mean"] for r in by[("nc-mem", "run", n)]])
    print(f"\n### N = {n:,} turns\n")
    print("| arm | guarantee | ms/turn | overhead ms/turn | written B/turn | rows/turn | fsyncs/turn | disk after close | peak RSS MB | server peak MB | resume cold ms | resume warm ms | read on resume |")
    print("|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for arm in arms:
        run = by[(arm, "run", n)]
        if not run:
            continue
        r1 = rep1(arm, "run", n) or run[0]
        f1 = rep1(arm, "fsync", n)
        res = by[(arm, "resume", n)]
        over = [r["turn_ms_mean"] - mem for r in run] if mem is not None and arm != "nc-mem" else []
        wb = r1.get("write_bytes")
        rw = r1.get("rows_written")
        fs = f1.get("fsyncs") if f1 else None
        rr = res[0].get("resume_read_bytes") if res else None
        print(f"| {arm} | {g[arm]} | {cell([r['turn_ms_mean'] for r in run])} | {cell(over) if over else '-'} | "
              f"{wb / n:,.0f} | {(f'{rw / n:.2f}' if rw is not None else '-')} | {(f'{fs / n:.2f}' if fs is not None else '-')} | "
              f"{(f'{r1.get(chr(100)+chr(105)+chr(115)+chr(107)+chr(95)+chr(98)+chr(121)+chr(116)+chr(101)+chr(115)+chr(95)+chr(97)+chr(102)+chr(116)+chr(101)+chr(114)+chr(95)+chr(99)+chr(108)+chr(111)+chr(115)+chr(101)) / 1e6:.2f} MB' if r1.get('disk_bytes_after_close') is not None else '-')} | "
              f"{cell([r.get('peak_rss_mb') for r in run], '{:.1f}')} | {cell([r.get('server_peak_mb') for r in run], '{:.1f}')} | "
              f"{cell([r.get('resume_ms') for r in res], '{:.1f}')} | {cell([r.get('resume_warm_ms') for r in res], '{:.1f}')} | "
              f"{(f'{rr / 1e3:,.0f} KB (rchar {res[0].get(chr(114)+chr(101)+chr(115)+chr(117)+chr(109)+chr(101)+chr(95)+chr(114)+chr(99)+chr(104)+chr(97)+chr(114)) / 1e3:,.0f} KB)' if rr is not None else '-')} |")
print("\n### Idle and start (N-independent)\n")
print("| arm | idle KiB/session (K=1000) | main_to_ready ms | exec_to_ready ms |")
print("|---|---|---|---|")
for arm in arms:
    idle = [r for (a, m, _), rs in by.items() if a == arm and m == "idle" for r in rs]
    start = [r for (a, m, _), rs in by.items() if a == arm and m == "start" for r in rs]
    print(f"| {arm} | {cell([r.get('idle_kib_per_session') for r in idle], '{:.1f}')} | {cell([r.get('main_to_ready_ms') for r in start])} | {cell([r.get('exec_to_ready_ms') for r in start])} |")
if errors:
    print("\nErrors:")
    for r in errors:
        print(f"- {r['arm']} {r['mode']} {r.get('turns')}: {r['error'][-300:]}")
