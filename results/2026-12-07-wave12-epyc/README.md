# Wave 12 Bare-Metal Verification (Matched AMD EPYC 4484PX: DO + Native SQLite & Postgres)

Dedicated bare-metal verification across nanocode SQLite, Postgres, and Cloudflare DO on **matched AMD EPYC 4484PX Zen 4 silicon** (`f4-metal-small` / `FRA2`, sequential execution on one dedicated box; box destroyed immediately after SHA-256 verification). Direct apples-to-apples silicon match with [Wave 11](../2026-12-06-wave11-epyc/README.md) and [Wave 10](../2026-12-06-wave10-epyc/README.md). Kept strictly separate from the interim AWS `c6a.metal` (`AMD EPYC 7R13`, EBS `ext4`) run in [Wave 12 AWS pair](../2026-12-07-wave12-aws-pair/README.md).

## Hardware Disclosure (Matched AMD EPYC 4484PX Zen 4)

All three Wave 12 lanes ran sequentially on dedicated Latitude `f4-metal-small` / `FRA2` bare metal (`baremetal-epyc-53`, destroyed immediately after SHA-256 verification): **AMD EPYC 4484PX** (12-core / 24-thread Zen 4, `93.4 GiB` RAM, NVMe `/pg` `xfs`, Ubuntu 24.04, kernel `6.8.0-155-generic`, governor `powersave`), matching Wave 10 and Wave 11 exact CPU model, NVMe layout, and kernel:

- **Native SQLite + Postgres**: `rustc 1.100.1`, profile `dist`, allocator `nanocode-heap`, `rusqlite 0.38` bundled, `PostgreSQL 18.7`.
- **nanocode DO**: `Node v24.23.0`, `workerd 1.20261120.1`, `rolldown 1.2.15`, `durable_harness 0.0.2`, `world_local 5.6.2`.
- **Archive provenance**: `w12-epyc-results.tar.gz` (`132,591` bytes, SHA-256 `44042cf703f852a83b6ec7f2b1d870a10458608e4e4a5a21ad6392d611c3e0e1`).

## Pinned Commits & Integrity Rule 7 Disclosure

- **`nanocodexyz/nanocode` (SQLite + Postgres)**: `dc95e83c6775aa4e95b4bef9f4c4b7610f780b5b` (`dc95e83c6`) — key Wave 12 commits past Wave 11 (`9cd3ce154`):
  - `e5994d903` — `perf(gatelog): retire a gate below the compaction root only when it frees 4 KiB per row deleted`
  - `a82506007` — `perf(gatelog): retire superseded Postgres log, chunk, and base rows below the compaction root`
  - `083460871` — `perf(gatelog,gates): batch SeenSet inserts without zstd, avoid duplicate prefix clone on reopen, and guard N=10K compaction bounds`
  - `f5a12d7e2` / `0bab9e884` — store and read the compaction root directly from each gate row
  - `52d03f9e9` — `fix(gates): keep every prompt ID across compactions again` (replaces `3291f4e44` for correctness)
  - `ab268b446` — `perf(gatelog): keep the last template body read so a warm turn reads it once`
  - `ceba41616` — `fix(claude,gatelog,subagents): scope open_calls to latest round, retry 401-wrapped 503s, and deliver subagent completions on restore/TurnStopped`
  - `b696bd9bd` — `feat(gatelog): stop moving mws_root.root at compaction` *(native only — not in DO pin)*
  - `dc95e83c6` — `perf(gates): drop a finished cell's journal with the next save instead of its own write` *(native only — not in DO pin)*
- **`nanocodexyz/nanocode-ts` (Cloudflare DO)**: `62924eb8613430994f24108f6833f7b27fe81ad1` (`62924eb86`, `sdk_mode: pinned` -> `sdk-revision.json` = `ceba416162151ce9253369885abecc8d3bf48303`, `wasm_from: source`, `wasm_fingerprint: 7d3eba04d8a3ae03096b`, `nanocode_wasm_gates.wasm` `6,156,535` B sha256 `0f15fe1ba781eeb5`, `nanocode_wasm.wasm` `16,650,757` B sha256 `88eaae35a1988efc`), including `1816b11a9` (fold snapshot every 96 gates), `1cd339151` (filtered event publish), `3627f6aec` (zero-WASM turn reads & isolate admission control), `efdd3177b` (single turn report save), `41ba0949f` (`Lease.readAhead` mirror of `ab268b446`), `46ccfd40b` (bundled open reads with lease), and `ff3e1230a` (pin `ceba41616`).
- **Integrity Rule 7 Disclosure (4-commit DO SDK pin gap)**: `nanocode-ts@62924eb86` pins `nanocode@ceba41616`, which is **4 commits behind** native `dc95e83c6`: `b696bd9bd`, `29cd5f9fb`, `c41ecdc47`, and `dc95e83c6`. Notably, DO does **not** include `b696bd9bd`, and DO Workload T `resume_read_bytes` remained flat while native SQLite Workload T regressed (see Regression Gate Analysis below).
- **`t/workspace/nanocode-durability-bench`**: `024f376aea8576f367345834546aed3c92266ed4` (recorded in `bench-sha.txt`; `pins.json` shows `"bench_sha": "unknown"` because `.git` was excluded from the clean source tarball transferred to the box).
- **Integrity Rules 1–8**: **609/609 rows passed** (`sqlite: 256/256`, `postgres: 238/238`, `do: 115/115`), `0` errors, `0` OOMs, `0` DNFs, `0` `do_2mib_violations`, `0` non-golden flags.
- **Control-arm methodological shift (`bench@59a1c7b`, PR #231)**: `nc-mem` now runs the gate-log session over `MemoryGates` rather than the legacy uncompacted in-memory session. On `W@10K`, `nc-mem` turn latency dropped `1.16 -> 0.490 ms/t` (`-57.8%`) and RSS dropped `37.5 -> 18.7 MB` (`-50.1%`), so durable SQLite (`0.648 ms/t`) and Postgres (`0.682 ms/t`) now report positive persistence overhead (`+0.159` / `+0.201 ms/t`) instead of appearing faster than `nc-mem`. On `T@250`, `nc-mem` moved `6.92 -> 19.02 ms/t` (`+174.7%`) while RSS fell `150.7 -> 113.7 MB` (`-24.5%`).

## Headline Results (Wave 12 vs. Wave 11 — Identical AMD EPYC 4484PX)

### 1. 10K Cold Resume Wins & Storage Tradeoffs (`083460871`, `e5994d903`, `a82506007`)

| Workload | SQLite Cold Resume (W11 -> W12) | Postgres Cold Resume (W11 -> W12) | DO Cold Resume (W11 -> W12) | Postgres Disk (W11 -> W12) | SQLite / DO Disk (W11 -> W12; vs. W10) |
|---|---|---|---|---|---|
| `W @ 1,000` | 4.99 -> 5.63 ms (+12.8%) | 13.9 -> 23.2 ms (+66.9%) | 101 -> 101 ms (+0.0%) | 500 KB -> 483 KB (-3.4%) | 95 KB->209 KB / 127 KB->266 KB (vs W10: -6.7% / -4.7%) |
| `W @ 6,400` | 13.3 -> **9.19 ms** (**-30.9%**) | 22.0 -> 24.5 ms (+11.4%) | 118 -> 115 ms (-2.5%) | 2.89 MB -> **2.36 MB** (-18.3%) | 291 KB->1.39 MB / 315 KB->1.59 MB (vs W10: -42.3% / -39.8%) |
| `W @ 10,000` | 31.1 -> **17.7 ms** (**-43.1%**) | 38.2 -> **31.3 ms** (**-18.1%**) | 133 -> **123 ms** (**-7.5%**) | 5.37 MB -> **4.85 MB** (-9.7%) | 419 KB->2.15 MB / 442 KB->2.50 MB (vs W10: **-54.6%** / **-51.6%**) |
| `W-compact @ 10,000` | 33.8 -> **22.5 ms** (**-33.4%**) | 40.7 -> **34.1 ms** (**-16.2%**) | 128 -> **121 ms** (**-5.5%**) | 7.05 MB -> **5.94 MB** (**-15.7%**) | 396 KB->2.15 MB / 426 KB->2.56 MB (vs W10: **-66.1%** / **-61.2%**) |
| `H @ 10,000` | 50.4 -> **35.6 ms** (**-29.4%**) | 59.4 -> **50.1 ms** (**-15.7%**) | — | 8.99 MB -> **6.50 MB** (**-27.7%**) | 541 KB->6.23 MB (vs W10: -28.8%) |
| `T @ 250` (6K calls) | 8.49 -> **16.40 ms** (+93.1% reg.) | 15.86 -> 23.08 ms (+45.5%) | 82.5 -> 87.8 ms (+6.4%) | 82.4 MB -> **28.1 MB** (**-65.9%**) | **1.55 MB** / **1.50 MB** (flat vs W11; **-98.0%** vs W10) |

*Design tradeoff notes:* `e5994d903` skips retiring superseded SQLite/DO gates when a delete frees `< 4 KiB/row`, cutting SQLite/DO `rows/turn` nearly in half (`2.00 -> 1.01` SQLite, `1.99 -> 1.01` DO), dropping DO cost `$18.6 -> $17.7/1M` (`-4.8%`) and SQLite cost `$0.54 -> $0.41/1M` (`-24.1%`), while still retiring large Workload T chunks (`T@250` stays collapsed at `1.55 MB` / `1.50 MB`, `-98%` vs W10). On Postgres, `a82506007` retires superseded rows below the compaction root, cutting `T@250` disk **`-65.9%`** (`82.4 MB -> 28.1 MB`), `H@10K` `-27.7%`, and `W-compact@10K` `-15.7%`, at the cost of `1.01 -> 2.00` rows/turn (`8.01 -> 15.97` on T@250) and higher small-N/T resume latency.

### 2. Steady-State 10,000-Turn Performance (`W`, `W-compact`, `H`)

| Arm & Workload (`N = 10,000`) | Turn ms/t (W11 -> W12) | Overhead vs `nc-mem`/`ts-do-mem` | Cold / Warm Resume | Durable Log/t (`x raw`) | Storage | Peak Memory | $/1M Turns |
|---|---|---|---|---|---|---|---|
| SQLite strict (`W`) | 0.682 -> **0.648 ms** (-5.0%) | +0.159 ms | **17.7** / **2.70 ms** | 1.77 KB (1.04x) | 2.15 MB | 12.2 MB | **$0.41** (-24.1%) |
| SQLite strict (`W-compact`) | 0.625 -> **0.595 ms** (-4.8%) | +0.123 ms | **22.5** / **3.94 ms** | 1.99 KB (1.17x) | 2.15 MB | 12.1 MB | **$0.47** (-19.0%) |
| SQLite strict (`H` unique) | 1.05 -> **1.00 ms** (-4.8%) | +0.478 ms | **35.6** / **5.16 ms** | 3.21 KB (1.89x) | 6.23 MB | 12.7 MB | **$0.69** (-13.8%) |
| Postgres strict (`W`) | 0.701 -> **0.682 ms** (-2.7%) | +0.201 ms | **31.3** / **2.58 ms** | **894 B** (0.53x) | 4.85 MB | 10.5 + 5.89 MB | $0.78 (-2.5%) |
| Postgres strict (`W-compact`) | 0.650 -> **0.641 ms** (-1.4%) | +0.169 ms | **34.1** / **3.82 ms** | **932 B** (0.55x) | 5.94 MB | 10.8 + 5.88 MB | $0.83 (-3.5%) |
| Postgres strict (`H` unique) | 1.06 -> **1.03 ms** (-2.8%) | +0.516 ms | **50.1** / **4.42 ms** | **1.12 KB** (0.66x) | 6.50 MB | 11.1 + 5.90 MB | $1.03 (-8.8%) |
| nanocode DO (`W`) | 2.50 -> **2.45 ms** (-2.0%) | +0.245 ms | **123** / **17.4 ms** | 5.53 KB (3.26x) | 2.50 MB | 12.1 MiB (6.6 ret) | **$17.7** (-4.8%) |
| nanocode DO (`W-compact`) | 2.41 -> **2.39 ms** (-0.8%) | +0.257 ms | **121** / **16.9 ms** | 5.77 KB (3.39x) | 2.56 MB | 11.8 MiB (6.7 ret) | **$17.6** (-5.4%) |

*(Controls at `N = 10,000` on the same box: `nc-mem` SQLite `0.490 ms/t`, Postgres `0.481 ms/t`, `ts-do-mem` `2.21 ms/t`; process-durable SQLite `0.592 ms/t` (`+0.105 ms` ov, `17.6 ms` cold), Postgres `0.625 ms/t` (`+0.142 ms` ov, `31.7 ms` cold).)*

### 3. Heavy-Tool Workload T (`N = 250`, 6,000 Tool Calls) + Crash Recovery — All 3 Backends PASS

| Backend | Turn ms/t (W11 -> W12) | Cold Resume (W11 -> W12) | Crash Recovery | Storage (W11 -> W12) | Peak Memory |
|---|---|---|---|---|---|
| `nc-gatelog-sqlite-strict` | 28.71 -> **27.95 ms** (-2.7%) | 8.49 -> 16.40 ms (+93.1%) | **PASS (10.72 ms · 0 dupes)** | 1.55 MB -> **1.55 MB** (flat) | 29.8 MB (`nc-mem`: 113.7 MB) |
| `nc-gatelog-pg-strict` | 26.91 -> **26.83 ms** (-0.3%) | 15.86 -> 23.08 ms (+45.5%) | **PASS (24.41 ms · 0 dupes)** | 82.4 MB -> **28.1 MB** (**-65.9%**) | 27.3 MB + 8.32 MB srv |
| `ts-do-gatelog` (nanocode DO) | 38.03 -> **37.23 ms** (-2.1%) | 82.5 -> 87.8 ms (+6.4%) | **PASS (86.22 ms · 0 dupes)** | 1.49 MB -> **1.50 MB** (flat) | **35.5 MiB** (23.5 ret; 92.5 MiB headroom; 7.5 MiB below `ts-do-mem`) |

### 4. Workload F Crash Scenarios (`nc-gatelog-sqlite-strict`, 5/5 PASS)

- `f1` (parallel read fan-out): **47.4 ms**
- `f2` (8-round read chain): **19.7 ms**
- `f3` (external side-effect receipt reconciliation): **3.26 ms** (0 duplicates)
- `f4a` (killed mid-stream): **1.83 ms**
- `f4b` (torn tail): **1.81 ms**
- `cost-fast` (19 parallel calls/turn): **12.04 ms/t**, `1.42 MB` written, `35` fsyncs, `128 KB` disk
- `cost-stream`: **1,261 ms/t** (`11.38 ms` harness), `660 KB` written, `19` fsyncs, `76.8 KB` disk

## Regression Gate Analysis (Wave 12 vs. Wave 11)

- `scripts/check_regressions.py --baseline results/2026-12-06-wave11-epyc --candidate results/2026-12-07-wave12-epyc`: **FAIL** — **596 passed, 126 regressed (>+10.0%), 0 waived, 0 skipped, 0 hard failures** (full table in [`regression-w11-vs-w12-epyc.md`](regression-w11-vs-w12-epyc.md)).
- `scoreboard.py --check-baseline`: SQLite **FAIL** (29 regressed, 0 hard failures), Postgres **FAIL** (49 regressed, 0 hard failures), DO **FAIL** (8 regressed, 0 hard failures).
- **Root-cause breakdown of all 126 `check_regressions.py` flags (0 hard failures)**:
  1. **SQLite & DO `disk_bytes_after_close` (+110% to +1052%, 22 cells)**: Intentional tradeoff of `e5994d903` (4 KiB/row retirement floor), which eliminates ~1 row delete/turn on small-payload W/W-compact/H runs, lowering DO cost `-4.8%` to `-5.4%` and SQLite cost `-13.8%` to `-24.1%` while keeping `T@250` collapsed at `1.55 / 1.50 MB` and `W@10K` disk `-52%` to `-55%` below Wave 10.
  2. **Native SQLite Workload T `resume_ms` (+93% to +184%) & `resume_read_bytes` (+184% to +253%, 16 cells) + `W-compact@10K` `resume_read_bytes` (+109%)**: Native-only regression (DO on `ceba41616` stayed flat at `403.5 KB` and Postgres stayed flat at `549 KB`); `b696bd9bd` (`feat(gatelog): stop moving mws_root.root at compaction`) sits in the 4-commit native-only gap `ceba41616..dc95e83c6` and is the top Wave 13 investigation target.
  3. **Postgres `rows_written_per_turn` (+80% to +99%, 24 cells), `durable_log_bytes_per_turn` (+11% to +17%, 12 cells), & small-N/T `resume_ms` (+11.5% to +82.9%, 26 cells)**: Direct side effect of `a82506007` retiring superseded Postgres rows via `DELETE`s (`1.01 -> 2.00` rows/t on W/H/compact, `8.01 -> 15.97` on T), which cut Postgres `T@250` disk **`-65.9%`**, `H@10K` `-27.7%`, and `W-compact@10K` `-15.7%`.
  4. **DO minor resume variance (3 cells)**: `T@100` `resume_ms` `+21.5%`, `W@10` & `W@6.4K` `resume_warm_ms` `+17.3% / +18.9%`.

## Open Wave 13 Targets

1. **Fix native SQLite Workload T cold-resume read amplification (`b696bd9bd`)**: SQLite `T@10..250` cold resume doubled (`8.49 -> 16.40 ms` at `T@250`; `resume_read_bytes` `524 KB -> 1.48 MB`, `+188.5%`) while DO on `ceba41616` stayed flat — inspect `b696bd9bd` (`stop moving mws_root.root at compaction`) and restore single-seek compaction-root reads.
2. **Tune Postgres compaction-root gate retirement (`a82506007`)**: Apply a byte-threshold / batching strategy analogous to `e5994d903` to retain the `-65.9%` `T@250` disk reduction without doubling `rows/turn` (`1.01 -> 2.00`) or regressing small-N/T resume latency (`+45%` to `+80%`).
3. **Advance `nanocode-ts` `sdk-revision.json` once `b696bd9bd` is resolved**: Close the 4-commit Rule 7 gap (`ceba41616 -> dc95e83c6`+) after confirming no Workload T resume regression propagates into WASM/DO.
