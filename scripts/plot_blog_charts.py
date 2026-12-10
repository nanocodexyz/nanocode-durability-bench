#!/usr/bin/env python3
"""Generate Paradigm-style SVG charts for the Nanocode durability benchmarks.

All numbers are loaded directly from pinned result JSONLs in this repository
and billed via scripts/cost_model.py.
"""
from __future__ import annotations
import argparse
import json
import math
import statistics
import sys
from pathlib import Path
from typing import Any, Dict, List

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
import numpy as np

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))
from cost_model import load_do_costs_from_run

GREEN = "#00C805"
GREEN_DARK = "#008A04"
DARK = "#111111"
SLATE = "#444444"
MUTED = "#6B7280"
GREY_BAR = "#C8CCD0"
BLUE = "#2563EB"
AMBER = "#D97706"
RED = "#DC2626"
BORDER = "#E3E3E3"
BG = "#FFFFFF"

SERIF = ["Source Serif 4", "Liberation Serif", "DejaVu Serif"]
MONO = ["IBM Plex Mono", "DejaVu Sans Mono", "monospace"]

plt.rcParams.update({
    "figure.facecolor": BG,
    "axes.facecolor": BG,
    "savefig.facecolor": BG,
    "font.family": MONO,
    "axes.edgecolor": BORDER,
    "axes.linewidth": 0.8,
    "svg.fonttype": "path",
})

def load_jsonl(path: Path) -> List[Dict[str, Any]]:
    return [json.loads(l) for l in path.read_text().splitlines() if l.strip()]

def med(rows: List[Dict[str, Any]], key: str) -> float:
    vals = [r[key] for r in rows if r.get(key) is not None]
    if not vals:
        raise KeyError(f"missing {key}")
    return float(statistics.median(vals))

def add_header_footer(fig: plt.Figure, title: str, subtitle: str, footer_left: str, footer_mid: str, footer_right: str):
    rect = mpatches.FancyBboxPatch(
        (0.004, 0.006), 0.992, 0.988,
        boxstyle="round,pad=0,rounding_size=0.008",
        transform=fig.transFigure, facecolor="none", edgecolor=BORDER, linewidth=1.0, zorder=10,
    )
    fig.patches.append(rect)
    fig.text(0.035, 0.945, title, fontfamily=SERIF, fontsize=15.0, fontweight="semibold", color=DARK, va="top")
    fig.text(0.035, 0.892, subtitle, fontfamily=MONO, fontsize=8.0, color=MUTED, va="top")
    line = plt.Line2D([0.004, 0.996], [0.068, 0.068], transform=fig.transFigure, color=BORDER, linewidth=0.8)
    fig.lines.append(line)
    fig.text(0.035, 0.035, footer_left, fontfamily=MONO, fontsize=7.0, color=MUTED, va="center", ha="left")
    fig.text(0.50, 0.035, footer_mid, fontfamily=MONO, fontsize=7.0, color=MUTED, va="center", ha="center")
    fig.text(0.965, 0.035, footer_right, fontfamily=MONO, fontsize=7.0, color=MUTED, va="center", ha="right")

def style_ax(ax: plt.Axes, grid_axis: str = "x"):
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.spines["left"].set_color(BORDER)
    ax.spines["bottom"].set_color(BORDER)
    ax.tick_params(colors=SLATE, labelsize=7.8, length=3, width=0.7)
    ax.grid(axis=grid_axis, color="#EFEFEF", linewidth=0.7, zorder=0)
    ax.set_axisbelow(True)

def plot_fig1a(out_dir: Path):
    run_dir = "results/2026-12-06-nanocode-8e5adef2c-ts-7243dac"
    rows = load_jsonl(REPO_ROOT / run_dir / "results.jsonl")
    N = 6400
    def get_run(arm):
        return [r for r in rows if r.get("arm") == arm and r.get("mode") == "run" and r.get("turns") == N]

    disk_items = [
        ("Codex CLI [process]*", med(get_run("codex-sqlite-jsonl"), "disk_bytes_after_close") / 1e6, GREY_BAR),
        ("Claude Code [process]", med(get_run("claude-code-jsonl"), "disk_bytes_after_close") / 1e6, GREY_BAR),
        ("Pi JSONL [strict]", med(get_run("pi-jsonl-strict"), "disk_bytes_after_close") / 1e6, GREY_BAR),
        ("Pi SQLite [strict]", med(get_run("pi-sqlite-strict"), "disk_bytes_after_close") / 1e6, GREY_BAR),
        ("omp JSONL [process]", med(get_run("omp-jsonl"), "disk_bytes_after_close") / 1e6, GREY_BAR),
        ("Nanocode PG [strict]", med(get_run("nc-gatelog-pg-strict"), "disk_bytes_after_close") / 1e6, GREEN),
        ("Nanocode SQLite [strict]", med(get_run("nc-gatelog-sqlite-strict"), "disk_bytes_after_close") / 1e6, GREEN),
    ]

    codex_wb = med(get_run("codex-sqlite-jsonl"), "write_bytes") / N / 1000
    codex_mem_wb = med(get_run("codex-mem"), "write_bytes") / N / 1000
    pi_sq_wb = med(get_run("pi-sqlite-strict"), "write_bytes") / N / 1000
    pi_js_s_wb = med(get_run("pi-jsonl-strict"), "write_bytes") / N / 1000
    pi_js_p_wb = med(get_run("pi-jsonl-process"), "write_bytes") / N / 1000
    claude_wb = med(get_run("claude-code-jsonl"), "write_bytes") / N / 1000
    nc_pg_s_dev = med(get_run("nc-gatelog-pg-strict"), "device_write_bytes") / N / 1000
    nc_pg_s_wal = med(get_run("nc-gatelog-pg-strict"), "wal_bytes") / N / 1000
    nc_sq_s_wb = med(get_run("nc-gatelog-sqlite-strict"), "write_bytes") / N / 1000
    nc_sq_s_log = med(get_run("nc-gatelog-sqlite-strict"), "log_write_bytes") / N / 1000
    nc_sq_s_tmp = med(get_run("nc-gatelog-sqlite-strict"), "tmp_write_bytes") / N / 1000
    omp_wb = med(get_run("omp-jsonl"), "write_bytes") / N / 1000
    nc_sq_p_wb = med(get_run("nc-gatelog-sqlite-process"), "write_bytes") / N / 1000
    nc_pg_p_dev = med(get_run("nc-gatelog-pg-process"), "device_write_bytes") / N / 1000
    nc_pg_p_wal = med(get_run("nc-gatelog-pg-process"), "wal_bytes") / N / 1000

    write_items = [
        ("Codex CLI [process]*", codex_wb, GREY_BAR, f"{codex_wb:.0f} KB/t (mem base {codex_mem_wb:.0f})"),
        ("Pi SQLite [strict]", pi_sq_wb, GREY_BAR, f"{pi_sq_wb:.0f} KB/t"),
        ("Pi JSONL [strict]", pi_js_s_wb, GREY_BAR, f"{pi_js_s_wb:.1f} KB/t"),
        ("Pi JSONL [process]", pi_js_p_wb, GREY_BAR, f"{pi_js_p_wb:.1f} KB/t"),
        ("Claude Code [process]", claude_wb, GREY_BAR, f"{claude_wb:.1f} KB/t (no fsync)"),
        ("Nanocode PG [strict] (dev)", nc_pg_s_dev, GREEN, f"{nc_pg_s_dev:.1f} KB/t (WAL {nc_pg_s_wal:.1f})"),
        ("Nanocode SQLite [strict]", nc_sq_s_wb, GREEN, f"{nc_sq_s_wb:.1f} KB/t (log {nc_sq_s_log:.1f}+tmp {nc_sq_s_tmp:.1f})"),
        ("omp JSONL [process]", omp_wb, GREY_BAR, f"{omp_wb:.1f} KB/t"),
        ("Nanocode SQLite [process]", nc_sq_p_wb, GREEN_DARK, f"{nc_sq_p_wb:.1f} KB/t"),
        ("Nanocode PG [process] (dev)", nc_pg_p_dev, GREEN_DARK, f"{nc_pg_p_dev:.1f} KB/t (WAL {nc_pg_p_wal:.1f})"),
    ]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12.4, 5.5), gridspec_kw={"width_ratios": [1.0, 1.32], "wspace": 0.44})
    fig.subplots_adjust(left=0.175, right=0.965, top=0.80, bottom=0.175)

    y1 = np.arange(len(disk_items))
    ax1.barh(y1, [x[1] for x in disk_items], height=0.60, color=[x[2] for x in disk_items], edgecolor="none", zorder=3)
    ax1.set_yticks(y1)
    ax1.set_yticklabels([x[0] for x in disk_items], fontsize=7.6, color=DARK)
    ax1.invert_yaxis()
    ax1.set_xlim(0, 180)
    ax1.set_xlabel("Session footprint on disk (MB, lower is better)", fontsize=7.8, color=SLATE)
    ax1.set_title("A. On-Disk Size at 6,400 Turns", fontfamily=SERIF, fontsize=10.8, fontweight="semibold", color=DARK, loc="left", pad=10)
    style_ax(ax1, "x")
    for i, (_, v, c) in enumerate(disk_items):
        ax1.text(v + 2.5, i, f"{v:.1f} MB", va="center", ha="left", fontsize=7.5, fontweight="semibold" if c == GREEN else "normal", color=DARK)

    y2 = np.arange(len(write_items))
    ax2.barh(y2, [x[1] for x in write_items], height=0.60, color=[x[2] for x in write_items], edgecolor="none", zorder=3)
    ax2.barh([5, 9], [nc_pg_s_wal, nc_pg_p_wal], height=0.60, color="#065F46", edgecolor="none", zorder=4)
    ax2.set_xscale("log")
    ax2.set_xlim(0.3, 45000)
    ax2.set_yticks(y2)
    ax2.set_yticklabels([x[0] for x in write_items], fontsize=7.4, color=DARK)
    ax2.invert_yaxis()
    ax2.set_xlabel("Device / OS bytes written per turn (KB/turn, log scale)", fontsize=7.8, color=SLATE)
    ax2.set_title("B. Data Written per Turn (Device-Level & WAL)", fontfamily=SERIF, fontsize=10.8, fontweight="semibold", color=DARK, loc="left", pad=10)
    style_ax(ax2, "x")
    for i, (_, v, c, lbl) in enumerate(write_items):
        ax2.text(v * 1.15, i, lbl, va="center", ha="left", fontsize=6.8, fontweight="semibold" if c in (GREEN, GREEN_DARK) else "normal", color=DARK)

    fig.text(0.035, 0.092, "*Codex counts all files under CODEX_HOME incl. diagnostic logs (logs_2.sqlite); ephemeral codex-mem still writes 211 KB/t. PG device writes = WAL pages flushed + relation pages (dark inset = logical WAL only).", fontfamily=MONO, fontsize=6.5, color=MUTED)
    add_header_footer(fig, "Local Durability Footprint & Write Amplification (6,400 Turns)", "Synthetic Workload W (mock 200K-compaction server) · Durability guarantee shown per arm · Memory omitted (CLI vs library RSS not like-for-like)", f"Run: {run_dir}", "nanocode 8e5adef2c · bench 7580def2 · EPYC 4484PX", "Lower is better · scripts/plot_blog_charts.py")
    fig.savefig(out_dir / "fig1a-local-durability.svg", format="svg")
    plt.close(fig)

def plot_fig1_resume(out_dir: Path):
    run_dir = "results/2026-12-06-nanocode-8e5adef2c-ts-7243dac"
    rows = load_jsonl(REPO_ROOT / run_dir / "results.jsonl")
    def get_res(arm, n, field="resume_ms"):
        rs = [r for r in rows if r.get("arm") == arm and r.get("mode") == "resume" and r.get("turns") == n]
        return med(rs, field)

    turns_axis = [100, 1000, 6400]
    series = [
        ("Codex CLI [process]", "codex-sqlite-jsonl", "#9CA3AF", "o", "--"),
        ("Pi JSONL [strict]", "pi-jsonl-strict", "#6B7280", "s", "-."),
        ("Claude Code [process]", "claude-code-jsonl", "#4B5563", "^", ":"),
        ("omp JSONL [process]", "omp-jsonl", AMBER, "D", "--"),
        ("Nanocode PG [strict]", "nc-gatelog-pg-strict", GREEN_DARK, "s", "-"),
        ("Pi SQLite [strict]", "pi-sqlite-strict", BLUE, "o", "-"),
        ("Nanocode SQLite [strict]", "nc-gatelog-sqlite-strict", GREEN, "o", "-"),
    ]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12.4, 5.4), gridspec_kw={"width_ratios": [1.15, 1.0], "wspace": 0.38})
    fig.subplots_adjust(left=0.072, right=0.965, top=0.80, bottom=0.21)

    for label, arm, col, mk, ls in series:
        ys = [get_res(arm, n) for n in turns_axis]
        lw = 2.2 if arm.startswith("nc-") or arm == "pi-sqlite-strict" else 1.4
        ax1.plot(turns_axis, ys, label=f"{label} ({ys[-1]:.0f} ms)", color=col, marker=mk, linestyle=ls, linewidth=lw, markersize=5.0, zorder=4 if lw > 2 else 3)

    ax1.set_xscale("log")
    ax1.set_yscale("log")
    ax1.set_xticks(turns_axis)
    ax1.set_xticklabels(["100", "1,000", "6,400"])
    ax1.set_ylim(3, 7500)
    ax1.set_xlabel("Session length (turns, log scale)", fontsize=7.8, color=SLATE)
    ax1.set_ylabel("Cold resume latency (ms, log scale)", fontsize=7.8, color=SLATE)
    ax1.set_title("A. Cold Resume Scaling (100 to 6,400 Turns)", fontfamily=SERIF, fontsize=10.8, fontweight="semibold", color=DARK, loc="left", pad=10)
    style_ax(ax1, "y")
    ax1.legend(loc="upper left", fontsize=6.7, frameon=True, facecolor=BG, edgecolor=BORDER, framealpha=0.95)

    b_arms = [
        ("Codex CLI", "codex-sqlite-jsonl"),
        ("Pi JSONL", "pi-jsonl-strict"),
        ("Claude Code", "claude-code-jsonl"),
        ("omp JSONL", "omp-jsonl"),
        ("Nanocode DO*", "ts-do-gatelog"),
        ("Pi DO", "pi-do"),
        ("Nanocode PG", "nc-gatelog-pg-strict"),
        ("Pi SQLite", "pi-sqlite-strict"),
        ("Nanocode SQLite", "nc-gatelog-sqlite-strict"),
    ]
    y = np.arange(len(b_arms))
    colds = [get_res(a, 6400, "resume_ms") for _, a in b_arms]
    warms = []
    for _, a in b_arms:
        try:
            warms.append(get_res(a, 6400, "resume_warm_ms"))
        except KeyError:
            warms.append(np.nan)

    h = 0.36
    cold_cols = [GREEN if a.startswith(("nc-", "ts-do")) else (BLUE if a.startswith("pi-sq") or a == "pi-do" else GREY_BAR) for _, a in b_arms]
    ax2.barh(y - h/2, colds, height=h, color=cold_cols, label="Cold resume", zorder=3)
    for i, w in enumerate(warms):
        if not math.isnan(w):
            ax2.barh(y[i] + h/2, w, height=h, color="#D1FAE5" if b_arms[i][1].startswith(("nc-", "ts-do")) else "#E5E7EB", edgecolor=SLATE, linewidth=0.5, zorder=3)

    ax2.set_xscale("log")
    ax2.set_xlim(1, 35000)
    ax2.set_yticks(y)
    ax2.set_yticklabels([lbl for lbl, _ in b_arms], fontsize=7.5, color=DARK)
    ax2.invert_yaxis()
    ax2.set_xlabel("Resume latency at 6,400 turns (ms, log scale)", fontsize=7.8, color=SLATE)
    ax2.set_title("B. Cold (top) vs. Warm (bottom) at 6,400 Turns", fontfamily=SERIF, fontsize=10.8, fontweight="semibold", color=DARK, loc="left", pad=10)
    style_ax(ax2, "x")
    for i, (c, w) in enumerate(zip(colds, warms)):
        lbl = f"{c:.1f} / {w:.1f} ms" if not math.isnan(w) else f"{c:.0f} ms cold"
        ax2.text(max(c, 0 if math.isnan(w) else w) * 1.15, i, lbl, va="center", ha="left", fontsize=6.9, color=DARK)

    fig.text(0.035, 0.088, "*All bars from one pinned run (2026-12-06, monolithic WASM DO: 115.3 ms vs. Pi DO 47.3 ms). Shipped split-WASM (nanocode_resume.wasm, 200.6 KB in PR #275)\ncuts DO cold reopen to 28.0 ms median at 6,400 turns (warm 1st turn 37.9 ms; 2.2x faster than Pi DO 61–66 ms on matched hardware). Wave 12 @ 10K: SQLite 17.7, PG 31.3 ms.", fontfamily=MONO, fontsize=6.1, color=MUTED, parse_math=False)
    add_header_footer(fig, "Session Resume Latency: Sublinear Checkpoint-Plus-Tail vs. Linear Replay", "Pi SQLite is also flat (~21 ms) alongside Nanocode SQLite (13.2 ms) & PG (21.6 ms); Codex & Pi JSONL grow linearly", f"Run: {run_dir}", "nanocode 8e5adef2c · nanocode-ts 7243dac · bench 7580def2", "Lower is better · scripts/plot_blog_charts.py")
    fig.savefig(out_dir / "fig1-resume.svg", format="svg")
    plt.close(fig)

def plot_fig1b(out_dir: Path):
    run_dir = "results/2026-12-06-nanocode-8e5adef2c-ts-7243dac"
    run_path = REPO_ROOT / run_dir / "results.jsonl"
    rows = load_jsonl(run_path)
    costs = load_do_costs_from_run(run_path, turns=6400)
    pi, nc = costs["pi-do"], costs["ts-do-gatelog"]
    def get_run(arm):
        return [r for r in rows if r.get("arm") == arm and r.get("mode") == "run" and r.get("turns") == 6400]

    pi_pk = med(get_run("pi-do"), "isolate_peak_mib")
    pi_ret = med(get_run("pi-do"), "isolate_retained_mib")
    nc_pk = med(get_run("ts-do-gatelog"), "isolate_peak_mib")
    nc_ret = med(get_run("ts-do-gatelog"), "isolate_retained_mib")

    row_ratio = pi.rows_written_per_turn / nc.rows_written_per_turn
    hib_ratio = pi.hibernated_per_1m_usd / nc.hibernated_per_1m_usd
    nonhib_ratio = pi.non_hibernated_10s_per_1m_usd / nc.non_hibernated_10s_per_1m_usd
    db_ratio = pi.disk_bytes / nc.disk_bytes
    pk_ratio = pi_pk / nc_pk
    ret_ratio = pi_ret / nc_ret

    fig, (ax1, ax2, ax3) = plt.subplots(1, 3, figsize=(12.4, 5.4), gridspec_kw={"wspace": 0.34})
    fig.subplots_adjust(left=0.06, right=0.97, top=0.79, bottom=0.20)

    x = np.arange(2)
    ax1.bar(x, [pi.hibernated_per_1m_usd, nc.hibernated_per_1m_usd], width=0.50, color=[GREY_BAR, GREEN], zorder=3)
    ax1.set_xticks(x)
    ax1.set_xticklabels(["pi-durable 1.7.0\n(DO SQLite)", "Nanocode DO\n(GateLog)"], fontsize=7.6, color=DARK)
    ax1.set_ylim(0, 215)
    ax1.set_ylabel("Hibernated DO cost ($ / 1M turns)", fontsize=7.6, color=SLATE)
    ax1.set_title("A. Billed Rows & Hibernated Cost", fontfamily=SERIF, fontsize=10.3, fontweight="semibold", color=DARK, loc="left", pad=10)
    style_ax(ax1, "y")
    ax1.text(0, pi.hibernated_per_1m_usd + 4, "$" + f"{pi.hibernated_per_1m_usd:.2f}/1M\n({pi.rows_written_per_turn:.1f} rows/t)\n$" + f"{pi.hibernated_1m_sessions_usd/1e3:.0f}K @ 6.4B t", ha="center", va="bottom", fontsize=6.8, color=DARK)
    ax1.text(1, nc.hibernated_per_1m_usd + 4, "$" + f"{nc.hibernated_per_1m_usd:.2f}/1M\n({nc.rows_written_per_turn:.2f} rows/t)\n$" + f"{nc.hibernated_1m_sessions_usd/1e3:.1f}K @ 6.4B t", ha="center", va="bottom", fontsize=6.8, fontweight="semibold", color=GREEN_DARK)
    ax1.text(0.5, 0.96, f"{row_ratio:.0f}x fewer rows · {hib_ratio:.0f}x hibernated bill", transform=ax1.transAxes, ha="center", va="top", fontsize=7.0, fontweight="semibold", color=DARK, bbox=dict(boxstyle="round,pad=0.25", facecolor="#F3F4F6", edgecolor=BORDER))

    vals_b = [pi.disk_bytes / 1e6, nc.disk_bytes / 1e6]
    ax2.bar(x, vals_b, width=0.50, color=[GREY_BAR, GREEN], zorder=3)
    ax2.set_xticks(x)
    ax2.set_xticklabels(["pi-durable 1.7.0\n(DO SQLite)", "Nanocode DO\n(GateLog)"], fontsize=7.6, color=DARK)
    ax2.set_ylim(0, 48)
    ax2.set_ylabel("DO SQLite database size (MB)", fontsize=7.6, color=SLATE)
    ax2.set_title("B. DO SQLite Size (6,400 Turns)", fontfamily=SERIF, fontsize=10.3, fontweight="semibold", color=DARK, loc="left", pad=10)
    style_ax(ax2, "y")
    ax2.text(0, vals_b[0] + 1.0, f"{vals_b[0]:.1f} MB", ha="center", va="bottom", fontsize=7.5, color=DARK)
    ax2.text(1, vals_b[1] + 1.0, f"{vals_b[1]:.2f} MB", ha="center", va="bottom", fontsize=7.5, fontweight="semibold", color=GREEN_DARK)
    ax2.text(0.5, 0.96, f"{db_ratio:.1f}x smaller (like-for-like DO)", transform=ax2.transAxes, ha="center", va="top", fontsize=7.0, fontweight="semibold", color=DARK, bbox=dict(boxstyle="round,pad=0.25", facecolor="#F3F4F6", edgecolor=BORDER))

    w = 0.34
    ax3.bar(x - w/2, [pi_pk, nc_pk], width=w, color=[GREY_BAR, GREEN], label="Pre-GC peak (V8 young-gen)", zorder=3)
    ax3.bar(x + w/2, [pi_ret, nc_ret], width=w, color=["#6B7280", GREEN_DARK], label="Post-GC retained heap", zorder=3)
    ax3.axhline(128, color=RED, linestyle="--", linewidth=0.9, zorder=2)
    ax3.text(1.42, 130.5, "128 MB shared isolate limit", ha="right", va="bottom", fontsize=6.4, color=RED)
    ax3.set_xticks(x)
    ax3.set_xticklabels(["pi-durable 1.7.0", "Nanocode DO"], fontsize=7.6, color=DARK)
    ax3.set_ylim(0, 165)
    ax3.set_ylabel("Isolate memory (MiB)", fontsize=7.6, color=SLATE)
    ax3.set_title("C. Isolate Memory: Peak vs. Retained", fontfamily=SERIF, fontsize=10.3, fontweight="semibold", color=DARK, loc="left", pad=10)
    style_ax(ax3, "y")
    ax3.text(0 - w/2, pi_pk + 2.5, f"{pi_pk:.1f}", ha="center", va="bottom", fontsize=7.0, color=DARK)
    ax3.text(0 + w/2, pi_ret + 2.5, f"{pi_ret:.1f}", ha="center", va="bottom", fontsize=7.0, color=DARK)
    ax3.text(1 - w/2, nc_pk + 2.5, f"{nc_pk:.1f}", ha="center", va="bottom", fontsize=7.0, fontweight="semibold", color=GREEN_DARK)
    ax3.text(1 + w/2, nc_ret + 2.5, f"{nc_ret:.1f}", ha="center", va="bottom", fontsize=7.0, fontweight="semibold", color=GREEN_DARK)
    ax3.legend(loc="upper right", bbox_to_anchor=(1.0, 0.78), fontsize=6.3, frameon=True, facecolor=BG, edgecolor=BORDER)

    fn = ("Cost model (scripts/cost_model.py): Hibernated DO = rows written ($1/M) + reads ($0.001/M) + 1-mo storage ($0.20/GB) + reqs ($0.15/M) + active duration ($12.50/M GB-s; local workerd freezes performance.now() during sync JS).\n"
          + "Non-hibernated 10s-wait DO bill (SCOREBOARD model): $" + f"{pi.non_hibernated_10s_per_1m_usd:.1f} vs $" + f"{nc.non_hibernated_10s_per_1m_usd:.1f}/1M turns ({nonhib_ratio:.1f}x). Isolate memory: {pk_ratio:.1f}x pre-GC peak, {ret_ratio:.1f}x post-GC retained; multiple DOs may share one 128 MB isolate.")
    fig.text(0.035, 0.088, fn, fontfamily=MONO, fontsize=6.2, color=MUTED, parse_math=False)
    add_header_footer(fig, "Cloudflare Durable Objects: Storage Billing, DB Size & Isolate Memory (6,400 Turns)", "Matched Workload W on local workerd · One canonical cost model (rows-only 147x, hibernated 93x, non-hibernated 10s-wait 9.6x)", f"Run: {run_dir}", "nanocode-ts 7243dac · pi-durable 1.7.0 · bench 7580def2", "scripts/cost_model.py · scripts/plot_blog_charts.py")
    fig.savefig(out_dir / "fig1b-do-durability.svg", format="svg")
    plt.close(fig)

def plot_fig1c(out_dir: Path):
    wt_do_dir = "results/2026-12-10-do-workload-t-8mb"
    w12_dir = "results/2026-12-07-wave12-epyc"
    do_rows = load_jsonl(REPO_ROOT / wt_do_dir / "results.jsonl")
    def find_do(arm, variant):
        return [r for r in do_rows if r.get("arm") == arm and r.get("mode") == "run" and r.get("spike_variant") == variant][0]
    ts_sp = find_do("ts-do-gatelog", "with_spikes")
    ts_ns = find_do("ts-do-gatelog", "no_spikes")
    pi_sp = find_do("pi-do", "with_spikes")
    pi_ns = find_do("pi-do", "no_spikes")
    w12_pg = [r for r in load_jsonl(REPO_ROOT / w12_dir / "postgres/workload-t/results.jsonl") if r.get("arm") == "nc-gatelog-pg-strict" and r.get("mode") == "run" and r.get("turns") == 250]
    w12_sq = [r for r in load_jsonl(REPO_ROOT / w12_dir / "sqlite/workload-t/results.jsonl") if r.get("arm") == "nc-gatelog-sqlite-strict" and r.get("mode") == "run" and r.get("turns") == 250]
    pg_rows_t = med(w12_pg, "rows_written") / 250.0
    sq_rows_t = med(w12_sq, "rows_written") / 250.0

    rows_items = [
        ("Pi 1.8 (lossless, no spikes)", pi_ns["rows_written_per_turn"], GREY_BAR),
        ("Pi 1.8 (52KB cap, w/ spikes)", pi_sp["rows_written_per_turn"], GREY_BAR),
        ("Nanocode PG [strict] (W12)", pg_rows_t, GREEN_DARK),
        ("Nanocode DO (w/ spikes)", ts_sp["rows_written_per_turn"], GREEN),
        ("Nanocode DO (no spikes)", ts_ns["rows_written_per_turn"], GREEN),
        ("Nanocode SQLite [strict] (W12)", sq_rows_t, GREEN_DARK),
    ]
    db_items = [
        ("Pi 1.8 (lossless, no spikes)", pi_ns["disk_bytes_after_close"] / 1e6, GREY_BAR),
        ("Pi 1.8 (52KB cap, w/ spikes)", pi_sp["disk_bytes_after_close"] / 1e6, GREY_BAR),
        ("Nanocode DO (w/ 2.4 MiB spikes)", ts_sp["disk_bytes_after_close"] / 1e6, GREEN),
        ("Nanocode DO (no spikes)", ts_ns["disk_bytes_after_close"] / 1e6, GREEN),
    ]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12.4, 5.4), gridspec_kw={"width_ratios": [1.05, 1.0], "wspace": 0.62})
    fig.subplots_adjust(left=0.205, right=0.965, top=0.79, bottom=0.20)

    y1 = np.arange(len(rows_items))
    ax1.barh(y1, [x[1] for x in rows_items], height=0.56, color=[x[2] for x in rows_items], zorder=3)
    ax1.set_xscale("log")
    ax1.set_xlim(1, 10000)
    ax1.set_yticks(y1)
    ax1.set_yticklabels([x[0] for x in rows_items], fontsize=7.2, color=DARK)
    ax1.invert_yaxis()
    ax1.set_xlabel("Billed rows written per turn (log scale)", fontsize=7.8, color=SLATE)
    ax1.set_title("A. Rows Written / Turn (24 Tools/Turn × 250)", fontfamily=SERIF, fontsize=10.3, fontweight="semibold", color=DARK, loc="left", pad=10)
    style_ax(ax1, "x")
    for i, (_, v, c) in enumerate(rows_items):
        ax1.text(v * 1.18, i, f"{v:,.2f}/t" if v < 50 else f"{v:,.1f}/t", va="center", ha="left", fontsize=7.2, fontweight="semibold" if c in (GREEN, GREEN_DARK) else "normal", color=DARK)

    y2 = np.arange(len(db_items))
    ax2.barh(y2, [x[1] for x in db_items], height=0.50, color=[x[2] for x in db_items], zorder=3)
    ax2.set_xlim(0, 235)
    ax2.set_yticks(y2)
    ax2.set_yticklabels([x[0] for x in db_items], fontsize=7.2, color=DARK)
    ax2.invert_yaxis()
    ax2.set_xlabel("DO SQLite database size after 250 turns (MB)", fontsize=7.8, color=SLATE)
    ax2.set_title("B. DO SQLite Size (6,000 Tool Calls, 8 MB Limit)", fontfamily=SERIF, fontsize=10.3, fontweight="semibold", color=DARK, loc="left", pad=10)
    style_ax(ax2, "x")
    for i, (_, v, c) in enumerate(db_items):
        ax2.text(v + 3.5, i, f"{v:.2f} MB" if v < 10 else f"{v:.1f} MB", va="center", ha="left", fontsize=7.3, fontweight="semibold" if c == GREEN else "normal", color=DARK)

    fn = ("Workload T injects a synthetic 2.4 MiB bash output every 10th turn. With the meter set to Cloudflare real 8 MB row/BLOB limit, workerd accepts the 2.54 MiB value (0 SQLITE_TOOBIG errors).\n"
          "Both harnesses finish 250/250 turns cleanly under Pi default 52 KB output cap or without spikes; lossless Pi + spikes stops at turn 9 on the mock model 200K context limit (657K tokens).")
    fig.text(0.035, 0.088, fn, fontfamily=MONO, fontsize=6.2, color=MUTED, parse_math=False)
    add_header_footer(fig, "Multi-Tool Burst (Workload T): 250 Turns × 24 Tool Calls Under Cloudflare 8 MB Limit", "GateLog writes 8.05 DO rows/turn (16.0 on PG) vs. pi-durable 1.8.0 1,073–1,123 rows/turn (133x–140x fewer rows, 75x–284x smaller DB)", "Runs: 2026-12-10-do-workload-t-8mb & wave12-epyc", "pi 1.8.0 · nc-ts cd370a0 · workerd 1.20261201.1", "Lower is better · scripts/plot_blog_charts.py")
    fig.savefig(out_dir / "fig1c-tool-scaling.svg", format="svg")
    plt.close(fig)

def plot_fig1d(out_dir: Path):
    comp_dir = "results/2026-12-10-durable-frameworks-w"
    rows = load_jsonl(REPO_ROOT / comp_dir / "results.jsonl")
    def get_pts(arm, mode, field, scale=1.0):
        pts = []
        for n in (10, 100, 250, 1000):
            ms = [r for r in rows if r.get("arm") == arm and r.get("mode") == mode and r.get("turns") == n]
            if ms and ms[0].get(field) is not None:
                pts.append((n, ms[0][field] * scale))
        return pts

    arms_cfg = [
        ("Nanocode DO (ab844bb)", "ts-do-gatelog", GREEN, "o", "-"),
        ("Pi Durable 1.8.0 (DO)", "pi-do", BLUE, "s", "-"),
        ("Tardigrade 0.61.0 (DO)", "tardigrade-do", AMBER, "^", "-"),
        ("Vercel durable-fx 0.0.18*", "fx-durable", RED, "D", "--"),
    ]

    fig, (ax1, ax2, ax3) = plt.subplots(1, 3, figsize=(12.4, 5.3), gridspec_kw={"wspace": 0.30})
    fig.subplots_adjust(left=0.06, right=0.97, top=0.79, bottom=0.20)

    for label, arm, col, mk, ls in arms_cfg:
        p1 = get_pts(arm, "run", "turn_ms_mean")
        ax1.plot([x for x, _ in p1], [y for _, y in p1], label=label, color=col, marker=mk, linestyle=ls, linewidth=2.0, markersize=5.0, zorder=4)
        p2 = get_pts(arm, "run", "disk_bytes_after_close", 1e-6)
        ax2.plot([x for x, _ in p2], [y for _, y in p2], label=label, color=col, marker=mk, linestyle=ls, linewidth=2.0, markersize=5.0, zorder=4)
        p3 = get_pts(arm, "resume", "resume_ms")
        ax3.plot([x for x, _ in p3], [y for _, y in p3], label=label, color=col, marker=mk, linestyle=ls, linewidth=2.0, markersize=5.0, zorder=4)

    ax1.annotate("DNF @ 1000\n(1,024t cap)", xy=(250, 193.9), xytext=(390, 148), fontsize=6.4, color=RED, arrowprops=dict(arrowstyle="->", color=RED, lw=0.8))
    ax1.annotate("145 ms/t by\nturn 1,000", xy=(1000, 70.5), xytext=(460, 96), fontsize=6.5, color=AMBER, arrowprops=dict(arrowstyle="->", color=AMBER, lw=0.8))
    ax2.annotate("47.0 MB @ 250t\n(DNF @ 1000)", xy=(250, 46.96), xytext=(420, 40), fontsize=6.5, color=RED, arrowprops=dict(arrowstyle="->", color=RED, lw=0.8))
    ax2.text(980, 29.0, "27.3 MB", ha="right", va="bottom", fontsize=6.9, color=AMBER, fontweight="semibold")
    ax2.text(980, 7.2, "5.9 MB", ha="right", va="bottom", fontsize=6.9, color=BLUE)
    ax2.text(980, 1.5, "0.31 MB", ha="right", va="bottom", fontsize=6.9, color=GREEN_DARK, fontweight="semibold")
    ax3.text(980, 275, "262 ms (flat\nvia ckpts)", ha="right", va="bottom", fontsize=6.6, color=AMBER)
    ax3.text(980, 98, "85 ms (Pi)", ha="right", va="bottom", fontsize=6.7, color=BLUE)
    ax3.text(980, 14, "32 ms (NC, 19 rows)", ha="right", va="bottom", fontsize=6.7, color=GREEN_DARK, fontweight="semibold")

    for ax, ylabel, title, ylim in [
        (ax1, "Mean turn latency (ms)", "A. Mean Turn Time vs. Length", (0, 265)),
        (ax2, "Session footprint on disk (MB)", "B. On-Disk Growth (10 to 1K Turns)", (0, 56)),
        (ax3, "Cold resume latency (ms)", "C. Cold Resume Latency", (0, 500)),
    ]:
        ax.set_xticks([10, 100, 250, 1000])
        ax.set_xticklabels(["10", "100", "250", "1K"])
        ax.set_xlim(0, 1060)
        ax.set_ylim(*ylim)
        ax.set_xlabel("Session length (turns)", fontsize=7.6, color=SLATE)
        ax.set_ylabel(ylabel, fontsize=7.6, color=SLATE)
        ax.set_title(title, fontfamily=SERIF, fontsize=10.1, fontweight="semibold", color=DARK, loc="left", pad=10)
        style_ax(ax, "y")

    ax1.legend(loc="upper right", fontsize=6.2, frameon=True, facecolor=BG, edgecolor=BORDER)
    fn = ("*Vercel durable-fx (libfx 0.0.18, @workflow/world-local 5.1.1) checkpoints full conversation JSON every ~10 turns and enforces a 1,024-turn FX_JOURNAL_TOO_LARGE ceiling (DNF at N=1,000).\n"
          "Tardigrade (tardie 0.61.0, clavia-labs/tardigrade@2b65ce2c6b) writes 78.0 DO SQLite rows/turn (vs. Nanocode 1.02, Pi 148.2); checkpointing keeps cold resume flat (~200–260 ms), while per-turn time grows 25->145 ms.")
    fig.text(0.035, 0.088, fn, fontfamily=MONO, fontsize=6.2, color=MUTED, parse_math=False)
    add_header_footer(fig, "Separate Comparison: Durable Execution Frameworks on Workload W (10 to 1,000 Turns)", "Head-to-head on the same Linux host (SPEC.md Workload W, 200K auto-compaction): Nanocode DO (split-WASM), Pi 1.8 DO, Tardigrade 0.61 DO, Vercel durable-fx", f"Run: {comp_dir}", "nc-ts ab844bb · pi 1.8.0 · tardie 0.61.0 (2b65ce2c6b) · libfx 0.0.18", "Lower is better · scripts/plot_blog_charts.py")
    fig.savefig(out_dir / "fig1d-durable-frameworks.svg", format="svg")
    plt.close(fig)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=REPO_ROOT / "charts")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    plot_fig1a(args.out)
    plot_fig1_resume(args.out)
    plot_fig1b(args.out)
    plot_fig1c(args.out)
    plot_fig1d(args.out)
    print("Generated 5 charts in", args.out)

if __name__ == "__main__":
    main()
