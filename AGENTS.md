# Agent Guidelines (`nanocode-durability-bench`)

## Mandatory Pre-Push & Wave-Verification Gates

Every PR changing a driver, workload, `scoreboard.py`, or adding a new bare-metal verification wave MUST run the following gates before opening or merging a PR:

1. **Multi-dimensional regression gate against the previous matched-silicon wave (0 DNFs allowed, >10% regression = FAIL unless explicitly waived with justification):**
   ```bash
   python3 scripts/check_regressions.py \
     --baseline results/<baseline-wave-dir> \
     --candidate results/<candidate-wave-dir> \
     --turns 10000,250
   ```
   - Evaluates `turn_ms_p50`, `turn_ms_mean`, `disk_bytes_after_close`, `durable_log_bytes_per_turn`, `rows_written_per_turn`, `resume_ms` (cold), `resume_warm_ms`, `resume_read_bytes`, `peak_mem` (`isolate_peak_mib` for DO, `peak_rss_mb` for native), and hard failures (`dnf`, `isolate_limit_exceeded`, `do_2mib_violations`, `duplicate_external_executions`, `missing_tool_calls`, `state_parity=false`, `strict_idempotency_pass=false`).
   - **Zero DNFs allowed:** Any `dnf: true` cell is an unwaivable hard FAIL.
   - **Explicit waivers only:** Intentional architectural tradeoffs (e.g., retiring gates adding row deletes for 91%–98% disk savings) must be passed via `--waive "arm:workload:turns:metric=justification"` or `--waivers waivers.json` with a concrete reason and disclosed in the wave `README.md`.
2. **Scoreboard generation + integrated regression check:**
   ```bash
   python3 scoreboard.py \
     --out /tmp/SCOREBOARD-check.md \
     --check-baseline results/<baseline-wave-dir>/<lane>/results.jsonl \
     results/<candidate-wave-dir>/<lane>/results.jsonl
   ```
3. **Script syntax & self-consistency check (after editing `scoreboard.py` or `scripts/check_regressions.py`):**
   ```bash
   python3 -m py_compile scoreboard.py scripts/check_regressions.py
   python3 scripts/check_regressions.py \
     --baseline results/2026-12-06-wave11-epyc \
     --candidate results/2026-12-06-wave11-epyc \
     --turns 10000,250
   ```
4. **Bare-metal silicon disclosure:** Never claim latency improvements across mismatched CPUs (e.g., Zen 5 EPYC 4245P vs. Zen 4 EPYC 4484PX) without disclosing the hardware delta and control-arm (`nc-mem` / `ts-do-mem`) baselines. Always compare against a matched-silicon baseline wave when available.

## Git & PR Workflow

- Open a pull request from a feature branch and squash-merge once green (Conventional Commits title: `feat:`, `fix:`, `perf:`, `results:`, `docs:`).
- Record exact pinned SHAs (`nanocode`, `nanocode-ts`, `nanocode-durability-bench`) and SHA-256 hashes of WASM binaries in every wave `README.md`.
- Tear down dedicated bare-metal benchmark boxes immediately after SHA-256 verification of copied results.
