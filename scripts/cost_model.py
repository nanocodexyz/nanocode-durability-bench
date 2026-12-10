#!/usr/bin/env python3
"""Canonical Cloudflare Durable Objects cost model for Nanocode durability benchmarks.

Published Cloudflare Durable Objects SQLite pricing (developers.cloudflare.com/durable-objects/platform/pricing,
checked 2026-12-10):
  - Rows written: $1.00 per 1M rows (as counted by workerd's rowsWritten counter)
  - Rows read:    $0.001 per 1M rows
  - Storage:      $0.20 per GB-month
  - Requests:     $0.15 per 1M requests
  - Duration:     $12.50 per 1M GB-s (128 MB minimum = 0.125 GB -> $1.5625 per 1M active seconds)

Two duration regimes are exposed so readers can compare both:
  1. Hibernated DO (default for WebSocket/hibernated agents): DO sleeps during LLM API waits and is
     billed only for active turn execution + cold resume. Note: local workerd freezes performance.now()
     during synchronous JS execution, so measured active turn duration is a lower bound.
  2. Non-hibernated DO (SCOREBOARD.md reference): DO stays awake across a 10 s LLM API wait per turn,
     adding a shared $15.625 / 1M turns duration floor to every harness.
"""
from __future__ import annotations
import json
import statistics
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Dict, Any

PRICE_ROW_WRITE_PER_M = 1.00
PRICE_ROW_READ_PER_M = 0.001
PRICE_STORAGE_PER_GB_MONTH = 0.20
PRICE_REQ_PER_M = 0.15
PRICE_DURATION_PER_M_GB_S = 12.50
DO_MIN_MEM_GB = 0.125
PRICE_DURATION_PER_M_SEC = PRICE_DURATION_PER_M_GB_S * DO_MIN_MEM_GB  # $1.5625 / 1M active s
NON_HIBERNATED_WAIT_SEC = 10.0


@dataclass(frozen=True)
class DoCostBreakdown:
    arm: str
    turns: int
    rows_written_per_turn: float
    rows_read_run_per_turn: float
    resume_rows_read: float
    disk_bytes: float
    turn_ms_mean: float
    resume_ms: float
    writes_usd: float
    reads_usd: float
    storage_usd: float
    requests_usd: float
    active_duration_usd: float
    wait_duration_usd: float
    rows_only_per_1m_usd: float
    hibernated_per_1m_usd: float
    non_hibernated_10s_per_1m_usd: float
    hibernated_1m_sessions_usd: float


def compute_do_cost(
    arm: str,
    turns: int,
    rows_written_per_turn: float,
    rows_read_run_per_turn: float,
    resume_rows_read: float,
    disk_bytes: float,
    turn_ms_mean: float,
    resume_ms: float,
) -> DoCostBreakdown:
    writes_usd = rows_written_per_turn * PRICE_ROW_WRITE_PER_M
    reads_usd = (rows_read_run_per_turn + resume_rows_read) * PRICE_ROW_READ_PER_M
    disk_gb = disk_bytes / 1e9
    storage_usd = (disk_gb * PRICE_STORAGE_PER_GB_MONTH) * (1_000_000.0 / turns)
    requests_usd = 1.0 * PRICE_REQ_PER_M
    active_sec = (turn_ms_mean + resume_ms) / 1000.0
    active_duration_usd = active_sec * PRICE_DURATION_PER_M_SEC
    wait_duration_usd = NON_HIBERNATED_WAIT_SEC * PRICE_DURATION_PER_M_SEC

    rows_only = writes_usd
    hibernated = writes_usd + reads_usd + storage_usd + requests_usd + active_duration_usd
    non_hibernated = hibernated + wait_duration_usd
    hibernated_1m_sessions = hibernated * float(turns)

    return DoCostBreakdown(
        arm=arm,
        turns=turns,
        rows_written_per_turn=rows_written_per_turn,
        rows_read_run_per_turn=rows_read_run_per_turn,
        resume_rows_read=resume_rows_read,
        disk_bytes=disk_bytes,
        turn_ms_mean=turn_ms_mean,
        resume_ms=resume_ms,
        writes_usd=writes_usd,
        reads_usd=reads_usd,
        storage_usd=storage_usd,
        requests_usd=requests_usd,
        active_duration_usd=active_duration_usd,
        wait_duration_usd=wait_duration_usd,
        rows_only_per_1m_usd=rows_only,
        hibernated_per_1m_usd=hibernated,
        non_hibernated_10s_per_1m_usd=non_hibernated,
        hibernated_1m_sessions_usd=hibernated_1m_sessions,
    )


def load_do_costs_from_run(results_jsonl: Path, turns: int = 6400) -> Dict[str, DoCostBreakdown]:
    rows = [json.loads(line) for line in results_jsonl.read_text().splitlines() if line.strip()]

    def med(items, key):
        vals = [r[key] for r in items if r.get(key) is not None]
        if not vals:
            raise KeyError(f"missing {key}")
        return float(statistics.median(vals))

    out: Dict[str, DoCostBreakdown] = {}
    for arm in ("pi-do", "ts-do-gatelog"):
        runs = [r for r in rows if r.get("arm") == arm and r.get("mode") == "run" and r.get("turns") == turns]
        res = [r for r in rows if r.get("arm") == arm and r.get("mode") == "resume" and r.get("turns") == turns]
        if not runs or not res:
            continue
        out[arm] = compute_do_cost(
            arm=arm,
            turns=turns,
            rows_written_per_turn=med(runs, "rows_written") / turns,
            rows_read_run_per_turn=med(runs, "rows_read") / turns,
            resume_rows_read=med(res, "resume_rows_read"),
            disk_bytes=med(runs, "disk_bytes_after_close"),
            turn_ms_mean=med(runs, "turn_ms_mean"),
            resume_ms=med(res, "resume_ms"),
        )
    return out


if __name__ == "__main__":
    default_run = Path(__file__).resolve().parent.parent / "results" / "2026-12-06-nanocode-8e5adef2c-ts-7243dac" / "results.jsonl"
    costs = load_do_costs_from_run(default_run, turns=6400)
    pi, nc = costs["pi-do"], costs["ts-do-gatelog"]
    summary: Dict[str, Any] = {
        "run": str(default_run.parent.name),
        "pi_do": asdict(pi),
        "ts_do_gatelog": asdict(nc),
        "ratios": {
            "rows_written": round(pi.rows_written_per_turn / nc.rows_written_per_turn, 2),
            "hibernated_full_bill": round(pi.hibernated_per_1m_usd / nc.hibernated_per_1m_usd, 2),
            "non_hibernated_10s_bill": round(pi.non_hibernated_10s_per_1m_usd / nc.non_hibernated_10s_per_1m_usd, 2),
            "disk_size": round(pi.disk_bytes / nc.disk_bytes, 2),
        },
    }
    print(json.dumps(summary, indent=2))
