#!/usr/bin/env python3
"""summarize.py FILE: medians of 3 [min-max] per arm x N from a ts.jsonl (counts from repeat 1), as a Markdown table."""
import json, statistics as st, sys
rows = [json.loads(l) for l in open(sys.argv[1]) if l.strip()]
ok = [r for r in rows if not r.get("error")]
def pick(arm, mode, n=None):
    return [r for r in ok if r["arm"] == arm and r["mode"] == mode and (n is None or r["turns"] == n)]
def med(rs, k, fmt="%.2f"):
    v = [r[k] for r in rs if r.get(k) is not None]
    if not v: return "-"
    return (fmt % st.median(v)) + (" [" + fmt % min(v) + "-" + fmt % max(v) + "]" if len(v) > 1 else "")
def one(rs, k, fmt="%.0f"):
    r1 = [r for r in rs if r.get("repeat") == 1 and r.get(k) is not None] or [r for r in rs if r.get(k) is not None]
    return fmt % r1[0][k] if r1 else "-"
arms = []
for r in ok:
    if r["arm"] not in arms: arms.append(r["arm"])
print("| arm | N | turn ms mean | overhead ms/turn | written/turn | rows w/turn | fsyncs | disk after close | peak RSS MB | isolate MiB | resume cold ms | resume warm ms | read on resume |")
print("|---|---|---|---|---|---|---|---|---|---|---|---|---|")
for arm in arms:
    mem = arm.rsplit("-", 1)[0] + "-mem"
    for n in (1, 100, 1000, 6400):
        run = pick(arm, "run", n)
        if not run: continue
        memrun = pick(mem, "run", n)
        ov = "-"
        if memrun and arm != mem:
            ov = "%.2f" % (st.median([r["turn_ms_mean"] for r in run]) - st.median([r["turn_ms_mean"] for r in memrun]))
        rs, fs = pick(arm, "resume", n), pick(arm, "fsync", n)
        wpt = one(run, "write_bytes_per_turn")
        print("| %s | %d | %s | %s | %s B | %s | %s | %s | %s | %s | %s | %s | %s |" % (arm, n, med(run, "turn_ms_mean"), ov, wpt, one(run, "rows_written_per_turn", "%.3f"),
            one(fs, "fsyncs"), one(run, "disk_bytes_after_close"), med(run, "peak_rss_mb", "%.0f"), med(run, "isolate_peak_mib", "%.1f"),
            med(rs, "resume_ms", "%.1f"), med(rs, "resume_warm_ms", "%.1f"), one(rs, "resume_read_bytes")))
print()
print("| arm | idle KiB/session (K=1000) | start main_to_ready ms | exec_to_ready ms |")
print("|---|---|---|---|")
for arm in arms:
    print("| %s | %s | %s | %s |" % (arm, med(pick(arm, "idle"), "idle_kib_per_session", "%.0f"), med(pick(arm, "start"), "main_to_ready_ms", "%.1f"), med(pick(arm, "start"), "exec_to_ready_ms", "%.1f")))
