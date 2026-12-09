# Durability & Runtime Regression Ledger (2026-12-05 to 2026-12-06)

Complete 48-hour ledger of verified regressions across Durability Waves 1–11 (`results/2026-12-05-*` through `results/2026-12-06-wave11-epyc/`), including root causes, introducing commits, fixes, and by-construction guardrails.

## Summary Table

| ID | Date / Wave | Introducing Commit | Origin / Root Cause | Verified Impact | Fix Commit / Status | By-Construction Prevention |
|---|---|---|---|---|---|---|
| **R1** | 2026-12-05 / Pre-Wave 2A | `nanocode@12ec965` (pre-Wave 2A `gates::facts`) | Snapshot worthiness priced on `sealed.len() >= stored` including optional `WIRE_BODY`; on Workload H, `WIRE_BODY` pushed `sealed.len()` above `stored`, skipping snapshots and replaying every gate on cold resume. | Workload H @ 10K cold resume degraded to `1,081.6 ms` (SQLite) and `1,107.9 ms` (Postgres). | Fixed in Wave 2A (`nanocode@53b2484`, pricing on `sealed.required_len()`): cold resume cut 5.6x–6.5x to `192.4 ms` / `169.6 ms`. | `scripts/check_regressions.py` gates `resume_ms` and `resume_read_bytes` on Workload H alongside W/compact/T. |
| **R2** | 2026-12-06 / Wave 9 | `nanocode@6cfe6add9` (`nanocode-ts@6f06eaa`) | `fix(gates): keep every prompt ID across compactions so compacted turns read back and reposts do not rerun` — `prompts_seen()` re-emits the cumulative prompt-ID list inside every compaction entry (`O(N)` per compaction, `O(N^2)` cumulative across compactions). | W @ 10K cold resume regressed **+250.1% SQLite** (`8.88 → 31.09 ms`), **+76.0% Postgres** (`21.72 → 38.24 ms`), **+36.1% DO** (`97.86 → 133.15 ms`); `resume_read_bytes` jumped **2.24×–4.88×** (`90K → 270K` SQLite before W11, `172K → 385K` PG, `47.7K → 232.7K` DO); disk jumped **+122%–222%** in Wave 9 before `4e7242b40`. | Warm resume partially recovered in Wave 10 via `nanocode@8e5adef2c` (`-55%` to `-79%`); cold resume & cumulative `prompts_seen` paged index remain **OPEN for Wave 12**. | `scripts/check_regressions.py` evaluates `resume_ms`, `resume_warm_ms`, `resume_read_bytes`, and `disk_bytes_after_close` simultaneously on every wave (fails Wave 8 → Wave 9/10/11 automatically). |
| **R3** | 2026-12-06 / Wave 10 | `nanocode@4bb94a1d4` (`nanocode-ts@3932cd5`) | `perf(gatelog): frame each gate's new chunks as one zstd frame` — `CHUNKS` SQL query in `crates/core/gatelog/src/log.rs:86` selected `mws_log_chunk.ord` (`INTEGER`/`int4`) without casting to `BIGINT`, while `mws_log_chunks` decoded column 1 via `rows.int(columns, 1)?` expecting 8-byte `int8` in Postgres binary wire mode. | **Hard DNF (`exit=1`)** on `nc-gatelog-pg-strict` Workload T crash recovery (`a mws row's column 1 is not an int8`). | Fixed in `nanocode@a025a9f03` (`c.ord::bigint` cast in `CHUNKS`) + `nanocode@31862c0` (`mws_row_read` routing in `SimLogPg`); verified green in Wave 11 (`18.67 ms`, 0 external dupes, full parity). | `scripts/check_regressions.py` treats **any** `dnf: true` or correctness violation as an **unwaivable hard FAIL** (exit 1); `nanocode-sim` `SimLogPg` now exercises `CHUNKS` type decoding. |
| **R4** | 2026-12-06 / Wave 11 | `nanocode@4e7242b40` (`nanocode-ts@1ea1446`) | `perf(gatelog): retire a session's gates below its compaction root in the compaction's own write` (in `sqlite.rs` only) — retiring superseded rows collapsed disk 91%–98%, but added ~1 row delete per turn and left fragmented B-tree/freelist pages on SQLite; Postgres `log.rs` was not updated. | `rows_written_per_turn` doubled (`1.01 → 2.00` on SQLite, `1.01 → 1.99` on DO; `+79%–98%`); Cloudflare DO cloud cost ticked **+5.1%** (`$17.7 → $18.6/1M`); SQLite `resume_read_bytes` jumped another **+45%–58%** over Wave 10 (`264 KB → 412 KB` W@10K `+56.1%`, `364 KB → 532 KB` H@10K `+46.2%`, `268 KB → 388 KB` W-compact@10K `+44.8%`); Postgres disk stayed un-retired (`5.37 MB` W@10K, `82.4 MB` T@250). | Tradeoff disclosed in Wave 11; Wave 12 targets Postgres compaction-root retirement (`log.rs`) and `prompts_seen` paged index / page-locality cleanup. | `scripts/check_regressions.py` checks `rows_written_per_turn`, `resume_read_bytes`, `durable_log_bytes_per_turn`, and `disk_bytes_after_close` together — catches both `+98%` row writes and `+45%–58%` SQLite read-byte jumps unless explicitly waived with justification. |

## Verified Gate Catch Matrix

Running `scripts/check_regressions.py` against historical waves reproduces every regression automatically:

```bash
# 1. Catches BOTH 6cfe6add9 (cold resume + resume_read_bytes + PG disk) AND 4e7242b40 (rows/turn + SQLite read bytes):
python3 scripts/check_regressions.py \
  --baseline results/2026-12-06-wave8-epyc \
  --candidate results/2026-12-06-wave11-epyc \
  --turns 10000,250
# -> FAIL (exit 1): 54 regressed cells across SQLite, Postgres, and DO

# 2. Isolates 4e7242b40 on identical EPYC 4484PX silicon (Wave 10 -> Wave 11):
python3 scripts/check_regressions.py \
  --baseline results/2026-12-06-wave10-epyc \
  --candidate results/2026-12-06-wave11-epyc \
  --turns 10000,250
# -> FAIL (exit 1): 21 regressed cells (rows_written_per_turn +78.8%..+98.3%, SQLite resume_read_bytes +44.8%..+58.5%)

# 3. Catches Wave 10 Postgres Workload T crash DNF (4bb94a1d4) as an unwaivable hard failure:
python3 scripts/check_regressions.py \
  --baseline results/2026-12-06-wave8-epyc \
  --candidate results/2026-12-06-wave10-epyc \
  --turns 10000,250
# -> FAIL (exit 1): 1 hard failure (DNF nc-gatelog-pg-strict T crash exit=1: int8 mismatch) + 55 regressed cells
```

## Companion Swarm Regressions (Eval & Runtime, Dec 5–6)

Tracked in `nanocodexyz/nanoeval` DST/contract suites and `nanocodexyz/nanocode` / `nanocodexyz/nanocode-ts` gates:

- **Hand-attach race & zero-tool turns (`nanocode-ts@b158a5bfa`, `nanocode@690196a0a`):** Warm runtime reuse under `hands: "always"` poisoned sessions when a hand attached later or disconnected mid-turn. Fixed by `nanocode@9cd3ce154`, `nanocode-ts@5090d914d`, and `nanoeval@48ab378`; locked out by `nanoeval` DST scenario `cross-backend-hand-race`.
- **Permanent turn freezes across DO restarts (`nanocode-ts@54c0f6fd6`):** Recovery alarm / lease / Codex subscription mismatches wedged in-flight turns forever. Locked out by `nanoeval` DST scenario `cross-backend-hand-race`.
- **Silent hand-disconnect mis-scoring (`nanocode-ts@fdc923e7e`, `nanoeval@e60a36db2`):** Disconnected hands scored as model failures (`0`) instead of `environment` retry/errors. Locked out by `nanoeval` DST scenarios `disconnected-hand-recovery` and `cross-backend-hand-race`.
- **Oversized R2 archive DO OOM & unbounded 250 ms retry loop (`nanoeval@1301c49`):** `Run` DO materialized full R2 test/env archives in memory and retried forever on transient verifier errors. Locked out by `nanoeval` DST scenario `oversized-archive-memory-ceiling`.
- **Separate-verifier `/tests` wipe (`nanoeval@395c029`) & Claude 2.1.337 `cch` checksum corruption (`nanoeval@178a345`):** Locked out by contract tests in `test/Sandbox.test.ts`, `test/ProxyPlanBody.test.ts`, and `test/dst/Scenarios.ts`.
- **`slot.sh prune` race deleting active slot `.ext4` disks (`d0de997d/a00050`):** Raw `slot.sh prune` only checked `flock -xn` and deleted unlocked verifier/compose disks still referenced by active slot directories. Fixed in `nanoeval` `sandbox/slot.sh` with a dedicated regression test.
