#!/usr/bin/env python3
"""Multi-dimensional regression gate for nanocode-durability-bench.

Compares a candidate results.jsonl (or wave directory) against a baseline matched-silicon
wave across ALL dimensions simultaneously:
  - turn_ms_p50
  - turn_ms_mean
  - disk_bytes_after_close
  - durable_log_bytes_per_turn
  - rows_written_per_turn
  - resume_ms (cold)
  - resume_warm_ms
  - resume_read_bytes
  - peak_mem (isolate_peak_mib for DO arms, peak_rss_mb otherwise)
  - dnf count (0 allowed; ANY DNF or correctness violation is an unwaivable hard FAIL)

Exit code: 0 on PASS, 1 on FAIL, 2 on usage/input error.
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import statistics
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any


METRICS: tuple[tuple[str, str, str], ...] = (
    ("turn_ms_p50", "run", "ms"),
    ("turn_ms_mean", "run", "ms"),
    ("disk_bytes_after_close", "run", "bytes"),
    ("durable_log_bytes_per_turn", "run", "bytes/t"),
    ("rows_written_per_turn", "run", "rows/t"),
    ("resume_ms", "resume", "ms"),
    ("resume_warm_ms", "resume", "ms"),
    ("resume_read_bytes", "resume", "bytes"),
    ("peak_mem", "run", "mem"),
)

DEFAULT_MIN_ABS: dict[str, float] = {
    "turn_ms_p50": 0.05,
    "turn_ms_mean": 0.05,
    "disk_bytes_after_close": 4096.0,
    "durable_log_bytes_per_turn": 32.0,
    "rows_written_per_turn": 0.05,
    "resume_ms": 0.25,
    "resume_warm_ms": 0.25,
    "resume_read_bytes": 4096.0,
    "peak_mem": 0.5,
}


def norm_workload(w: Any) -> str:
    if not w:
        return "W"
    s = str(w)
    if s in ("w", "W"):
        return "W"
    if s in ("w-compact", "W-compact", "compact"):
        return "compact"
    if s in ("h", "H"):
        return "H"
    if s in ("t", "T"):
        return "T"
    if s in ("f", "F"):
        return "F"
    return s


def is_num(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def med(vals: list[Any]) -> float | None:
    nums = [float(v) for v in vals if is_num(v)]
    return statistics.median(nums) if nums else None


def is_do_arm(arm: str, row: dict[str, Any]) -> bool:
    backend = str(row.get("backend", ""))
    return backend == "do" or (backend == "memory" and "-do-" in arm)


def extract_durable_log_bytes(row: dict[str, Any]) -> tuple[float | None, str | None]:
    """Return (bytes_per_turn, schema_tag) matching scoreboard.py log_bytes() semantics."""
    backend = str(row.get("backend", ""))
    turns = row.get("turns")
    if not is_num(turns) or float(turns) <= 0:
        return None, None
    n = float(turns)

    log_wb = row.get("log_write_bytes")
    if is_num(log_wb):
        if "postgres" in backend:
            wal = row.get("wal_bytes") if is_num(row.get("wal_bytes")) else row.get("write_bytes")
            if not is_num(wal):
                return None, None
            return (float(wal) + float(log_wb)) / n, "log_write_bytes"
        return float(log_wb) / n, "log_write_bytes"

    if "postgres" in backend:
        wal = row.get("wal_bytes") if is_num(row.get("wal_bytes")) else row.get("write_bytes")
        if is_num(wal):
            return float(wal) / n, "write_bytes_legacy"
        return None, None
    wb = row.get("write_bytes")
    if is_num(wb):
        return float(wb) / n, "write_bytes_legacy"
    return None, None


def extract_rows_per_turn(row: dict[str, Any]) -> float | None:
    if is_num(row.get("rows_written_per_turn")):
        return float(row["rows_written_per_turn"])
    rw = row.get("rows_written")
    turns = row.get("turns")
    if is_num(rw) and is_num(turns) and float(turns) > 0:
        return float(rw) / float(turns)
    return None


def extract_peak_mem(arm: str, row: dict[str, Any]) -> float | None:
    if is_do_arm(arm, row):
        v = row.get("isolate_peak_mib")
        return float(v) if is_num(v) else None
    v = row.get("peak_rss_mb")
    return float(v) if is_num(v) else None


def expand_inputs(paths: list[str]) -> list[str]:
    files: list[str] = []
    for raw in paths:
        p = raw.partition("#")[0]
        if os.path.isdir(p):
            found = sorted(glob.glob(os.path.join(p, "**", "*.jsonl"), recursive=True))
            if not found:
                raise FileNotFoundError(f"no .jsonl files found under directory: {p}")
            files.extend(found)
        elif os.path.isfile(p):
            files.append(p)
        else:
            raise FileNotFoundError(f"path not found: {p}")
    return files


def load_rows(paths: list[str]) -> tuple[list[dict[str, Any]], set[str]]:
    files = expand_inputs(paths)
    rows: list[dict[str, Any]] = []
    cpus: set[str] = set()
    for path in files:
        with open(path, encoding="utf-8") as fh:
            for lineno, line in enumerate(fh, 1):
                s = line.strip()
                if not s:
                    continue
                try:
                    obj = json.loads(s)
                except json.JSONDecodeError as exc:
                    raise ValueError(f"{path}:{lineno}: invalid JSON: {exc}") from exc
                obj["_src"] = path
                obj["_workload"] = norm_workload(obj.get("workload"))
                host = obj.get("host")
                if isinstance(host, dict) and host.get("cpu"):
                    cpus.add(str(host["cpu"]))
                rows.append(obj)
    return rows, cpus


def fmt_val(metric: str, v: float | None, is_do: bool = False) -> str:
    if v is None:
        return "—"
    if metric in ("disk_bytes_after_close", "resume_read_bytes"):
        if abs(v) >= 1_048_576:
            return f"{v / 1_048_576:.2f} MB"
        if abs(v) >= 1024:
            return f"{v / 1024:.1f} KB"
        return f"{v:.0f} B"
    if metric == "durable_log_bytes_per_turn":
        if abs(v) >= 1024:
            return f"{v / 1024:.2f} KB/t"
        return f"{v:.0f} B/t"
    if metric in ("turn_ms_p50", "turn_ms_mean", "resume_ms", "resume_warm_ms"):
        if abs(v) >= 100:
            return f"{v:.1f} ms"
        if abs(v) >= 10:
            return f"{v:.2f} ms"
        return f"{v:.3f} ms"
    if metric == "rows_written_per_turn":
        return f"{v:.2f}"
    if metric == "peak_mem":
        unit = "MiB" if is_do else "MB"
        return f"{v:.2f} {unit}"
    return f"{v:.3f}"


@dataclass
class Waiver:
    arm: str
    workload: str
    turns: str
    metric: str
    reason: str

    def matches(self, arm: str, workload: str, turns: int, metric: str) -> bool:
        return (
            (self.arm in ("*", arm))
            and (self.workload in ("*", workload))
            and (self.turns in ("*", str(turns)))
            and (self.metric in ("*", metric))
        )


def parse_waiver_spec(spec: str) -> Waiver:
    if "=" not in spec:
        raise ValueError(
            f"waiver '{spec}' must include an explicit '=justification' "
            "(format: arm:workload:turns:metric=justification)"
        )
    key, reason = spec.split("=", 1)
    reason = reason.strip()
    if not reason:
        raise ValueError(f"waiver '{spec}' has an empty justification")
    parts = key.split(":")
    if len(parts) != 4:
        raise ValueError(
            f"waiver '{spec}' key must have 4 colon-separated parts: arm:workload:turns:metric"
        )
    return Waiver(
        parts[0],
        norm_workload(parts[1]) if parts[1] != "*" else "*",
        parts[2],
        parts[3],
        reason,
    )


def load_waivers(cli_waivers: list[str], waivers_file: str | None) -> list[Waiver]:
    out: list[Waiver] = [parse_waiver_spec(w) for w in cli_waivers]
    if waivers_file:
        with open(waivers_file, encoding="utf-8") as fh:
            data = json.load(fh)
        entries = data if isinstance(data, list) else data.get("waivers", [])
        for entry in entries:
            reason = str(entry.get("reason") or entry.get("justification") or "").strip()
            if not reason:
                raise ValueError(f"waiver entry in {waivers_file} missing non-empty justification: {entry}")
            wl = str(entry.get("workload", "*"))
            out.append(
                Waiver(
                    arm=str(entry.get("arm", "*")),
                    workload=norm_workload(wl) if wl != "*" else "*",
                    turns=str(entry.get("turns", "*")),
                    metric=str(entry.get("metric", "*")),
                    reason=reason,
                )
            )
    return out


@dataclass
class CheckRow:
    arm: str
    workload: str
    turns: int
    metric: str
    is_do: bool
    baseline: float | None
    candidate: float | None
    delta_pct: float | None
    threshold_pct: float
    status: str  # PASS, FAIL, WAIVED, SKIP
    note: str = ""


@dataclass
class HardFailure:
    kind: str  # DNF, OOM_128MIB, INVARIANT
    arm: str
    workload: str
    mode: str
    turns: int
    detail: str
    source: str


@dataclass
class GateReport:
    baseline_cpus: list[str]
    candidate_cpus: list[str]
    silicon_matched: bool
    hard_failures: list[HardFailure] = field(default_factory=list)
    baseline_dnf_count: int = 0
    candidate_dnf_count: int = 0
    checks: list[CheckRow] = field(default_factory=list)
    threshold_pct: float = 10.0

    @property
    def failed_checks(self) -> list[CheckRow]:
        return [c for c in self.checks if c.status == "FAIL"]

    @property
    def waived_checks(self) -> list[CheckRow]:
        return [c for c in self.checks if c.status == "WAIVED"]

    @property
    def passed_checks(self) -> list[CheckRow]:
        return [c for c in self.checks if c.status == "PASS"]

    @property
    def skipped_checks(self) -> list[CheckRow]:
        return [c for c in self.checks if c.status == "SKIP"]

    @property
    def passed(self) -> bool:
        return len(self.hard_failures) == 0 and len(self.failed_checks) == 0


def index_cells(rows: list[dict[str, Any]]) -> dict[tuple[str, str, int, str], list[dict[str, Any]]]:
    cells: dict[tuple[str, str, int, str], list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        arm = r.get("arm")
        mode = r.get("mode")
        turns = r.get("turns")
        wl = r["_workload"]
        if not arm or not mode or not is_num(turns):
            continue
        cells[(str(arm), str(wl), int(turns), str(mode))].append(r)
    return cells


def check_hard_failures(
    rows: list[dict[str, Any]],
    arms_filter: set[str] | None,
    workloads_filter: set[str] | None,
    turns_filter: set[int] | None,
) -> tuple[list[HardFailure], int]:
    failures: list[HardFailure] = []
    dnf_count = 0
    for r in rows:
        arm = str(r.get("arm", "?"))
        wl = str(r["_workload"])
        mode = str(r.get("mode", "?"))
        turns = int(r["turns"]) if is_num(r.get("turns")) else -1
        if arms_filter and arm not in arms_filter:
            continue
        if workloads_filter and wl not in workloads_filter:
            continue
        if turns_filter and mode not in ("crash", "idle", "start") and turns not in turns_filter:
            continue
        src = str(r.get("_src", ""))
        if r.get("dnf"):
            dnf_count += 1
            reason = str(r.get("dnf_reason") or r.get("reason") or "dnf")
            stderr = str(r.get("stderr_tail") or "").strip().splitlines()
            tail = stderr[0][:160] if stderr else ""
            detail = f"{reason}: {tail}" if tail else reason
            failures.append(HardFailure("DNF", arm, wl, mode, turns, detail, src))
            continue
        if r.get("isolate_limit_exceeded"):
            peak = r.get("isolate_peak_mib")
            failures.append(
                HardFailure(
                    "OOM_128MIB",
                    arm,
                    wl,
                    mode,
                    turns,
                    f"isolate_limit_exceeded=true (peak={peak} MiB)",
                    src,
                )
            )
        if is_num(r.get("do_2mib_violations")) and float(r["do_2mib_violations"]) > 0:
            failures.append(
                HardFailure(
                    "INVARIANT",
                    arm,
                    wl,
                    mode,
                    turns,
                    f"do_2mib_violations={r['do_2mib_violations']}",
                    src,
                )
            )
        for dup_key in (
            "duplicate_external_executions",
            "duplicate_side_effects",
            "duplicate_side_effects_on_reopen",
            "duplicate_side_effects_on_retry",
            "missing_tool_calls",
        ):
            if is_num(r.get(dup_key)) and float(r[dup_key]) > 0:
                failures.append(
                    HardFailure("INVARIANT", arm, wl, mode, turns, f"{dup_key}={r[dup_key]}", src)
                )
        for bool_key in ("strict_idempotency_pass", "zero_corrupt_sessions", "state_parity"):
            if bool_key in r and r[bool_key] is False:
                failures.append(
                    HardFailure("INVARIANT", arm, wl, mode, turns, f"{bool_key}=false", src)
                )
    return failures, dnf_count


def aggregate_metric(
    arm: str, metric: str, rows: list[dict[str, Any]]
) -> tuple[float | None, str | None]:
    ok_rows = [r for r in rows if not r.get("dnf")]
    if not ok_rows:
        return None, None
    if metric == "durable_log_bytes_per_turn":
        vals: list[float] = []
        tags: set[str] = set()
        for r in ok_rows:
            v, tag = extract_durable_log_bytes(r)
            if v is not None and tag is not None:
                vals.append(v)
                tags.add(tag)
        if not vals:
            return None, None
        tag_str = sorted(tags)[0] if len(tags) == 1 else "mixed"
        return statistics.median(vals), tag_str
    if metric == "rows_written_per_turn":
        return med([extract_rows_per_turn(r) for r in ok_rows]), None
    if metric == "peak_mem":
        return med([extract_peak_mem(arm, r) for r in ok_rows]), None
    return med([r.get(metric) for r in ok_rows]), None


def evaluate(
    baseline_paths: list[str],
    candidate_paths: list[str],
    threshold_pct: float = 10.0,
    metric_thresholds: dict[str, float] | None = None,
    min_abs: dict[str, float] | None = None,
    waivers: list[Waiver] | None = None,
    arms_filter: set[str] | None = None,
    workloads_filter: set[str] | None = None,
    turns_filter: set[int] | None = None,
    include_mem: bool = False,
) -> GateReport:
    base_rows, base_cpus = load_rows(baseline_paths)
    cand_rows, cand_cpus = load_rows(candidate_paths)

    metric_thresholds = metric_thresholds or {}
    min_abs = {**DEFAULT_MIN_ABS, **(min_abs or {})}
    waivers = waivers or []

    _, base_dnf_count = check_hard_failures(base_rows, arms_filter, workloads_filter, turns_filter)
    hard_failures, cand_dnf_count = check_hard_failures(
        cand_rows, arms_filter, workloads_filter, turns_filter
    )

    silicon_matched = bool(base_cpus and cand_cpus and base_cpus == cand_cpus)
    report = GateReport(
        baseline_cpus=sorted(base_cpus),
        candidate_cpus=sorted(cand_cpus),
        silicon_matched=silicon_matched,
        hard_failures=hard_failures,
        baseline_dnf_count=base_dnf_count,
        candidate_dnf_count=cand_dnf_count,
        threshold_pct=threshold_pct,
    )

    base_cells = index_cells(base_rows)
    cand_cells = index_cells(cand_rows)

    keys = sorted(
        {(a, w, n) for (a, w, n, _m) in base_cells.keys()}
        & {(a, w, n) for (a, w, n, _m) in cand_cells.keys()},
        key=lambda x: (x[0], x[1], x[2]),
    )

    for arm, wl, turns in keys:
        if arms_filter and arm not in arms_filter:
            continue
        if workloads_filter and wl not in workloads_filter:
            continue
        if turns_filter and turns not in turns_filter:
            continue
        sample_row = (
            cand_cells.get((arm, wl, turns, "run"))
            or cand_cells.get((arm, wl, turns, "resume"))
            or [{}]
        )[0]
        if not include_mem and str(sample_row.get("backend", "")) == "memory":
            continue
        do_flag = is_do_arm(arm, sample_row)

        # Enforce compaction-regime parity on Workload W at N >= 1,000 so uncompacted runs
        # can never be silently compared against compacted runs.
        if wl == "W" and turns >= 1000:
            def _regime(rows_list: list[dict[str, Any]]) -> str:
                seen = set()
                for rr in rows_list:
                    if rr.get("dnf"):
                        continue
                    c = rr.get("compactions")
                    mr = rr.get("model_requests")
                    rpt = rr.get("requests_per_turn")
                    if (is_num(c) and float(c) > 0) or (is_num(mr) and float(mr) > 2 * turns) or (is_num(rpt) and float(rpt) > 2.0005):
                        seen.add("compacted")
                    elif (is_num(c) and float(c) == 0) or (is_num(mr) and float(mr) == 2 * turns) or (is_num(rpt) and float(rpt) <= 2.0005):
                        seen.add("uncompacted")
                if "compacted" in seen and "uncompacted" not in seen:
                    return "compacted"
                if "uncompacted" in seen and "compacted" not in seen:
                    return "uncompacted"
                return "mixed" if len(seen) > 1 else "unknown"

            b_reg = _regime(base_cells.get((arm, wl, turns, "run"), []))
            c_reg = _regime(cand_cells.get((arm, wl, turns, "run"), []))
            if b_reg in ("compacted", "uncompacted") and c_reg in ("compacted", "uncompacted") and b_reg != c_reg:
                src = str((cand_cells.get((arm, wl, turns, "run")) or [{}])[0].get("_src", ""))
                report.hard_failures.append(
                    HardFailure(
                        "COMPACTION_MISMATCH",
                        arm,
                        wl,
                        "run",
                        turns,
                        f"baseline is {b_reg} but candidate is {c_reg} at N={turns}",
                        src,
                    )
                )

        for metric, mode, _unit in METRICS:
            b_rows = base_cells.get((arm, wl, turns, mode), [])
            c_rows = cand_cells.get((arm, wl, turns, mode), [])
            if not b_rows or not c_rows:
                continue
            b_val, b_tag = aggregate_metric(arm, metric, b_rows)
            c_val, c_tag = aggregate_metric(arm, metric, c_rows)
            thr = metric_thresholds.get(metric, threshold_pct)

            if b_val is None or c_val is None:
                continue
            if b_tag != c_tag:
                report.checks.append(
                    CheckRow(
                        arm=arm,
                        workload=wl,
                        turns=turns,
                        metric=metric,
                        is_do=do_flag,
                        baseline=b_val,
                        candidate=c_val,
                        delta_pct=None,
                        threshold_pct=thr,
                        status="SKIP",
                        note=f"schema mismatch ({b_tag} vs {c_tag})",
                    )
                )
                continue

            if b_val == 0:
                delta_pct = 0.0 if c_val == 0 else float("inf")
            else:
                delta_pct = (c_val - b_val) / abs(b_val) * 100.0
            abs_delta = c_val - b_val
            floor = min_abs.get(metric, 0.0)

            regressed = delta_pct > thr and abs_delta > floor
            if not regressed:
                status = "PASS"
                note = ""
            else:
                matched_waiver = next(
                    (w for w in waivers if w.matches(arm, wl, turns, metric)), None
                )
                if matched_waiver:
                    status = "WAIVED"
                    note = matched_waiver.reason
                else:
                    status = "FAIL"
                    note = f"+{delta_pct:.1f}% > +{thr:.1f}%"

            report.checks.append(
                CheckRow(
                    arm=arm,
                    workload=wl,
                    turns=turns,
                    metric=metric,
                    is_do=do_flag,
                    baseline=b_val,
                    candidate=c_val,
                    delta_pct=delta_pct,
                    threshold_pct=thr,
                    status=status,
                    note=note,
                )
            )

    return report


def render_markdown(
    report: GateReport,
    baseline_label: str,
    candidate_label: str,
    show_all: bool = False,
) -> str:
    lines: list[str] = []
    verdict = "PASS" if report.passed else "FAIL"
    lines.append(f"## Multi-Dimensional Regression Gate: **{verdict}**")
    lines.append("")
    lines.append(
        f"- **Baseline:** `{baseline_label}` (CPU: {', '.join(report.baseline_cpus) or 'unknown'}, DNFs: {report.baseline_dnf_count})"
    )
    lines.append(
        f"- **Candidate:** `{candidate_label}` (CPU: {', '.join(report.candidate_cpus) or 'unknown'}, DNFs: {report.candidate_dnf_count})"
    )
    if not report.silicon_matched:
        lines.append(
            "- **Hardware note:** Baseline and candidate ran on different CPU models; "
            "disk, row count, resume read bytes, peak memory, and DNF checks remain CPU-independent."
        )
    lines.append(
        f"- **Summary:** {len(report.passed_checks)} passed, "
        f"{len(report.failed_checks)} regressed (>+{report.threshold_pct:.1f}%), "
        f"{len(report.waived_checks)} waived, "
        f"{len(report.skipped_checks)} skipped (schema diff), "
        f"{len(report.hard_failures)} hard failures (DNF / OOM / invariant)."
    )
    lines.append("")

    if report.hard_failures:
        lines.append("### Hard Failures (Unwaivable — 0 Allowed)")
        lines.append("")
        lines.append("| Kind | Arm | Workload | Mode | Turns | Detail |")
        lines.append("|---|---|---|---|---:|---|")
        for hf in report.hard_failures:
            lines.append(
                f"| **{hf.kind}** | `{hf.arm}` | {hf.workload} | {hf.mode} | {hf.turns} | {hf.detail} |"
            )
        lines.append("")

    rows_to_show = (
        report.checks
        if show_all
        else [c for c in report.checks if c.status in ("FAIL", "WAIVED")]
    )
    if rows_to_show:
        title = "All Evaluated Cells" if show_all else "Regressions & Waivers"
        lines.append(f"### {title}")
        lines.append("")
        lines.append("| Status | Arm | Workload | N | Metric | Baseline | Candidate | Delta | Note |")
        lines.append("|---|---|---|---:|---|---:|---:|---:|---|")
        for c in rows_to_show:
            delta_str = "—" if c.delta_pct is None else f"{c.delta_pct:+.1f}%"
            b_str = fmt_val(c.metric, c.baseline, c.is_do)
            c_str = fmt_val(c.metric, c.candidate, c.is_do)
            badge = f"**{c.status}**" if c.status == "FAIL" else c.status
            lines.append(
                f"| {badge} | `{c.arm}` | {c.workload} | {c.turns} | `{c.metric}` | "
                f"{b_str} | {c_str} | {delta_str} | {c.note} |"
            )
        lines.append("")
    elif report.passed:
        lines.append("All evaluated dimensions passed within threshold with 0 DNFs.")
        lines.append("")

    return "\n".join(lines)


def report_to_dict(report: GateReport, baseline_label: str, candidate_label: str) -> dict[str, Any]:
    return {
        "baseline": baseline_label,
        "baseline_cpus": report.baseline_cpus,
        "baseline_dnf_count": report.baseline_dnf_count,
        "candidate": candidate_label,
        "candidate_cpus": report.candidate_cpus,
        "candidate_dnf_count": report.candidate_dnf_count,
        "hard_failures": [
            {
                "arm": hf.arm,
                "detail": hf.detail,
                "kind": hf.kind,
                "mode": hf.mode,
                "source": hf.source,
                "turns": hf.turns,
                "workload": hf.workload,
            }
            for hf in report.hard_failures
        ],
        "passed": report.passed,
        "silicon_matched": report.silicon_matched,
        "summary": {
            "failed": len(report.failed_checks),
            "hard_failures": len(report.hard_failures),
            "passed": len(report.passed_checks),
            "skipped": len(report.skipped_checks),
            "waived": len(report.waived_checks),
        },
        "threshold_pct": report.threshold_pct,
        "checks": [
            {
                "arm": c.arm,
                "baseline": c.baseline,
                "candidate": c.candidate,
                "delta_pct": c.delta_pct,
                "metric": c.metric,
                "note": c.note,
                "status": c.status,
                "threshold_pct": c.threshold_pct,
                "turns": c.turns,
                "workload": c.workload,
            }
            for c in report.checks
        ],
    }


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    ap = argparse.ArgumentParser(
        description="Compare candidate durability results against a baseline across all dimensions."
    )
    ap.add_argument("--baseline", nargs="+", required=True, help="Baseline results.jsonl file(s) or wave directory")
    ap.add_argument("--candidate", nargs="+", required=True, help="Candidate results.jsonl file(s) or wave directory")
    ap.add_argument("--threshold", type=float, default=10.0, help="Default max allowed regression percent (default: 10.0)")
    ap.add_argument("--metric-threshold", action="append", default=[], metavar="METRIC=PCT", help="Per-metric threshold override")
    ap.add_argument("--waive", action="append", default=[], metavar="ARM:WL:N:METRIC=JUSTIFICATION", help="Waive a specific regression with mandatory justification (DNFs cannot be waived)")
    ap.add_argument("--waivers", help="Path to JSON file containing waiver list")
    ap.add_argument("--arms", help="Comma-separated arm names to evaluate")
    ap.add_argument("--workloads", help="Comma-separated workloads to evaluate (e.g. W,compact,H,T,F)")
    ap.add_argument("--turns", help="Comma-separated turn counts to evaluate (e.g. 1000,10000,250)")
    ap.add_argument("--include-mem", action="store_true", help="Also compare backend=memory control arms")
    ap.add_argument("--all-rows", action="store_true", help="Show all evaluated cells")
    ap.add_argument("--json", dest="json_out", help="Write structured JSON report to this path")
    ap.add_argument("--out", help="Write Markdown report to this path in addition to stdout")
    return ap.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    try:
        args = parse_args(argv)
        metric_thresholds: dict[str, float] = {}
        for spec in args.metric_threshold:
            if "=" not in spec:
                raise ValueError(f"--metric-threshold must be METRIC=PCT, got '{spec}'")
            k, v = spec.split("=", 1)
            metric_thresholds[k.strip()] = float(v.strip())
        waivers = load_waivers(args.waive, args.waivers)
        arms_filter = {x.strip() for x in args.arms.split(",") if x.strip()} if args.arms else None
        wl_filter = ({norm_workload(x.strip()) for x in args.workloads.split(",") if x.strip()} if args.workloads else None)
        turns_filter = ({int(x.strip()) for x in args.turns.split(",") if x.strip()} if args.turns else None)

        report = evaluate(
            baseline_paths=args.baseline,
            candidate_paths=args.candidate,
            threshold_pct=args.threshold,
            metric_thresholds=metric_thresholds,
            waivers=waivers,
            arms_filter=arms_filter,
            workloads_filter=wl_filter,
            turns_filter=turns_filter,
            include_mem=args.include_mem,
        )
    except Exception as exc:
        print(f"check_regressions: error: {exc}", file=sys.stderr)
        return 2

    base_label = ", ".join(args.baseline)
    cand_label = ", ".join(args.candidate)
    md = render_markdown(report, base_label, cand_label, show_all=args.all_rows)
    print(md)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            fh.write(md)
    if args.json_out:
        with open(args.json_out, "w", encoding="utf-8") as fh:
            json.dump(report_to_dict(report, base_label, cand_label), fh, indent=2)
            fh.write("\n")
    return 0 if report.passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
