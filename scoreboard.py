#!/usr/bin/env python3
"""scoreboard.py: SCOREBOARD.md from one or more results.jsonl (SPEC.md fields).

    python3 scoreboard.py [--out SCOREBOARD.md] [--note TEXT] results/<run>/results.jsonl [more.jsonl#allen ...]

A file may end in #h1,h2 to keep only those harnesses' lines (pins too). Later files override earlier ones per
(workload, arm, mode, turns). Every kept line must come from one box (host.box): a scoreboard never mixes machines. Timings are medians over repeats (min-max shown when they spread over 10%); counts come
from the lowest repeat. Overhead = an arm's median turn_ms_mean minus that of its in-memory baseline: the line's
overhead_baseline, else the memory arm of the same driver and harness sharing the longest name prefix. Overhead is left
unmeasured unless the baseline's slowest repeat is faster than the arm's fastest, so it never goes negative.

nanocode's candidates in every comparison are its gatelog arms (layout starting with gatelog, any backend). Its other
durable arms (JSONL journal, legacy RowStore, Vercel journal) stay in the tables marked legacy and never count as its
best. In-memory arms (guarantee none) never win. Comparisons are per guarantee class: best nanocode strict vs best
competitor strict, best nanocode process vs best competitor process.

Bench v2 additions (SPEC.md):
- write_amp: durable log bytes / raw_payload_bytes (canonical net gate-fact payload bytes 4,750 + 480*N + 350*compactions).
- $/1M turns: transparent cloud billing model with 10s model I/O wait per turn + cold resume every turn.
- 128 MB Cloudflare DO isolate limit check: annotates DO arms exceeding 128 MiB with ⚠ >128M (or OOM >128M on DNF).
- Compacting workload W-compact (--workload compact): rendered cleanly per workload when present.
"""
import argparse, json, os, statistics, sys
from collections import defaultdict

NS = [1, 10, 100, 1000, 5000, 6400, 10000]
NC = ("nanocode", "nanocode-ts")
# Arms the drivers no longer run: their rows in older result files are left out.
RETIRED_ARMS = {
    "nc-gatelog-sqlite-strict-v6w", "ts-do-gatelog-v6w", "nc-gatelog-sqlite-strict-nosnap", "nc-gatelog-pg-strict-nosnap",
    "nc-gatelog-pg-strict-nodict", "nc-gatelog-pg-strict-plain", "nc-rowstore-legacy", "ts-do-gatelog-nosnap",
    "ts-do-gatelog-snap", "vercel-nc-gatelog-nolive", "ts-cf-worker-warm", "ts-cf-worker-cold", "ts-cf-worker-shards",
    "ts-do-worker-gatelog", "ts-do-mem-ncsha", "ts-do-gatelog-ncsha",
}
GATELOG = ("gatelog", "gatelog_log", "gatelog_file")
CLASSES = ("strict", "process")
# Kept out of the head-to-head won/lost tally (still shown in the table): written÷raw and written÷facts are bytes_turn
# times one constant per N (they would count each bytes win again), and CPU ms/turn leaves out Postgres server work, so it is not comparable across backends.
H2H_SKIP = {"do_rows_w_turn", "do_rows_r_turn", "obj_req_turn", "do_rows_w_close", "do_rows_r_close", "obj_req_close", "sess_cost_1m", "sess_full_1m", "written_raw", "write_amp", "cpu_turn", "rss_over_ready", "tmp_turn"}
STORE_SIDE = ("bytes_turn", "tmp_turn", "written_raw", "write_amp", "rows_turn", "fsyncs_turn", "disk", "resume_read", "server_peak")
LANE_OF_BACKEND = {
    "postgres": "Postgres lane",
    "do": "Durable Objects lane",
    "vercel": "Vercel lane",
}
# Keyed on layout, not backend: the deleted local gate-file arm (nc-gatelog-file-strict, layout gatelog_file) also
# reports backend "file", and its old rows should not be credited to the store-block lane.
LANE_OF_LAYOUT = {
    "gatelog_block": "Block store lane (store-block)",
}
CORE_OWNER = "gatelog core (writer / facts-only session)"
N_FREE = ("idle", "start")

# Canonical Workload W net gate-fact payload bytes (SPEC.md):
# 4,750 B session header/template + 480 B net per-turn zstd gate facts + 350 B per compaction boundary.
RAW_HEADER_BYTES = 4750
RAW_TURN_BYTES = 480
RAW_COMPACT_BYTES = 350
# Raw content per turn (SPEC.md Workload W: 200 B prompt + 1,200 B tool output + 300 B answer) and per compaction
# (600 B summary): the denominator of written÷raw, the cost lane's write-amplification target (~1x).
RAW_CONTENT_TURN_BYTES = 1700
RAW_CONTENT_COMPACT_BYTES = 600

# Bars (cap AND flatness). k = ln(v(hi) / v(lo)) / ln(hi / lo); flat = k <= FLAT_K.
FLAT_K = 0.1
RAW_CAPTION = ("written÷raw: raw = uncompressed turn content, 1,700 B/turn + 600 B/compaction, the same for every arm; "
               "written = durable log bytes (SQLite, DO, JSONL, gate file, Vercel: bytes the run's processes wrote to files "
               "under the arm's work directory, i.e. WAL frames plus checkpoint pages; Postgres: those plus the WAL the run generated), "
               "so the 1.2x bar compares log bytes with content bytes on every backend.")
SQL_BACKENDS = frozenset({"sqlite", "postgres", "vercel-postgres", "do"})
BAR_WRITTEN_RAW = 1.2         # written÷raw at the largest N
BAR_RESUME_COLD_MS = 10.0     # cold resume at the largest N
BAR_MEM_OVER_BASELINE_MB = 20.0  # peak client RSS minus the driver's in-memory arm (native / Postgres / Vercel)
BAR_OVERHEAD_MS = 1.0         # durable turn ms minus in-memory turn ms

# Cloudflare Workers / Durable Objects real isolate memory limit (SPEC.md)
DO_ISOLATE_LIMIT_MIB = 128.0

# Physical-floor reference targets (SPEC.md Workload W: 1,700 B/turn raw, 480 B/turn zstd gate facts)
FLOOR_STORAGE_BYTES_TURN = 480.0      # net zstd gate-fact storage per turn
FLOOR_ROWS_TURN = 1.0                 # 1 row per turn
FLOOR_WRITE_STREAM = 580.0            # ~500-650 B/turn (480 B zstd facts + ~100 B WAL/record framing)
FLOOR_MEM_BASE_MB = 8.0               # native nominal base RSS target
FLOOR_MEM_PER_TURN_MB = 0.0017        # 1.7 KB/turn uncompacted raw content
FLOOR_MEM_COMPACT_CAP_MB = 12.0       # compacted native steady-state target at high N
FLOOR_DO_REOPEN_MIB = 8.0             # DO isolate reopen / first-turn base target (hard cap 128 MiB)
FLOOR_DO_PER_TURN_MIB = 1700.0 / (1024.0 * 1024.0)  # 1,700 B/turn uncompacted raw content in MiB
FLOOR_DO_COMPACT_CAP_MIB = 12.0       # compacted DO steady-state target at high N
FLOOR_DO_COST_1M = 1.55               # ~$1.46-$1.65 / 1M turns (DO asleep during 10s model wait)

# Transparent Cloud Billing Model rates (SPEC.md: 1M turns, 10s model I/O wait/turn, cold resume every turn)
MODEL_WAIT_S = 10.0
TURNS_1M = 1_000_000.0
CF_DO_GB_S_PER_1M = 12.50       # $12.50 / 1M GB-s wall-clock (128 MB minimum)
CF_DO_MIN_GB = 0.128            # 128 MB minimum billing per DO
CF_DO_REQ_PER_1M = 0.15         # $0.15 / 1M DO requests
CF_DO_ROW_W_PER_1M = 1.00       # $1.00 / 1M SQLite rows written
CF_DO_ROW_R_PER_1M = 0.001      # $0.001 / 1M SQLite rows read
CF_DO_STOR_GB_MO = 0.20         # $0.20 / GB-mo SQLite storage
NATIVE_VCPU_S_PER_1M = 11.20    # ~$40/vCPU-mo active CPU
NATIVE_RAM_GB_S_PER_1M = 1.25   # ~$4/GB-mo container RAM (Fargate/cloud rate)
NATIVE_STOR_GB_MO = 0.10        # $0.10 / GB-mo NVMe/EBS storage
NATIVE_WRITE_GB = 0.02          # $0.02 / GB block write I/O
PG_STOR_GB_MO = 0.15            # $0.15 / GB-mo managed Postgres storage
PG_WAL_GB = 0.05                # $0.05 / GB Postgres WAL write I/O
PG_ROW_W_PER_1M = 0.05          # $0.05 / 1M Postgres row writes (IOPS)
VERCEL_INV_PER_1M = 0.60        # $0.60 / 1M invocations
VERCEL_CPU_S_PER_1M = 35.56     # $0.128 / vCPU-hr Fluid active CPU
VERCEL_MEM_GB_S_PER_1M = 2.944  # $0.0106 / GB-hr Fluid provisioned memory
VERCEL_MIN_GB = 0.128           # 128 MB minimum
VERCEL_STOR_GB_MO = 0.15        # $0.15 / GB-mo storage
VERCEL_WRITE_GB = 0.05          # $0.05 / GB event log write I/O


def norm_workload(w):
    if not w or str(w).lower() in ("w", "default", "uncompacted"):
        return "W"
    if str(w).lower() in ("h", "hetero", "heterogeneous"):
        return "H"
    if str(w).lower() in ("compact", "w-compact"):
        return "compact"
    if str(w).lower() in ("t", "workload-t", "heavy"):
        return "T"
    return str(w)


def canonical_raw_payload_bytes(n, compactions=0):
    return RAW_HEADER_BYTES + RAW_TURN_BYTES * n + RAW_COMPACT_BYTES * compactions


def load(paths, keep_turns=None):
    by_wl = defaultdict(dict)
    boxes = defaultdict(set)
    for p in paths:
        p, _, keep = p.partition("#")
        keep = set(keep.split(",")) if keep else None
        by_key = defaultdict(list)
        with open(p) as fh:
            for lineno, raw_line in enumerate(fh, 1):
                line = raw_line.strip()
                if not line:
                    continue
                try:
                    o = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise SystemExit(f"scoreboard: {p}:{lineno}: corrupt JSON line: {exc}") from None
                if not isinstance(o, dict):
                    raise SystemExit(f"scoreboard: {p}:{lineno}: corrupt JSON line: expected object, got {type(o).__name__}")
                if o.get("arm") in RETIRED_ARMS:
                    continue
                if keep and o.get("harness") not in keep:
                    continue
                if keep_turns is not None and o.get("mode") not in N_FREE and int(o.get("turns", 0)) not in keep_turns:
                    continue
                boxes[(o.get("host") or {}).get("box")].add(p)
                o["_src"] = p
                wl = norm_workload(o.get("workload"))
                # Idle and cold start don't depend on N (bench.sh records them at min(turns)): key them by (arm, mode) so a
                # later file's rerun replaces the base's even when it ran with other --turns.
                n = 0 if o.get("mode") in N_FREE else int(o.get("turns", 0))
                by_key[(wl, o.get("arm"), o.get("mode"), n)].append(o)
        for (wl, arm, mode, n), rows in by_key.items():
            by_wl[wl][(arm, mode, n)] = one_allocator(rows, (wl, arm, mode, n))
    if len(boxes) > 1:
        raise SystemExit("scoreboard: rows from more than one box; every arm of a scoreboard is measured on one box: "
                         + "; ".join(f"{b}: {', '.join(sorted(ps))}" for b, ps in sorted(boxes.items(), key=lambda kv: str(kv[0]))))
    return dict(by_wl)


def one_allocator(rows, cell):
    """Rows of one cell measured under different allocators (a measured row without the key is glibc's "system") are not
    one median: keep the newest measured allocator's rows and every DNF row (bench.sh writes those without the key),
    and say which were dropped."""
    measured = [o for o in rows if not o.get("dnf")]
    if not measured:
        return rows
    newest = measured[-1].get("allocator", "system")
    kept = [o for o in rows if o.get("dnf") or o.get("allocator", "system") == newest]
    if len(kept) < len(rows):
        print(f"scoreboard: {cell}: dropped {len(rows) - len(kept)} rows measured under another allocator than {newest}",
              file=sys.stderr)
    return kept


def med(xs):
    xs = [x for x in xs if isinstance(x, (int, float)) and not isinstance(x, bool)]
    return (statistics.median(xs), min(xs), max(xs)) if xs else None


def first(rows, k):
    for o in sorted(rows, key=lambda o: o.get("repeat", 1)):
        if isinstance(o.get(k), (int, float)) and not isinstance(o.get(k), bool):
            return o[k]
    return None


def human_bytes(b):
    if b is None:
        return None
    for unit, div in (("GB", 1e9), ("MB", 1e6), ("KB", 1e3)):
        if abs(b) >= div:
            return "%.3g %s" % (b / div, unit)
    return "%.3g B" % b


def fmt_ms(v):
    return None if v is None else ("%.3g" % v if abs(v) < 1000 else "%d" % round(v))


def fmt_amp(v):
    if v is None:
        return None
    if v < 10:
        return "%.2fx" % v
    if v < 100:
        return "%.1fx" % v
    return "%.0fx" % v


def fmt_usd(v):
    if v is None:
        return None
    if v < 10:
        return "$%.2f" % v
    if v < 100:
        return "$%.1f" % v
    return "$%.0f" % v


num = lambda v: None if v is None else "%.3g" % v
COLS = [
    ("overhead", "overhead ms/turn", fmt_ms),
    ("turn_mean", "turn ms (mean)", fmt_ms),
    ("bytes_turn", "durable log/turn", human_bytes),
    ("tmp_turn", "client temp/turn", human_bytes),
    ("written_raw", "written÷raw", fmt_amp),
    ("write_amp", "written÷facts", fmt_amp),
    ("cpu_turn", "CPU ms/turn", fmt_ms),
    ("rows_turn", "rows/turn", num),
    ("do_rows_w_turn", "DO rows written/turn", num),
    ("do_rows_r_turn", "DO rows read/turn", num),
    ("obj_req_turn", "object requests/turn", num),
    ("do_rows_w_close", "DO rows written/close", num),
    ("do_rows_r_close", "DO rows read/close", num),
    ("obj_req_close", "object requests/close", num),
    ("fsyncs_turn", "fsyncs/turn", num),
    ("disk", "storage/session (after close)", human_bytes),
    ("resume_cold", "resume cold ms", fmt_ms),
    ("resume_warm", "resume warm ms", fmt_ms),
    ("resume_read", "read on resume", human_bytes),
    ("peak_rss", "peak RSS MB (client)", num),
    ("rss_over_ready", "RSS over ready MB", num),
    ("server_peak", "peak MB (server/isolate)", num),
    ("idle", "idle KiB/session", num),
    ("start", "cold start ms", fmt_ms),
    ("cost_1m", "$/1M turns", fmt_usd),
    ("sess_cost_1m", "$/1M sessions/mo (storage)", fmt_usd),
    ("sess_full_1m", "$/1M sessions/mo (storage + rows)", fmt_usd),
]
TITLE = {k: t for k, t, _ in COLS}
FMT = {k: f for k, _, f in COLS}


def baseline(arm, info, arms):
    if info.get("overhead_baseline") in arms:
        return info["overhead_baseline"]
    mems = [a for a, i in arms.items() if i["backend"] == "memory" and i["driver"] == info["driver"] and i["harness"] == info["harness"]]
    if not mems:
        return None
    return max(mems, key=lambda m: (len(os.path.commonprefix([m, arm])), -len(m)))


def floor_candidates(arm, info, arms):
    if info.get("overhead_baseline") in arms:
        return [info["overhead_baseline"]]
    return [a for a, i in arms.items() if i["backend"] == "memory" and i["driver"] == info["driver"] and i["harness"] == info["harness"]
            and is_do_arm(a, i) == is_do_arm(arm, info)]


def paired_overhead(arm_reps, base_reps):
    """Overhead over one in-memory arm, paired by (results file, repeat): repeat r of both arms ran in the same round of one matrix.
    A floor only if the baseline is faster than the arm in every shared repeat: (median, min, max) of the paired
    differences, else None."""
    d = [arm_reps[r] - base_reps[r] for r in sorted(set(arm_reps) & set(base_reps))]
    return (statistics.median(d), min(d), max(d)) if d and min(d) > 0 else None


def log_bytes(o):
    """Durable log bytes of a run (SPEC.md), one quantity on every backend: bytes the run's processes wrote to regular
    files under its work directory (bench.sh's write tracer: SQLite WAL frames plus checkpoint pages, JSONL appends,
    gate file and DO storage writes), plus on Postgres the WAL the run generated (LSN delta)."""
    t = o.get("log_write_bytes")
    if "postgres" not in str(o.get("backend", "")):
        return t
    w = o.get("wal_bytes", o.get("write_bytes"))
    return None if w is None or t is None else w + t


def is_do_arm(arm, info):
    return info["backend"] == "do" or (info["backend"] == "memory" and "-do-" in arm)


def storage_gb_mo(info):
    """$/GB-month of the store an arm keeps its sessions in (the rates cost_per_1m_turns charges for storage)."""
    b = info["backend"]
    if b == "memory" or info["guarantee"] == "none":
        return None
    if b == "do":
        return CF_DO_STOR_GB_MO
    if b in ("postgres", "vercel-postgres"):
        return PG_STOR_GB_MO
    if b == "vercel":
        return VERCEL_STOR_GB_MO
    return NATIVE_STOR_GB_MO


def cost_per_1m_sessions_month(info, v):
    """Storage alone: 1M sessions of N turns kept for a month, each at its size after close (v["disk"])."""
    rate = storage_gb_mo(info)
    if rate is None or v.get("disk") is None:
        return None
    return v["disk"] * 1e6 / 1e9 * rate


def cost_per_1m_sessions_month_full(info, v, n, rs_rows):
    """1M sessions of N turns written once, closed, resumed cold once and kept for a month: storage (as
    cost_per_1m_sessions_month) plus the store's per-row charges over the session. DO/Worker arms: every SQLite row the
    turn loop and the close wrote at $1.00/1M and read (turn loop, close, one cold resume) at $0.001/1M. Postgres arms:
    row writes at $0.05/1M. Local SQLite and the Vercel log bill no rows, so they equal the storage column."""
    base = cost_per_1m_sessions_month(info, v)
    if base is None:
        return None
    b = info["backend"]
    if b == "do":
        wt, rt = v.get("do_rows_w_turn"), v.get("do_rows_r_turn")
        if wt is None:
            return None
        sc = lambda x: scalar(x) if x is not None else 0.0
        rows_w = scalar(wt) * n + sc(v.get("do_rows_w_close"))
        rows_r = sc(rt) * n + sc(v.get("do_rows_r_close")) + (first(rs_rows, "resume_rows_read") or 0.0)
        return base + rows_w * CF_DO_ROW_W_PER_1M + rows_r * CF_DO_ROW_R_PER_1M
    if b in ("postgres", "vercel-postgres"):
        if v.get("rows_turn") is None:
            return None
        return base + scalar(v["rows_turn"]) * n * PG_ROW_W_PER_1M
    return base


def cost_per_1m_turns(info, v, n, run_rows, rs_rows, dnf=None):
    if info["backend"] == "memory" or info["guarantee"] == "none" or v.get("turn_mean") is None:
        return None
    if dnf and "resume_cold" in dnf:
        return None
    turn_ms = scalar(v["turn_mean"])
    turn_s = turn_ms / 1000.0
    resume_ms = scalar(v["resume_cold"]) if v.get("resume_cold") is not None else 0.0
    resume_s = resume_ms / 1000.0
    disk_gb_1m = ((v["disk"] / n) * TURNS_1M / 1e9) if v.get("disk") is not None and n > 0 else 0.0
    write_gb_1m = (v["bytes_turn"] * TURNS_1M / 1e9) if v.get("bytes_turn") is not None else 0.0
    rows_w_turn = v["rows_turn"] if v.get("rows_turn") is not None else 0.0
    rows_r_turn = first(rs_rows, "resume_rows_read") or 0.0
    b = info["backend"]

    if b == "do":
        # DO hibernates during the LLM wait (consistent with FLOOR_DO_COST_1M above):
        # bill active wall-clock duration only for turn execution + cold resume.
        mem_mb = scalar(v["server_peak"]) if v.get("server_peak") is not None else 128.0
        mem_gb = max(CF_DO_MIN_GB, mem_mb / 1024.0)
        wall_s = turn_s + resume_s
        return (
            mem_gb * wall_s * CF_DO_GB_S_PER_1M
            + CF_DO_REQ_PER_1M
            + rows_w_turn * CF_DO_ROW_W_PER_1M
            + rows_r_turn * CF_DO_ROW_R_PER_1M
            + disk_gb_1m * CF_DO_STOR_GB_MO
        )

    if b in ("postgres", "vercel-postgres"):
        # Never bill an unmeasured or rejected-zero Postgres server RSS as 0 MB for drivers
        # that sample server_peak_mb ("postgres"). "vercel-postgres" (vercel-omp-pg) does not
        # sample server_peak_mb, so keep its client-RAM-based cost rather than dropping it.
        if b == "postgres" and v.get("server_peak") is None:
            return None
        client_mb = scalar(v["peak_rss"]) if v.get("peak_rss") is not None else 16.0
        srv_mb = scalar(v["server_peak"]) if v.get("server_peak") is not None else 0.0
        ram_gb = (client_mb + srv_mb) / 1024.0
        return (
            (turn_s + resume_s) * NATIVE_VCPU_S_PER_1M
            + ram_gb * (MODEL_WAIT_S + turn_s + resume_s) * NATIVE_RAM_GB_S_PER_1M
            + disk_gb_1m * PG_STOR_GB_MO
            + write_gb_1m * PG_WAL_GB
            + rows_w_turn * PG_ROW_W_PER_1M
        )

    if b == "vercel":
        client_mb = scalar(v["peak_rss"]) if v.get("peak_rss") is not None else 128.0
        ram_gb = max(VERCEL_MIN_GB, client_mb / 1024.0)
        return (
            VERCEL_INV_PER_1M
            + (turn_s + resume_s) * VERCEL_CPU_S_PER_1M
            + ram_gb * (MODEL_WAIT_S + turn_s + resume_s) * VERCEL_MEM_GB_S_PER_1M
            + disk_gb_1m * VERCEL_STOR_GB_MO
            + write_gb_1m * VERCEL_WRITE_GB
        )

    # Native (sqlite, file, jsonl, files)
    client_mb = scalar(v["peak_rss"]) if v.get("peak_rss") is not None else 16.0
    ram_gb = client_mb / 1024.0
    return (
        (turn_s + resume_s) * NATIVE_VCPU_S_PER_1M
        + ram_gb * (MODEL_WAIT_S + turn_s + resume_s) * NATIVE_RAM_GB_S_PER_1M
        + disk_gb_1m * NATIVE_STOR_GB_MO
        + write_gb_1m * NATIVE_WRITE_GB
    )


def build(cells, ns=None, workload="W"):
    arms = {}
    for (arm, mode, n), rows in cells.items():
        o = rows[0]
        a = arms.setdefault(arm, {k: o.get(k) for k in ("arm", "harness", "backend", "layout", "guarantee", "driver", "version", "overhead_baseline")})
        a["version"] = a.get("version") or o.get("version")
    for a in arms.values():
        a["nc"] = a["harness"] in NC
        a["gatelog"] = a["nc"] and str(a["layout"]).startswith("gatelog") and a["guarantee"] != "none"
        a["legacy"] = a["nc"] and not a["gatelog"] and a["guarantee"] != "none"

    def get(arm, mode, n=None):
        if n is None:
            for (a, m, _), rows in sorted(cells.items(), key=lambda kv: kv[0][2]):
                if a == arm and m == mode:
                    return rows
            return []
        return cells.get((arm, mode, n), [])

    ok = lambda rows: [o for o in rows if not o.get("dnf")]
    table = {}
    ns = ns if ns is not None else (sorted({n for (_, m, n) in cells if m in ("run", "resume", "fsync")}) or NS)
    for n in ns:
        for arm in arms:
            info = arms[arm]
            v, dnf, partial_dnf = {}, set(), {}

            def record_partial(mode_name, all_rows, ok_rows):
                if all_rows and 0 < len(ok_rows) < len(all_rows):
                    n_dnf = len(all_rows) - len(ok_rows)
                    reasons = sorted({str(o.get("reason") or o.get("dnf_reason") or "dnf") for o in all_rows if o.get("dnf")})
                    partial_dnf[mode_name] = {"dnf": n_dnf, "total": len(all_rows), "reasons": reasons}
                    print(
                        f"scoreboard: WARNING: ({workload}, {arm}, {mode_name}, N={n}): "
                        f"{n_dnf}/{len(all_rows)} repeats DNF ({', '.join(reasons)})",
                        file=sys.stderr,
                    )

            run_all = get(arm, "run", n)
            oom_128mb = any(o.get("isolate_limit_exceeded") and o.get("dnf") for o in run_all)
            over_128mb = any(o.get("isolate_limit_exceeded") for o in run_all)
            if run_all and not ok(run_all):
                dnf |= {"overhead", "turn_mean", "cpu_turn", "written_raw", "bytes_turn", "tmp_turn", "write_amp", "rows_turn", "disk", "peak_rss", "rss_over_ready", "server_peak", "cost_1m"}
            run = ok(run_all)
            record_partial("run", run_all, run)
            run_sorted = sorted(run, key=lambda o: o.get("repeat", 1))
            v["turn_mean"] = med([o.get("turn_ms_mean") for o in run])
            v["_turn_by_repeat"] = {(o.get("_src"), o.get("repeat", 1)): o["turn_ms_mean"] for o in run if isinstance(o.get("turn_ms_mean"), (int, float))}
            for k, src in (("rows", "rows_written"), ("disk", "disk_bytes_after_close")):
                v[k] = first(run, src)
            v["bytes"] = next((log_bytes(o) for o in run_sorted if log_bytes(o) is not None), None)
            v["tmp"] = first(run, "tmp_write_bytes")
            v["peak_rss"] = med([o.get("peak_rss_mb") for o in run])
            # Peak RSS over the driver's own RSS once the session was open (before the first turn): what the turns,
            # the held history and the store add on top of process boot.
            v["rss_over_ready"] = med([o["peak_rss_mb"] - o["ready_rss_mb"] for o in run
                                       if isinstance(o.get("peak_rss_mb"), (int, float)) and not isinstance(o.get("peak_rss_mb"), bool)
                                       and isinstance(o.get("ready_rss_mb"), (int, float)) and not isinstance(o.get("ready_rss_mb"), bool)])
            # For DO arms, ONLY use isolate_peak_mib (real V8/WASM isolate memory against the 128 MiB limit);
            # never fall back to workerd process RSS (server_peak_mb = VmHWM - idle).
            if is_do_arm(arm, info):
                iso_vals = [o.get("isolate_peak_mib") for o in run if o.get("isolate_peak_mib") is not None]
                v["server_peak"] = med(iso_vals)
                # Retained isolate memory: the JS heap after a full collection plus WASM linear memory. V8 grows its
                # young generation with the run, so the peak rises with N even when nothing is retained.
                v["iso_kept"] = med([o.get("isolate_retained_mib") for o in run if o.get("isolate_retained_mib") is not None])
                if oom_128mb:
                    dnf.add("server_peak")
                    oom_peaks = [o.get("isolate_peak_mib") for o in run_all
                                 if isinstance(o.get("isolate_peak_mib"), (int, float)) and not isinstance(o.get("isolate_peak_mib"), bool)]
                    if oom_peaks:
                        v["_oom_peak_mb"] = max(oom_peaks)
            else:
                sp_vals = [o.get("server_peak_mb") for o in run
                           if isinstance(o.get("server_peak_mb"), (int, float)) and not isinstance(o.get("server_peak_mb"), bool)]
                if "postgres" in str(info.get("backend", "")):
                    dropped_zero = sum(1 for x in sp_vals if x <= 0)
                    if dropped_zero:
                        print(
                            f"scoreboard: WARNING: ({workload}, {arm}, run, N={n}): "
                            f"ignoring {dropped_zero} fake-zero server_peak_mb sample(s) (missed Postgres /proc poll)",
                            file=sys.stderr,
                        )
                    sp_vals = [x for x in sp_vals if x > 0]
                v["server_peak"] = med(sp_vals)
            if is_do_arm(arm, info) and v["server_peak"] is not None and scalar(v["server_peak"]) > DO_ISOLATE_LIMIT_MIB:
                over_128mb = True
            v["_over_128mb"] = over_128mb
            v["_oom_128mb"] = oom_128mb

            fs = get(arm, "fsync", n)
            if fs and not ok(fs):
                dnf |= {"fsyncs_turn"}
            fs_ok = ok(fs)
            record_partial("fsync", fs, fs_ok)
            fsv = first(fs_ok, "fsyncs")
            v["fsyncs_turn"] = fsv / n if fsv is not None else None
            if v["rows"] is None:
                v["rows"] = first(fs_ok, "rows_written")
            rs = get(arm, "resume", n)
            if rs and not ok(rs):
                dnf |= {"resume_cold", "resume_warm", "resume_read"}
            rs_ok = ok(rs)
            record_partial("resume", rs, rs_ok)
            rs = rs_ok
            v["resume_cold"] = med([o.get("resume_ms") for o in rs])
            v["resume_warm"] = med([o.get("resume_warm_ms") for o in rs])
            v["resume_read"] = first(rs, "resume_read_bytes")
            idle_all = get(arm, "idle")
            idle_ok = ok(idle_all)
            if idle_all and not idle_ok:
                dnf.add("idle")
            v["idle"] = first(idle_ok, "idle_kib_per_session")
            start_all = get(arm, "start")
            start_ok = ok(start_all)
            if start_all and not start_ok:
                dnf.add("start")
            v["start"] = med([o.get("exec_to_ready_ms", o.get("main_to_ready_ms")) for o in start_ok])
            v["bytes_turn"] = v["bytes"] / n if v["bytes"] is not None else None
            v["tmp_turn"] = v["tmp"] / n if v["tmp"] is not None else None
            is_sql_rows = info["backend"] in SQL_BACKENDS or (v["rows"] is not None and v["rows"] > 0)
            v["rows_turn"] = (v["rows"] / n) if (v["rows"] is not None and is_sql_rows) else None
            # DO/Worker arms: SQL rows the turn loop wrote and read (workerd cursor rowsWritten/rowsRead, the open
            # excluded), and object requests per turn: Worker-to-DO RPCs on the Worker arms; on the DO arms each turn
            # is the driver's one /turn fetch to the object.
            if is_do_arm(arm, info) and info["backend"] != "memory":
                if run_all and not run:
                    dnf |= {"do_rows_w_turn", "do_rows_r_turn", "obj_req_turn", "do_rows_w_close", "do_rows_r_close", "obj_req_close"}
                # pi-do emits only run totals (rows_written includes the one-time open), so fall back to total/turns.
                per_turn = lambda o, k: o.get(k + "_per_turn", o[k] / (o.get("completed_turns") or n) if o.get(k) is not None else None)
                v["do_rows_w_turn"] = med([per_turn(o, "rows_written") for o in run])
                v["do_rows_r_turn"] = med([per_turn(o, "rows_read") for o in run])
                rpcs = med([o.get("do_rpcs_per_turn") for o in run])
                # DO arms: one /turn fetch per turn by construction; Worker arms without an RPC count stay unknown.
                v["obj_req_turn"] = rpcs if rpcs is not None else (1.0 if run and info["backend"] == "do" else None)
                # Close: the idle step after the turn loop (the runtime disposed, as the Cloudflare App's idle alarm
                # does), with its SQL rows and its object requests (Worker arms: Worker-to-DO RPCs during the close; DO
                # arms: the one /idle fetch). Only where the driver reported the close.
                closed = [o for o in run if o.get("idle_rows_written") is not None]
                if closed:
                    v["do_rows_w_close"] = med([o.get("idle_rows_written") for o in closed])
                    v["do_rows_r_close"] = med([o.get("idle_rows_read") for o in closed])
                    rpcs_close = med([o.get("idle_do_rpcs") for o in closed])
                    v["obj_req_close"] = rpcs_close if rpcs_close is not None else (1.0 if info["backend"] == "do" else None)

            raw_bytes = first(run, "raw_payload_bytes")
            if raw_bytes is None:
                compactions = first(run, "compactions")
                if compactions is None:
                    ce = first(run, "compact_every") or 200
                    compactions = max(0, (n - 1) // int(ce)) if workload == "compact" and n > int(ce) else 0
                raw_bytes = canonical_raw_payload_bytes(n, int(compactions))
            if info["backend"] == "memory" or info["guarantee"] == "none" or v["bytes"] is None or not raw_bytes:
                v["write_amp"] = None
            else:
                v["write_amp"] = v["bytes"] / raw_bytes
            comp = first(run, "compactions")
            if comp is None:
                ce = first(run, "compact_every") or 200
                comp = max(0, (n - 1) // int(ce)) if workload == "compact" and n > int(ce) else 0
            sem_bytes = first(run, "semantic_payload_bytes")
            if sem_bytes is not None and sem_bytes > 0:
                raw_content = sem_bytes
            else:
                raw_content = RAW_CONTENT_TURN_BYTES * n + RAW_CONTENT_COMPACT_BYTES * int(comp)
            v["written_raw"] = None if (info["guarantee"] == "none" or v["bytes"] is None) else v["bytes"] / raw_content
            # CPU ms/turn: user+sys of the run cell's process tree (bench.sh cell_cpu_s; the Postgres server is not
            # counted) minus the arm's median start cell (process boot to ready), over N.
            # Prefer CPU the driver measured over its turn loop alone: nanocode-driver turn_cpu_ms (its own process,
            # not the Postgres server) and ts-driver process_cpu_ms_per_turn (the workerd process; includes the
            # per-turn heap probe, which the in-memory DO arm pays too). Otherwise fall back to the cell's process tree.
            drv = med([o.get("turn_cpu_ms", o.get("process_cpu_ms_per_turn")) for o in run])
            v["cpu_src"] = "driver" if drv else "cell"
            st = med([o.get("cell_cpu_s") for o in ok(get(arm, "start"))])
            # No start baseline (arm has no start mode, or its start rows predate cell_cpu_s): leave CPU unset rather
            # than charge process boot to the turns.
            cpus = [max(0.0, (o["cell_cpu_s"] - st[0])) * 1000.0 / n for o in run if isinstance(o.get("cell_cpu_s"), (int, float))] if st else []
            v["cpu_turn"] = drv if drv else med(cpus)

            if "resume_cold" in dnf:
                dnf.add("cost_1m")
            v["cost_1m"] = cost_per_1m_turns(info, v, n, run, rs, dnf=dnf)
            if info["backend"] == "do" and v["cost_1m"] is not None:
                v["_do_asleep_cost"] = True
            if "disk" in dnf:
                dnf.add("sess_cost_1m")
            v["sess_cost_1m"] = None if "disk" in dnf else cost_per_1m_sessions_month(info, v)
            # DO/Worker arms bill the cold resume's reads; an all-DNF resume would otherwise count them as zero.
            if "sess_cost_1m" in dnf or "do_rows_w_turn" in dnf or (
                    info["backend"] == "do" and "resume_cold" in dnf):
                dnf.add("sess_full_1m")
            v["sess_full_1m"] = None if "sess_full_1m" in dnf else cost_per_1m_sessions_month_full(info, v, n, rs)
            v["_dnf"] = dnf
            v["_partial_dnf"] = partial_dnf
            table[(arm, n)] = v
    for (arm, n), v in table.items():
        info = arms[arm]
        if info["backend"] == "memory":
            dirty = (v.get("disk") or 0) > 0 or (v.get("rows") or 0) > 0
            v["_dirty_baseline"] = dirty
            if dirty:
                print(
                    f"scoreboard: WARNING: ({workload}, {arm}, N={n}): rejecting dirty memory baseline "
                    f"(disk={v.get('disk')}, rows={v.get('rows')})",
                    file=sys.stderr,
                )
    for (arm, n), v in table.items():
        info = arms[arm]
        if info["backend"] == "memory" or v["turn_mean"] is None:
            v["overhead"] = None
            continue
        v["overhead"], v["_overhead_baseline"] = None, None
        floors, refused = [], []
        for mem in floor_candidates(arm, info, arms):
            mv = table.get((mem, n), {})
            if mv.get("_dirty_baseline") or not mv.get("_turn_by_repeat"):
                continue
            d = paired_overhead(v["_turn_by_repeat"], mv["_turn_by_repeat"])
            (floors if d else refused).append((mem, d))
        if floors:
            mem, d = min(floors, key=lambda f: scalar(table[(f[0], n)]["turn_mean"]))
            v["overhead"], v["_overhead_baseline"] = d, mem
        elif refused:
            print(f"scoreboard: WARNING: ({workload}, {arm}, N={n}): no in-memory arm ({', '.join(m for m, _ in refused)}) is faster "
                  f"than the arm in every repeat, so none is a floor: overhead left unmeasured", file=sys.stderr)
    return arms, table


def scalar(x):
    return x[0] if isinstance(x, tuple) else x


def cell_text(key, x, dnf, meta=None):
    if key == "server_peak" and meta and meta.get("_oom_128mb"):
        pk = meta.get("_oom_peak_mb")
        return ("%.3g OOM >128M" % pk) if pk is not None else "OOM >128M"
    if key in dnf:
        return "DNF"
    if x is None:
        return "-"
    fmt = FMT[key]
    s = fmt(scalar(x))
    if isinstance(x, tuple) and x[1] is not None and x[0] and (x[2] - x[1]) > 0.1 * abs(x[0]):
        s += " (%s-%s)" % (fmt(x[1]), fmt(x[2]))
    if key == "server_peak" and meta and meta.get("_over_128mb"):
        s += " ⚠ >128M"
    if key == "cpu_turn" and meta and meta.get("cpu_src") == "driver":
        s += " ᵈ"
    if key == "cost_1m" and meta and meta.get("_do_asleep_cost"):
        s += " ᵃ"
    pdnf = meta.get("_partial_dnf") if meta else None
    if pdnf:
        mode_for_key = {"turn_mean": "run", "resume_cold": "resume", "fsyncs_turn": "fsync"}.get(key)
        if mode_for_key and mode_for_key in pdnf:
            p = pdnf[mode_for_key]
            s += f" ⚠ {p['dnf']}/{p['total']} DNF"
    return s


def val(table, a, n, key):
    v = table[(a, n)]
    if key in v["_dnf"] or v.get(key) is None:
        return None
    return scalar(v[key])


def best(table, arms, n, key, pred):
    vals = [(val(table, a, n, key), a) for a in arms if pred(arms[a]) and val(table, a, n, key) is not None]
    return min(vals) if vals else None


def spread_tie(table, n, key, ours, theirs):
    """A head-to-head is a tie when the two sides' min-max spreads over repeats overlap."""
    a, b = table[(ours[1], n)].get(key), table[(theirs[1], n)].get(key)
    if not (isinstance(a, tuple) and isinstance(b, tuple)) or None in a[1:] or None in b[1:]:
        return ours[0] == theirs[0]
    return a[1] <= b[2] and b[1] <= a[2]


def lane_of_arm(info):
    if info.get("layout") in LANE_OF_LAYOUT:
        return LANE_OF_LAYOUT[info["layout"]]
    return LANE_OF_BACKEND.get(info["backend"], "SQLite (native)")


def owner_for_dnf(arms, dnf_arms):
    lanes = {lane_of_arm(arms[a]) for a in dnf_arms}
    if len(lanes) == 1:
        return next(iter(lanes))
    return CORE_OWNER


def owner(table, arms, n, key, cls):
    """Who owns a lost column: gatelog core when every gatelog backend in the class loses by about the same amount
    (within 1.3x of each other), the backend's lane when one store-side backend loses, else SQLite (native)."""
    g = [(val(table, a, n, key), a) for a in arms if arms[a]["gatelog"] and arms[a]["guarantee"] == cls and val(table, a, n, key) is not None]
    by_backend = {}
    for v, a in g:
        b = arms[a]["backend"]
        by_backend[b] = min(by_backend.get(b, v), v)
    vs = list(by_backend.values())
    if len(vs) >= 2 and min(vs) > 0 and max(vs) / min(vs) <= 1.3:
        return CORE_OWNER
    if len(vs) >= 2 and key not in STORE_SIDE:
        return CORE_OWNER
    ours = min(g) if g else None
    if ours and arms[ours[1]].get("layout") in LANE_OF_LAYOUT:
        return LANE_OF_LAYOUT[arms[ours[1]]["layout"]]
    b = arms[ours[1]]["backend"] if ours else "sqlite"
    return LANE_OF_BACKEND.get(b, "SQLite (native)")


def render_workload(L, wl, cells, multi_wl):
    ns = sorted({n for (_, m, n) in cells if m in ("run", "resume", "fsync")})
    arms, table = build(cells, ns, workload=wl)

    h2h, losses, wins = {}, [], defaultdict(lambda: [0, 0, 0])
    durable = lambda i: i["guarantee"] in CLASSES
    for cls in CLASSES:
        for n in ns:
            for key, _, _ in COLS:
                if key in N_FREE and n != ns[0]:
                    continue
                ours = best(table, arms, n, key, lambda i: i["gatelog"] and i["guarantee"] == cls)
                theirs = best(table, arms, n, key, lambda i: not i["nc"] and i["guarantee"] == cls)
                h2h[(cls, n, key)] = (ours, theirs)
                if theirs and key not in H2H_SKIP:
                    if ours:
                        k = (cls, n)
                        if spread_tie(table, n, key, ours, theirs):
                            wins[k][2] += 1
                        elif ours[0] < theirs[0]:
                            wins[k][0] += 1
                        elif ours[0] > theirs[0]:
                            wins[k][1] += 1
                            losses.append(dict(workload=wl, cls=cls, n=n, key=key, column=TITLE[key], ours=ours[0], our_arm=ours[1],
                                               theirs=theirs[0], their_arm=theirs[1],
                                               ratio=(ours[0] / theirs[0]) if theirs[0] > 0 else None,
                                               owner=owner(table, arms, n, key, cls)))
                        else:
                            wins[k][2] += 1
                    else:
                        g_arms = [a for a in arms if arms[a]["gatelog"] and arms[a]["guarantee"] == cls]
                        dnf_g = [a for a in g_arms if (a, n) in table and key in table[(a, n)]["_dnf"]]
                        if dnf_g:
                            wins[(cls, n)][1] += 1
                            losses.append(dict(workload=wl, cls=cls, n=n, key=key, column=TITLE[key], ours=None, our_arm=",".join(sorted(dnf_g)),
                                               theirs=theirs[0], their_arm=theirs[1], ratio=None,
                                               owner=owner_for_dnf(arms, dnf_g)))

    heading_prefix = "## " if not multi_wl else "### "
    if multi_wl:
        wl_label = {
            "W": "Workload W (uncompacted worst-case)",
            "H": "Workload H (heterogeneous unique 1.2 KB tool outputs)",
            "compact": "Workload W-compact (compacting every 200 turns)",
            "T": "Workload T (heavy parallel tool-calling)",
        }.get(wl, "Workload %s" % wl)
        L.append("## %s" % wl_label)
        L.append("")

    for n in ns:
        wl_tag = ""
        if not multi_wl and wl != "W":
            wl_tag = " (W-compact)" if wl == "compact" else " (Workload %s)" % wl
        L.append("%sN = %d turns%s" % (heading_prefix, n, wl_tag))
        L.append("")
        order = sorted(arms, key=lambda a: (not arms[a]["nc"], arms[a]["legacy"], arms[a]["harness"], arms[a]["guarantee"] == "none", a))
        dur = [a for a in order if durable(arms[a])]
        win, gwin = {}, {}
        for key, _, _ in COLS:
            if key == "tmp_turn":
                continue
            vals = [(val(table, a, n, key), a) for a in dur if val(table, a, n, key) is not None]
            if vals:
                b = min(v for v, _ in vals)
                win[key] = {a for v, a in vals if v == b}
            for g in CLASSES:
                gv = [(v, a) for v, a in vals if arms[a]["guarantee"] == g]
                if gv:
                    b = min(v for v, _ in gv)
                    gwin.setdefault(key, set()).update(a for v, a in gv if v == b)
        L.append(RAW_CAPTION)
        L.append("")
        L.append("| arm (harness · backend · layout · guarantee) | " + " | ".join(t for _, t, _ in COLS) + " |")
        L.append("|---|" + "---|" * len(COLS))
        over_arms = []
        for a in order:
            i, v = arms[a], table[(a, n)]
            if not any(v.get(k) is not None for k, _, _ in COLS) and not v["_dnf"]:
                continue
            if v.get("_over_128mb") or v.get("_oom_128mb"):
                pk = v.get("_oom_peak_mb") if v.get("_oom_128mb") else (scalar(v["server_peak"]) if v.get("server_peak") is not None else None)
                over_arms.append("%s (%s MB)" % (a, "%.3g" % pk if pk is not None else ">128"))
            tag = " *legacy*" if i["legacy"] else ""
            row = ["**%s**%s (%s · %s · %s · %s)" % (a, tag, i["harness"], i["backend"], i["layout"], i["guarantee"])]
            for key, _, _ in COLS:
                s = cell_text(key, v.get(key), v["_dnf"], meta=v)
                if a in win.get(key, ()):
                    s = "★ " + s
                elif a in gwin.get(key, ()):
                    s = "† " + s
                row.append(s)
            L.append("| " + " | ".join(row) + " |")
        L.append("")
        if over_arms:
            L.append("> **Cloudflare 128 MB isolate limit exceeded at N = %d:** %s." % (n, ", ".join(over_arms)))
            L.append("")
        L.append("Head-to-head at N = %d, best nanocode gate-log arm vs best competitor arm in the same guarantee class:" % n)
        L.append("")
        L.append("| column | strict: nanocode | strict: competitor | strict | process: nanocode | process: competitor | process |")
        L.append("|---|---|---|---|---|---|---|")
        for key, title, fmt in COLS:
            if key in N_FREE and n != ns[0]:
                continue
            row = [title]
            any_val = False
            for cls in CLASSES:
                ours, theirs = h2h.get((cls, n, key), (None, None))
                dnf_g = []
                if not ours and theirs:
                    g_arms = [a for a in arms if arms[a]["gatelog"] and arms[a]["guarantee"] == cls]
                    dnf_g = sorted(a for a in g_arms if (a, n) in table and key in table[(a, n)]["_dnf"])
                any_val |= bool(ours or theirs or dnf_g)
                o_s = "%s (%s)" % (fmt(ours[0]), ours[1]) if ours else ("DNF (%s)" % ",".join(dnf_g) if dnf_g else "-")
                t_s = "%s (%s)" % (fmt(theirs[0]), theirs[1]) if theirs else "-"
                if ours and theirs:
                    if spread_tie(table, n, key, ours, theirs) or ours[0] == theirs[0]:
                        verdict = "tie"
                    else:
                        verdict = "win" if ours[0] < theirs[0] else "**loss**"
                elif dnf_g and theirs:
                    verdict = "**loss**"
                else:
                    verdict = "-"
                row += [o_s, t_s, verdict]
            if any_val:
                L.append("| " + " | ".join(row) + " |")
        L.append("")
    render_scaling(L, wl, arms, table, ns, heading_prefix)
    render_physical_floor(L, wl, arms, table, ns, heading_prefix)
    d = DUMP.setdefault(wl, {})
    d["arms"] = {a: {k: i.get(k) for k in ("harness", "backend", "layout", "guarantee", "driver", "version", "gatelog", "legacy")} for a, i in arms.items()}
    d["cells"] = {a: {str(n): {k: (None if k in table[(a, n)]["_dnf"] else scalar(table[(a, n)].get(k))) for k, _, _ in COLS}
                      | {"_dnf": sorted(table[(a, n)]["_dnf"]), "_over_128mb": bool(table[(a, n)].get("_over_128mb")),
                         "_cpu_src": table[(a, n)].get("cpu_src"),
                         "_partial_dnf": table[(a, n)].get("_partial_dnf") or {}}
                      for n in ns if (a, n) in table} for a in arms}
    return arms, ns, wins, losses


DUMP = {}  # workload -> {"arms": ..., "cells": ..., "k": ..., "bars": ...} for --json


K_COLS = [("turn_mean", "turn ms"), ("cpu_turn", "CPU ms/turn"), ("bytes_turn", "written/turn"),
          ("resume_cold", "resume cold"), ("resume_warm", "resume warm"), ("resume_read", "read on resume"),
          ("peak_rss", "peak RSS"), ("server_peak", "server/isolate peak")]


def kexp(table, a, key, lo, hi):
    import math
    if (a, lo) not in table or (a, hi) not in table:
        return None
    x, y = val(table, a, lo, key), val(table, a, hi, key)
    if x is None or y is None or x <= 0 or y <= 0:
        return None
    return math.log(y / x) / math.log(hi / lo)


def render_scaling(L, wl, arms, table, ns, hp):
    lo, hi = (1000, ns[-1]) if (1000 in ns and ns[-1] > 1000) else ((ns[-2], ns[-1]) if len(ns) >= 2 else (None, None))
    if lo is None or lo < 100:
        return
    tag = " (W-compact)" if wl == "compact" else ""
    L.append("%sScaling exponent k, N = %d -> %d%s" % (hp, lo, hi, tag))
    L.append("")
    L.append("k = ln(v(%d) / v(%d)) / ln(%.3g): 0 = flat, 1 = linear in N. ✓ = flat (k <= %.2g)." % (hi, lo, hi / lo, FLAT_K))
    L.append("")
    L.append("| arm | " + " | ".join(t for _, t in K_COLS) + " |")
    L.append("|---|" + "---|" * len(K_COLS))
    kd = DUMP.setdefault(wl, {}).setdefault("k", {"lo": lo, "hi": hi, "arms": {}})
    for a in sorted(arms):
        arm_hi = hi
        ks = [kexp(table, a, key, lo, arm_hi) for key, _ in K_COLS]
        if all(k is None for k in ks):
            for n in reversed(ns):
                if n <= lo or n >= hi:
                    continue
                cand = [kexp(table, a, key, lo, n) for key, _ in K_COLS]
                if any(k is not None for k in cand):
                    arm_hi, ks = n, cand
                    break
        if all(k is None for k in ks):
            continue
        row_d = {key: k for (key, _), k in zip(K_COLS, ks)}
        if arm_hi != hi:
            row_d["hi"] = arm_hi
        kd["arms"][a] = row_d
        label = a if arm_hi == hi else "%s (to N=%d)" % (a, arm_hi)
        L.append("| %s | " % label + " | ".join("-" if k is None else ("%.2f%s" % (k, " ✓" if k <= FLAT_K else "")) for k in ks) + " |")
    L.append("")
    L.append("%sBars at N = %d%s: pass = cap AND flat (k <= %.2g)" % (hp, hi, tag, FLAT_K))
    L.append("")
    L.append("Caps: written÷raw <= %.2gx; resume cold <= %.3g ms; memory: Durable Object isolate <= 128 MiB, else peak RSS "
             "minus the driver's in-memory arm <= %.3g MB; turn: CPU ms/turn minus the in-memory arm's (turn ms overhead when "
             "CPU is missing) <= %.3g ms. Flat, N = %d -> %d: k <= %.2g for written/turn, resume cold and DO isolate peak; "
             "for the over-in-memory deltas (RSS, turn), the delta may grow by at most max(10%%, 2 MB / 0.1 ms), since "
             "the in-memory arm itself grows with uncompacted context."
             % (BAR_WRITTEN_RAW, BAR_RESUME_COLD_MS, BAR_MEM_OVER_BASELINE_MB, BAR_OVERHEAD_MS, lo, hi, FLAT_K))
    L.append("")
    L.append(RAW_CAPTION)
    L.append("")
    L.append("| arm | written÷raw | resume cold | memory (DO isolate, else RSS over mem) | turn CPU over mem | bars passed |")
    L.append("|---|---|---|---|---|---|")
    fk = lambda k: "k -" if k is None else "k %.2f" % k
    for a in sorted(arms):
        i = arms[a]
        if not i["gatelog"] or (a, hi) not in table or (
            val(table, a, hi, "turn_mean") is None and "turn_mean" not in table[(a, hi)]["_dnf"]
        ):
            continue  # never ran at the largest N: no bars to score
        cells, tally = [], [0, 0]
        def dnf(key):
            return key in table[(a, hi)].get("_dnf", ())
        def bar(v, cap, k, fmt, key=None):
            if v is None:
                if key and dnf(key):
                    tally[1] += 1
                    return "❌ DNF"
                return "n/a"
            tally[1] += 1
            good = v <= cap and k is not None and k <= FLAT_K
            tally[0] += good
            return "%s %s, %s" % ("✅" if good else "❌", fmt(v), fk(k))
        def dbar(vlo, vhi, cap, eps, fmt, key=None):
            if vhi is None:
                if key and dnf(key):
                    tally[1] += 1
                    return "❌ DNF"
                return "n/a"
            tally[1] += 1
            grow = None if vlo is None else vhi - vlo
            flat = grow is not None and grow <= max(eps, 0.1 * abs(vlo))
            good = vhi <= cap and flat
            tally[0] += good
            return "%s %s, Δ%s" % ("✅" if good else "❌", fmt(vhi), "-" if grow is None else fmt(grow))
        def over(key, n):
            mem = baseline(a, i, arms)
            if not mem or (mem, n) not in table or table[(mem, n)].get("_dirty_baseline"):
                return None
            x = val(table, a, n, key) if (a, n) in table else None
            m = val(table, mem, n, key)
            return None if x is None or m is None else x - m
        cells.append(bar(val(table, a, hi, "written_raw"), BAR_WRITTEN_RAW, kexp(table, a, "bytes_turn", lo, hi), fmt_amp, "written_raw"))
        cells.append(bar(val(table, a, hi, "resume_cold"), BAR_RESUME_COLD_MS, kexp(table, a, "resume_cold", lo, hi), lambda x: fmt_ms(x) + " ms", "resume_cold"))
        if is_do_arm(a, i):
            kept = kexp(table, a, "iso_kept", lo, hi)
            cells.append(bar(val(table, a, hi, "server_peak"), DO_ISOLATE_LIMIT_MIB, kept if kept is not None else kexp(table, a, "server_peak", lo, hi),
                             lambda x: "%.3g MiB isolate" % x + ("" if kept is None else " (%.3g retained)" % val(table, a, hi, "iso_kept")), "server_peak"))
        elif i["backend"] in ("postgres", "vercel-postgres"):
            has_srv = val(table, a, lo, "server_peak") is not None and val(table, a, hi, "server_peak") is not None
            if has_srv:
                def pg_mem(n):
                    base_delta = over("peak_rss", n)
                    s = val(table, a, n, "server_peak")
                    return None if base_delta is None or s is None else base_delta + s
                cells.append(dbar(pg_mem(lo), pg_mem(hi), BAR_MEM_OVER_BASELINE_MB, 2.0, lambda x: "%+.3g MB (cli+srv)" % x, "peak_rss"))
            else:
                cells.append(dbar(over("peak_rss", lo), over("peak_rss", hi), BAR_MEM_OVER_BASELINE_MB, 2.0, lambda x: "%+.3g MB (cli only)" % x, "peak_rss"))
        else:
            cells.append(dbar(over("peak_rss", lo), over("peak_rss", hi), BAR_MEM_OVER_BASELINE_MB, 2.0, lambda x: "%+.3g MB" % x, "peak_rss"))
        key = "cpu_turn" if over("cpu_turn", lo) is not None and over("cpu_turn", hi) is not None else "turn_mean"
        cells.append(dbar(over(key, lo), over(key, hi), BAR_OVERHEAD_MS, 0.1, lambda x: "%+.3g ms" % x, key) + ("" if key == "cpu_turn" else " (wall)"))
        L.append("| %s | %s | %d/%d |" % (a, " | ".join(cells), tally[0], tally[1]))
        DUMP[wl].setdefault("bars", {})[a] = {"cells": cells, "passed": tally[0], "total": tally[1], "n": hi}
    L.append("")


def write_floor_bytes(info):
    # Durable log bytes: 480 B of zstd gate facts plus ~100 B of WAL/record framing per turn, on every backend.
    return FLOOR_WRITE_STREAM, "580 B"


def mem_floor_mb(arm, info, n, workload):
    if is_do_arm(arm, info):
        raw = FLOOR_DO_REOPEN_MIB + FLOOR_DO_PER_TURN_MIB * n
        if workload == "compact":
            raw = min(raw, FLOOR_DO_COMPACT_CAP_MIB)
        return raw, "%.3g MiB" % raw
    raw = FLOOR_MEM_BASE_MB + FLOOR_MEM_PER_TURN_MB * n
    if workload == "compact":
        raw = min(raw, FLOOR_MEM_COMPACT_CAP_MB)
    return raw, "%.3g MB" % raw


def cost_floor_1m(arm, info, n, workload):
    b = info["backend"]
    if b == "do":
        return FLOOR_DO_COST_1M, "$1.55"
    mf, _ = mem_floor_mb(arm, info, n, workload)
    wf, _ = write_floor_bytes(info)
    disk_gb_1m = FLOOR_STORAGE_BYTES_TURN * TURNS_1M / 1e9
    write_gb_1m = wf * TURNS_1M / 1e9
    if b in ("postgres", "vercel-postgres"):
        c = (mf / 1024.0) * MODEL_WAIT_S * NATIVE_RAM_GB_S_PER_1M + disk_gb_1m * PG_STOR_GB_MO + write_gb_1m * PG_WAL_GB + FLOOR_ROWS_TURN * PG_ROW_W_PER_1M
        return c, fmt_usd(c)
    if b == "vercel":
        c = VERCEL_INV_PER_1M + VERCEL_MIN_GB * MODEL_WAIT_S * VERCEL_MEM_GB_S_PER_1M + disk_gb_1m * VERCEL_STOR_GB_MO + write_gb_1m * VERCEL_WRITE_GB
        return c, fmt_usd(c)
    c = (mf / 1024.0) * MODEL_WAIT_S * NATIVE_RAM_GB_S_PER_1M + disk_gb_1m * NATIVE_STOR_GB_MO + write_gb_1m * NATIVE_WRITE_GB
    return c, fmt_usd(c)


def render_physical_floor(L, wl, arms, table, ns, hp):
    durable = lambda i: i["guarantee"] in CLASSES
    order = sorted(
        [a for a in arms if durable(arms[a])],
        key=lambda a: (not arms[a]["nc"], arms[a]["legacy"], arms[a]["harness"], a),
    )
    if not order:
        return
    tag = " (W-compact)" if wl == "compact" else ""
    L.append("%sDistance to physical floor%s" % (hp, tag))
    L.append("")
    L.append(
        "Ratios (vs floor) compare each durable arm against Workload W physical floors / reference targets "
        "(1,700 B/turn raw content, 480 B/turn net zstd gate facts): "
        "storage = 480 B/turn; rows = 1.0/turn; write = 580 B/turn (~500-650 B/turn) of durable log bytes on every "
        "backend; memory = 8 MB + 1.7 KB*N native/PG total client+server (client-only when server_peak_mb is unmeasured, marked (cli only)) (min(..., 12 MB) compacted) or "
        "8 MiB + 1.7 KB*N DO (min(..., 12 MiB) compacted, <= 128 MiB isolate cap; ratios under 1.0x are marked "
        "≤1x when an arm sits at or under the nominal base target); "
        "cost = $1.55 / 1M turns (~$1.46-$1.65 asleep DO floor) for Cloudflare DO/Worker+DO, or exact billing-model floor for native/PG/Vercel."
    )
    L.append("")
    pfd = DUMP.setdefault(wl, {}).setdefault("physical_floor", {})
    for n in ns:
        rows_out = []
        n_dump = {}
        for a in order:
            i, v = arms[a], table.get((a, n))
            floor_keys = ("disk", "bytes_turn", "rows_turn", "peak_rss", "server_peak", "cost_1m")
            if not v or (not any(val(table, a, n, k) is not None for k in floor_keys) and not (v["_dnf"] & set(floor_keys))):
                continue
            disk_total = val(table, a, n, "disk")
            disk_turn = (disk_total / n) if (disk_total is not None and n > 0) else None
            disk_ratio = (disk_turn / FLOOR_STORAGE_BYTES_TURN) if disk_turn is not None else None

            bytes_turn = val(table, a, n, "bytes_turn")
            wfloor, wlabel = write_floor_bytes(i)
            write_ratio = (bytes_turn / wfloor) if bytes_turn is not None else None

            rows_turn = val(table, a, n, "rows_turn")
            rows_ratio = (rows_turn / FLOOR_ROWS_TURN) if rows_turn is not None else None

            mfloor, mlabel = mem_floor_mb(a, i, n, wl)
            if is_do_arm(a, i):
                mem_val = val(table, a, n, "server_peak")
                mem_s = ("%s MiB%s" % (num(mem_val), " ⚠ >128M" if v.get("_over_128mb") else "")) if mem_val is not None else cell_text("server_peak", v.get("server_peak"), v["_dnf"], meta=v)
                if mem_val is not None:
                    mem_ratio = mem_val / mfloor
                    cap_pct = 100.0 * mem_val / DO_ISOLATE_LIMIT_MIB
                    if mem_ratio < 1.0:
                        mem_vs_s = "≤1x (%s vs %s, %.0f%% of 128M)" % (fmt_amp(mem_ratio), mlabel, cap_pct)
                    else:
                        mem_vs_s = "%s (vs %s, %.0f%% of 128M)" % (fmt_amp(mem_ratio), mlabel, cap_pct)
                    if mem_val > DO_ISOLATE_LIMIT_MIB:
                        mem_vs_s += " ⚠"
                elif v.get("_oom_128mb"):
                    mem_ratio = None
                    mem_vs_s = "OOM >128M"
                else:
                    mem_ratio = None
                    mem_vs_s = "DNF" if "server_peak" in v["_dnf"] else "-"
            else:
                mem_val = val(table, a, n, "peak_rss")
                is_pg = i["backend"] in ("postgres", "vercel-postgres")
                srv_val = val(table, a, n, "server_peak") if is_pg else None
                pg_cli_only = is_pg and srv_val is None
                if mem_val is not None and srv_val is not None:
                    mem_val = mem_val + srv_val
                if mem_val is not None:
                    mem_s = "%s MB (cli only)" % num(mem_val) if pg_cli_only else "%s MB" % num(mem_val)
                else:
                    mem_s = "DNF" if "peak_rss" in v["_dnf"] else "-"
                mem_ratio = (mem_val / mfloor) if mem_val is not None else None
                if mem_ratio is not None:
                    if mem_ratio < 1.0:
                        mem_vs_s = "≤1x (%s vs %s)" % (fmt_amp(mem_ratio), mlabel)
                    else:
                        mem_vs_s = "%s (vs %s)" % (fmt_amp(mem_ratio), mlabel)
                else:
                    mem_vs_s = "DNF" if "peak_rss" in v["_dnf"] else "-"

            cost_val = val(table, a, n, "cost_1m")
            cfloor, clabel = cost_floor_1m(a, i, n, wl)
            cost_ratio = (cost_val / cfloor) if (cost_val is not None and cfloor > 0) else None

            disk_s = human_bytes(disk_turn) if disk_turn is not None else ("DNF" if "disk" in v["_dnf"] else "-")
            disk_vs_s = fmt_amp(disk_ratio) if disk_ratio is not None else ("DNF" if "disk" in v["_dnf"] else "-")
            write_s = human_bytes(bytes_turn) if bytes_turn is not None else ("DNF" if "bytes_turn" in v["_dnf"] else "-")
            write_vs_s = ("%s (vs %s)" % (fmt_amp(write_ratio), wlabel)) if write_ratio is not None else ("DNF" if "bytes_turn" in v["_dnf"] else "-")
            rows_s = num(rows_turn) if rows_turn is not None else ("DNF" if "rows_turn" in v["_dnf"] else "-")
            rows_vs_s = fmt_amp(rows_ratio) if rows_ratio is not None else ("DNF" if "rows_turn" in v["_dnf"] else "-")
            cost_s = (fmt_usd(cost_val) + (" ᵃ" if v.get("_do_asleep_cost") else "")) if cost_val is not None else ("DNF" if "cost_1m" in v["_dnf"] else "-")
            cost_vs_s = ("%s (vs %s)" % (fmt_amp(cost_ratio), clabel)) if cost_ratio is not None else ("DNF" if "cost_1m" in v["_dnf"] else "-")

            tag_l = " *legacy*" if i["legacy"] else ""
            rows_out.append("| **%s**%s (%s · %s) | %s | %s | %s | %s | %s | %s | %s | %s | %s | %s |" % (
                a, tag_l, i["backend"], i["guarantee"],
                disk_s, disk_vs_s, write_s, write_vs_s, rows_s, rows_vs_s,
                mem_s, mem_vs_s, cost_s, cost_vs_s,
            ))
            n_dump[a] = {
                "disk_bytes_per_turn": disk_turn,
                "disk_vs_floor": disk_ratio,
                "durable_log_bytes_per_turn": bytes_turn,
                "durable_log_floor_bytes": wfloor,
                "durable_log_vs_floor": write_ratio,
                "rows_per_turn": rows_turn,
                "rows_vs_floor": rows_ratio,
                "mem_mb": mem_val,
                "mem_floor_mb": mfloor,
                "mem_vs_floor": mem_ratio,
                "cost_1m_usd": cost_val,
                "cost_floor_1m_usd": cfloor,
                "cost_vs_floor": cost_ratio,
            }
        if not rows_out:
            continue
        pfd[str(n)] = n_dump
        L.append("#### N = %d turns%s" % (n, tag))
        L.append("")
        L.append("| arm (backend · guarantee) | disk/turn | disk vs floor | durable log/turn | write vs floor | rows/turn | rows vs floor | memory | mem vs floor | $/1M turns | cost vs floor |")
        L.append("|---|---|---|---|---|---|---|---|---|---|---|")
        L.extend(rows_out)
        L.append("")


def _row_compaction_regime(row, turns):
    """Classify a Workload W run row at turns >= 1000 as 'compacted', 'uncompacted', or 'unknown'."""
    if turns < 1000 or row.get("dnf"):
        return "unknown"
    comp = row.get("compactions")
    reqs = row.get("model_requests")
    rpt = row.get("requests_per_turn")
    if (isinstance(comp, (int, float)) and comp > 0) or (isinstance(reqs, (int, float)) and reqs > 2 * turns) or (isinstance(rpt, (int, float)) and rpt > 2.0005):
        return "compacted"
    if (isinstance(comp, (int, float)) and comp == 0) or (isinstance(reqs, (int, float)) and reqs == 2 * turns) or (isinstance(rpt, (int, float)) and rpt <= 2.0005):
        return "uncompacted"
    return "unknown"


def check_compaction_parity(by_wl, allow_mixed=False):
    """Refuse to silently mix compacted (post-#209) and uncompacted (pre-#209) Workload W arms at N >= 1,000."""
    w_cells = by_wl.get("W") or {}
    compacted, uncompacted = [], []
    for (arm, mode, n), rows in sorted(w_cells.items()):
        if mode != "run" or n < 1000:
            continue
        regimes = {_row_compaction_regime(r, n) for r in rows} - {"unknown"}
        if "compacted" in regimes:
            compacted.append((arm, n))
        elif "uncompacted" in regimes:
            uncompacted.append((arm, n))
    if compacted and uncompacted:
        msg = (
            "scoreboard: COMPACTION REGIME MISMATCH on Workload W (N >= 1,000): "
            "mixing compacted arms %s with uncompacted arms %s creates artificial O(N) divergence. "
            "Re-run all arms under the 200K-token auto-compaction spec, or pass --allow-mixed-compaction to override."
            % (compacted[:8], uncompacted[:8])
        )
        if not allow_mixed:
            print(msg, file=sys.stderr)
            sys.exit(2)
        return msg
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="SCOREBOARD.md")
    ap.add_argument("--note", action="append", default=[])
    ap.add_argument("--json", help="also write the head-to-heads and losses as JSON here")
    ap.add_argument("--turns", help="comma-separated turn counts to include (default: all)")
    ap.add_argument("--allow-mixed-compaction", action="store_true", help="allow mixing compacted and uncompacted Workload W runs at N >= 1,000 (emits warning)")
    ap.add_argument("--check-baseline", action="append", default=[], help="compare candidate files against baseline wave/JSONL via scripts/check_regressions.py")
    ap.add_argument("--regression-threshold", type=float, default=10.0, help="max allowed regression percent for --check-baseline (default: 10.0)")
    ap.add_argument("--regression-waivers", help="JSON waivers file for --check-baseline (explicit justification required; DNFs cannot be waived)")
    ap.add_argument("files", nargs="+")
    args = ap.parse_args()
    keep_turns = {int(x) for x in args.turns.split(",") if x.strip()} if args.turns else None
    by_wl = load(args.files, keep_turns=keep_turns)
    mixed_compaction_warn = check_compaction_parity(by_wl, allow_mixed=args.allow_mixed_compaction)
    if mixed_compaction_warn:
        args.note.append("WARNING: " + mixed_compaction_warn)
    wl_order = sorted(by_wl.keys(), key=lambda w: (0 if w == "W" else 1 if w == "compact" else 2, w))
    multi_wl = len(wl_order) > 1

    hosts, pins, cmds, dates = set(), {}, [], []
    for f in args.files:
        f, _, keep = f.partition("#")
        keep = set(keep.split(",")) if keep else None
        pj = os.path.join(os.path.dirname(f), "pins.json")
        if os.path.exists(pj):
            p = json.load(open(pj))
            cmds += p.get("commands", [p.get("command", "?")])
            dates.append(p.get("date", "?"))
            for d, dp in p.get("drivers", {}).items():
                if keep is None or dp.get("harness") in keep:
                    pins[d] = dp
    vers = defaultdict(set)
    for cells in by_wl.values():
        for rows in cells.values():
            h = rows[0].get("host") or {}
            if h:
                hosts.add("%s (%s vCPUs, kernel %s, governor %s) box %s" % (h.get("cpu"), h.get("vcpus"), h.get("kernel"), h.get("governor"), h.get("box")))

    body = []
    all_wins, all_losses, all_ns, all_arms = {}, [], [], {}
    headline_parts = []
    for wl in wl_order:
        arms, ns, wins, losses = render_workload(body, wl, by_wl[wl], multi_wl)
        all_arms.update(arms)
        all_ns = sorted(set(all_ns) | set(ns))
        all_losses.extend(losses)
        prefix = ("[%s] " % wl) if multi_wl else ""
        for cls in CLASSES:
            all_wins.update({("%s%s/%d" % (prefix, cls, n)): wins[(cls, n)] for n in ns})
            parts = [
                "N=%d %d won / %d lost" % (n, wins[(cls, n)][0], wins[(cls, n)][1]) +
                (" / %d tied" % wins[(cls, n)][2] if wins[(cls, n)][2] else "")
                for n in ns if sum(wins[(cls, n)]) > 0
            ]
            if parts:
                headline_parts.append(prefix + cls + ": " + ", ".join(parts))
    for i in all_arms.values():
        if i.get("harness") and i.get("version"):
            vers[i["harness"]].add(str(i["version"]))

    L = ["# Durability scoreboard", ""]
    L.append("**Headline (best nanocode gatelog arm vs best competitor in the same guarantee class, columns won/lost):** " + "; ".join(headline_parts) + ".")
    L.append("")
    L.append("Generated by scoreboard.py from %s." % ", ".join(args.files))
    L.append("")
    L.append("- Versions: " + "; ".join("%s %s" % (h, ", ".join(sorted(v))) for h, v in sorted(vers.items())))
    for d, dp in sorted(pins.items()):
        extra = ", ".join("%s=%s" % (k, v) for k, v in dp.items() if k not in ("driver", "harness", "version") and not isinstance(v, (dict, list)))
        if extra:
            L.append("  - %s: %s" % (d, extra[:600]))
    L.append("- Hardware: " + ("; ".join(sorted(hosts)) or "unknown"))
    for note in args.note:
        L.append("- Note: " + note)
    L.append("- Date: " + (", ".join(dates) or "unknown"))
    L.append("- Commands: " + (" + ".join(cmds) or "unknown"))
    L.append("")
    L.append("Lower is better in every column. ★ = column winner among durable arms; † = best within its guarantee class "
             "when not the overall winner. A head-to-head is a tie when both sides' min-max spreads over repeats overlap. In-memory arms (guarantee none) never win. *legacy* = a nanocode arm that is "
             "not a gate log (JSONL journal, RowStore, Vercel journal): shown, never counted as nanocode's best. Timings "
             "are medians of the repeats (min-max when they spread over 10%); counts are from repeat 1. overhead = turn "
             "ms minus an in-memory floor's, paired by repeat (median and min-max of the differences); the floor is "
             "the same driver's fastest in-memory arm that is faster than the arm in every repeat (Allen from N = 1,000: "
             "its SQLite store on tmpfs, since its InMemoryStore is slower there); left unmeasured (-) when none is. **written÷raw** = `written / (1,700*N + 600*compactions)`. raw = the uncompressed content "
             "of the turns (Workload W: 200 B prompt + 1,200 B tool output + 300 B answer per turn, 600 B summary per compaction; "
             "the same for every arm). written = **durable log** bytes, one quantity on every backend: SQLite, Durable Object, "
             "JSONL, gate file and Vercel arms = bytes the run's processes wrote to regular files under the arm's work "
             "directory (bench.sh's write tracer, lib/logbytes.bt: SQLite WAL frames plus checkpoint pages; not kernel "
             "page write-back, which re-counts a 4 KiB WAL tail page per fsync, nor the DO drivers' bundle/ copies); Postgres "
             "= those plus the WAL the run generated (LSN delta). **client temp** = bytes written to files under the temp "
             "directory (spill files), the same way on every arm, shown, never starred or scored. "
             "**written÷facts** = `written / (4,750 + 480*N + 350*compactions)` (net zstd+dedup gate-fact payload). "
             "**CPU ms/turn** = user+sys CPU of the run cell's process tree (driver, node/workerd; not the Postgres "
             "server) minus the arm's start cell, over N; cells marked ᵈ instead use CPU the driver measured over its "
             "turn loop alone (nanocode-driver turn_cpu_ms, ts-driver workerd process_cpu_ms_per_turn), which leaves out "
             "boot, close and teardown, so compare ᵈ cells with ᵈ cells. "
             "**$/1M turns** models real cloud billing at 10 s model I/O wait/turn + cold resume every turn (SPEC.md): "
             "cells marked ᵃ are CF DO asleep/hibernated-DO estimates ($12.50/1M GB-s wall-clock @ 128 MB min across "
             "compute + resume only, modeling a DO hibernated / Worker-dispatched during the 10 s LLM wait as in "
             "production nanocode-ts and FLOOR_DO_COST_1M = $1.55; a monolithic DO awaiting fetch adds +$16.00/1M turns; "
             "plus $0.15/1M requests + $1/1M rows written + $0.001/1M rows read + $0.20/GB-mo), while "
             "Native/Postgres/Vercel bill compute + RAM GB-s across 10 s model wait + compute + resume + storage/IO. "
             "**⚠ >128M** / **OOM >128M** flags Cloudflare DO arms exceeding the real 128 MiB isolate memory limit. "
             "idle and cold start do not depend on N: they are scored once, at the smallest N. "
             "DNF = did not finish (timeout, error or above the arm's max_turns).")
    L.append("")
    L.extend(body)

    L.append("## Columns nanocode loses")
    L.append("")
    L.append("Best nanocode gate-log arm vs best competitor in the same guarantee class. Owner: %s when every gate-log "
             "backend in the class loses by about the same amount (within 1.3x of each other, or a CPU/memory/time "
             "column), the backend's lane when one backend's store-side column loses, SQLite (native) otherwise." % CORE_OWNER)
    L.append("")
    for cls in CLASSES:
        ls = [l for l in all_losses if l["cls"] == cls]
        L.append("### %s" % cls)
        L.append("")
        if not ls:
            L.append("None.")
            L.append("")
            continue
        L.append("| column | N | nanocode best | competitor best | ratio | owner |")
        L.append("|---|---|---|---|---|---|")
        for l in ls:
            f = FMT[l["key"]]
            n_lbl = "any" if l["key"] in N_FREE else ("%s (%s)" % (l["n"], l["workload"]) if multi_wl else l["n"])
            ours_s = "DNF" if l["ours"] is None else f(l["ours"])
            L.append("| %s | %s | %s (%s) | %s (%s) | %s | %s |" % (l["column"], n_lbl,
                     ours_s, l["our_arm"], f(l["theirs"]), l["their_arm"],
                     "%.2fx" % l["ratio"] if l["ratio"] else "-", l["owner"]))
        L.append("")
    # The Vercel row with every competitor that runs there (vercel-driver/competitors.sh, not bench.sh), kept by hand.
    vercel_row = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vercel-driver", "VERCEL-ROW.md")
    if os.path.exists(vercel_row):
        L.extend(open(vercel_row).read().rstrip("\n").split("\n"))
        L.append("")
    reg_report = None
    reg_dict = None
    if args.check_baseline:
        scripts_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "scripts")
        if scripts_dir not in sys.path:
            sys.path.insert(0, scripts_dir)
        import check_regressions as cr
        waivers = cr.load_waivers([], args.regression_waivers)
        reg_report = cr.evaluate(
            baseline_paths=args.check_baseline,
            candidate_paths=args.files,
            threshold_pct=args.regression_threshold,
            waivers=waivers,
            turns_filter=keep_turns,
        )
        base_lbl = ", ".join(args.check_baseline)
        cand_lbl = ", ".join(args.files)
        L.append(cr.render_markdown(reg_report, base_lbl, cand_lbl))
        reg_dict = cr.report_to_dict(reg_report, base_lbl, cand_lbl)
    open(args.out, "w").write("\n".join(L))
    if args.json:
        payload = {"wins": all_wins, "losses": all_losses, "workloads": DUMP, "pins": pins, "hosts": sorted(hosts), "dates": dates, "commands": cmds}
        if reg_dict is not None:
            payload["regressions"] = reg_dict
        json.dump(payload, open(args.json, "w"), indent=1, default=str)
    print("wrote %s (%d arms, N=%s, %d losses)" % (args.out, len(all_arms), ",".join(map(str, all_ns)), len(all_losses)), file=sys.stderr)
    if reg_report is not None and not reg_report.passed:
        print("scoreboard: REGRESSION GATE FAILED (%d regressed, %d hard failures)" % (len(reg_report.failed_checks), len(reg_report.hard_failures)), file=sys.stderr)
        sys.exit(1)

if __name__ == "__main__":
    main()
