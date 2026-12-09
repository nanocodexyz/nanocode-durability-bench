# Wave 12 Matched-Silicon AWS `c6a.metal` Verification (Wave 11 vs Wave 12 `083460871` vs HEAD `52d03f9e9`)

> **Silicon / Storage Series Warning — DO NOT MIX INTO EPYC 4484PX SERIES**
> All three passes in this directory ran back-to-back on the **same single AWS `c6a.metal` host** (`AMD EPYC 7R13 48-Core Processor`, 192 vCPUs / 2 sockets, 376 GiB RAM, Linux `7.0.0-1021-aws`, 100 GiB Amazon EBS `ext4`, PostgreSQL `18.7`, `rustc 1.100.1`, Node `v24.23.0`, bench SHA `cd74bd8fb66a0c13efc4ddc36dd542134ec93e9b`).
> This fallback matched-pair run was executed while Latitude Metal API (`f4-metal-small`, `AMD EPYC 4484PX`, NVMe `xfs`) returned `401 INVALID_TOKEN`. **Never mix these numbers into the Latitude `EPYC 4484PX` series or overwrite top-level `SCOREBOARD.md`.**

## Integrity Rules 1–8 Verification

- **Archive SHA-256**: `3bc6d1067ba7b0bc06d902b159f8971b4695cead426a8a63657d14ed6280b981` (`w12-aws-pair-results.tar.gz`, 281,265 bytes, verified byte-for-byte after `copy_files` transfer; box `baremetal-epyc-52` destroyed immediately at `2026-12-07T09:36:27Z`).
- **Golden-path zero flags**: Every pass ran zero-flag golden-path harnesses (`0` non-golden flags across all 3 passes; `log_write_bytes > 0` on `66/99` rows per pass = 100% of durable arms; `33/99` are `nc-mem`).
- **Passed / Attempted**:
  - `w11-9cd3ce154` (`9cd3ce15474d0d2dddf30a1f2b58d905a9f95272`, Wave 11 baseline): **494 / 494** (`sqlite=210/210`, `postgres=210/210`, `sqlite-T=28/28`, `sqlite-F=18/18`, `postgres-T=28/28`), `0` errors, `0` OOMs, `0` DNFs (`2718s`).
  - `w12-083460871` (`0834608713705e0bac3cf192a32dc81a04618ef3`, Wave 12 target — **Rule 7 bug-affected**, see below): **494 / 494**, `0` errors, `0` OOMs, `0` DNFs (`2643s`).
  - `w12-head-52d03f9e9` (`52d03f9e9d90fcab576eefd7cc59f0b64c3870e7`, clean HEAD reverting `3291f4e44` + adding `f5a12d7e2`): **494 / 494**, `0` errors, `0` OOMs, `0` DNFs (`2679s`).
- **Rule 7 Bug Disclosure (`083460871` vs `52d03f9e9`)**: `083460871` includes commit `3291f4e44`, which dropped folded prompt-ID lists during compaction and was subsequently reverted in `52d03f9e9` for correctness. Its large resume-read and Postgres disk wins must therefore be read as **bug-affected** beside clean `52d03f9e9`.
- **Cloudflare DO (`nanocode-ts`)**: Not run in this AWS pass because `nanocode-ts@master` still pinned `e770c96` at run start. After this run finished, `nanocode@master` advanced to `ab268b446c15d6a08c9c43816b7fe0a40c89c774` (adding `0bab9e884`, `66659a46f`, `ab268b446`) and `nanocode-ts@41ba0949f1e3f1ca4791cb781ee764400bc43821` updated `sdk-revision.json` to `ab268b446`, unblocking DO for the upcoming matched Latitude `EPYC 4484PX` run.
- **No harness/verifier/threshold edits**: Results-only commit.

## `scripts/check_regressions.py` Gate Verdicts (Matched Silicon: `AMD EPYC 7R13`)

| Comparison | Exit | Silicon Matched | Passed | Regressed (>+10%) | Hard Failures | Report |
|---|---:|---|---:|---:|---:|---|
| `w11-9cd3ce154` → `w12-083460871` *(bug-affected)* | `1` (**FAIL**) | `true` | `545 / 596` | **`51`** | `0` | [regression-w11-vs-w12-083460871.md](regression-w11-vs-w12-083460871.md) |
| `w11-9cd3ce154` → `w12-head-52d03f9e9` *(clean)* | `1` (**FAIL**) | `true` | `510 / 596` | **`86`** | `0` | [regression-w11-vs-w12-head-52d03f9e9.md](regression-w11-vs-w12-head-52d03f9e9.md) |
| `w12-083460871` → `w12-head-52d03f9e9` | `1` (**FAIL**) | `true` | `449 / 596` | **`147`** | `0` | [regression-w12-083460871-vs-w12-head-52d03f9e9.md](regression-w12-083460871-vs-w12-head-52d03f9e9.md) |

`scoreboard.py --check-baseline` per-pass checks (against AWS `w11-9cd3ce154`):
- `w12-083460871`: SQLite exit `1` (`18` regressed, `0` hard failures), Postgres exit `1` (`18` regressed, `0` hard failures)
- `w12-head-52d03f9e9`: SQLite exit `1` (`30` regressed, `0` hard failures), Postgres exit `1` (`31` regressed, `0` hard failures)

### Regression Breakdown by Backend & Metric

**`w11-9cd3ce154` → `w12-083460871` (51 FAIL):**
- **SQLite `disk_bytes_after_close`** (`16` cells, `+103.2%` to `+995.0%`, `W/compact/H` `N>=1000`): direct result of `e5994d903` stopping deletion of retired gates below 4 KiB/row (trades `4–11x` SQLite file growth for `-49%` SQLite `rows_written_per_turn`).
- **Postgres `rows_written_per_turn`** (`24` cells, `+79.7%` to `+99.4%`, `W/compact/H/T`): direct result of `a82506007` retiring superseded PG log/chunk/base rows (adds `DELETE` tuple writes alongside `INSERT`s).
- **SQLite `resume_ms`** (`5` cells, `+14.5%` to `+38.4%`, `T@50/100/250`) and **`resume_read_bytes`** (`3` SQLite + `3` PG cells, `+12.5%` to `+41.2%`, `T@100`, `compact@1000`).

**`w11-9cd3ce154` → `w12-head-52d03f9e9` (86 FAIL):**
Reverting `3291f4e44` gave back almost all of `083460871`'s resume and Postgres disk wins while adding new regressions beyond Wave 11:
- **SQLite `disk_bytes_after_close`** (`16` cells, `+121.1%` to `+1018.3%`)
- **SQLite `resume_read_bytes`** (`19` cells, `+12.1%` to `+116.5%`) & **`resume_ms`** (`11` cells, `+10.1%` to `+83.6%`)
- **Postgres `rows_written_per_turn`** (`24` cells, `+79.7%` to `+99.4%`)
- **Postgres `durable_log_bytes_per_turn`** (`9` cells, `+11.5%` to `+44.2%`), **`resume_read_bytes`** (`4` cells, `+55.6%` to `+94.7%`), **`resume_warm_ms`** (`2` cells, `+17.2%` to `+18.4%`), **`resume_ms`** (`1` cell, `+17.7%`)

## Key Headline Comparisons (AWS `c6a.metal`, Strict Arms)

| Backend & Workload | Metric | `w11-9cd3ce154` | `w12-083460871` *(bug-affected)* | `w12-head-52d03f9e9` *(clean)* |
|---|---|---:|---:|---:|
| SQLite strict `W@10000` | `turn_ms_p50` | `1.920 ms` | `1.894 ms` (`-1.3%`) | `1.917 ms` (`-0.1%`) |
| SQLite strict `W@10000` | `resume_ms` / `resume_read` | `59.8 ms` / `414 KB` | `15.1 ms` (`-74.8%`) / `90 KB` (`-78.2%`) | `45.7 ms` (`-23.6%`) / `512 KB` (`+23.8%`) |
| SQLite strict `W@10000` | `disk_bytes_after_close` | `419 KB` | `1.88 MB` (`+348.0%`) | `2.15 MB` (`+413.2%`) |
| SQLite strict `W@10000` | `rows_written_per_turn` | `1.995` | `1.006` (`-49.6%`) | `1.009` (`-49.4%`) |
| SQLite strict `compact@10000` | `resume_ms` / `resume_read` | `53.7 ms` / `397 KB` | `20.5 ms` (`-61.8%`) / `98 KB` (`-75.3%`) | `58.6 ms` (`+9.2%`) / `860 KB` (`+116.5%`) |
| SQLite strict `compact@10000` | `disk_bytes_after_close` | `396 KB` | `1.91 MB` (`+382.5%`) | `2.15 MB` (`+442.4%`) |
| SQLite strict `H@10000` | `disk_bytes_after_close` | `541 KB` | `5.92 MB` (`+994.9%`) | `6.05 MB` (`+1018.3%`) |
| SQLite strict `T@250` | `resume_ms` / `resume_read` | `16.5 ms` / `492 KB` | `18.9 ms` (`+14.5%`) / `504 KB` (`+2.5%`) | `25.4 ms` (`+53.9%`) / `664 KB` (`+35.0%`) |
| Postgres strict `W@10000` | `turn_ms_p50` | `1.990 ms` | `1.980 ms` (`-0.6%`) | `2.002 ms` (`+0.6%`) |
| Postgres strict `W@10000` | `disk_bytes_after_close` | `5.37 MB` | `2.33 MB` (`-56.6%`) | `5.21 MB` (`-3.0%`) |
| Postgres strict `W@10000` | `rows_written_per_turn` | `1.007` | `1.998` (`+98.5%`) | `1.998` (`+98.5%`) |
| Postgres strict `compact@10000` | `disk_bytes_after_close` | `7.05 MB` | `2.06 MB` (`-70.7%`) | `6.62 MB` (`-6.0%`) |
| Postgres strict `compact@10000` | `durable_log_bytes_per_turn` | `895.6 B` | `461.8 B` (`-48.4%`) | `1,058.8 B` (`+18.2%`) |
| Postgres strict `H@10000` | `disk_bytes_after_close` | `8.99 MB` | `5.66 MB` (`-37.0%`) | `8.49 MB` (`-5.6%`) |
| Postgres strict `T@100` | `disk_bytes_after_close` | `33.13 MB` | `13.24 MB` (`-60.0%`; proc `2.95 MB`, `-91.1%`) | `33.05 MB` (`-0.2%`) |
| Postgres strict `T@250` | `rows_written_per_turn` | `8.008` | `15.968` (`+99.4%`) | `15.968` (`+99.4%`) |

## Crash Recovery & Fault Injection (Identical Pass Across All 3 Builds)

- **Workload T crash (SQLite strict & Postgres strict, all 3 passes)**: `ext_dupes = 0`, `tool_dupes = 1` (safe read replay), `missing_tool_calls = 0`, `state_parity = true`, `turn2_completed = true`, `turn3_completed = true`, `behavior = mid_turn_resume_replayed_safe_tools`.
- **Workload F crash (SQLite strict & process, F1/F2/F3/F4a/F4b, all 3 passes)**: `10/10` crash scenarios passed per pass — `consistent_final_state = true`, `prior_turn_intact = true`, `turn1/2_completed_after_recovery = true`, `post_recovery_turn_ok = true`, `F3 = turngate_reconciled_receipt_zero_dupes`, `F4a/F4b = clean_recovery`.
