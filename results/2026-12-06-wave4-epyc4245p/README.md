# Wave 4A + 4B Bare-Metal Verification (2026-12-06)

- **Hardware**: 3 parallel dedicated bare-metal Latitude `m4-metal-small` (`FRA`) hosts — AMD EPYC 4245P 6-Core (12 vCPU, 46.2 GiB RAM, NVMe, Ubuntu 24.04.5, Linux 6.8.0-155-generic, PostgreSQL 18.7, Node 24.23.0, workerd 1.20261120.1). (`f4-metal-small` was out of stock in FRA2 and CHI at run time.)
- **Native pins**: `nanocodexyz/nanocode@57037b79eaad3744e0124e0d0fa9ccc09839c527` (Wave 4A small-N coalescing, single-RT open/DDL, cached zstd dictionaries + Wave 4B pipelined parallel cold-resume streaming & removal of `WITHOUT ROWID` read amplification).
- **nanocode DO pins**: `nanocodexyz/nanocode-ts@769ac6f173fdb238d7bd4be8a37bd7f5b0d4b4ef` built against `NANOCODE_SDK=57037b79eaad3744e0124e0d0fa9ccc09839c527` (always-on fast Claude gatelog lane for N=1..10,000 + Wave 4B `mws_template` DDL; `gates` WASM `6,131,890 B`).
- **One box per scoreboard (#205)**: `SCOREBOARD-sqlite.md` (`baremetal-epyc-59`), `SCOREBOARD-postgres.md` (`baremetal-epyc-58`), and `SCOREBOARD-do.md` (`baremetal-epyc-57`).
- **Total verified rows**: 792 rows across SQLite (318 + 18 Workload F), Postgres (318), and `nanocode DO` (138: 108 OK + 30 DNF on `W-compact`).

## Headline Gains vs. Wave 3 (Same AMD EPYC 4245P Hardware)

| Workload & Arm | Turn ms | Cold Resume | Peak Memory | Database Size |
|---|---|---|---|---|
| **W @ 1 · SQLite strict** | **1.05 ms** (vs 1.23 ms, 1.17x) | **1.20 ms** | 8.56 MB | 5.12 KB |
| **W @ 1 · Postgres strict** | **2.12 ms** (vs 2.85 ms, 1.35x) | **7.33 ms** (vs 8.33 ms, 1.14x) | 7.75 MB client | 172 KB |
| **W @ 1,000 · nanocode DO** | **0.92 ms** (vs 110.2 ms W3 — **120x faster!**) | **36.5 ms** (vs 197.5 ms — **5.4x faster**) | **5.83 MiB** isolate (3.17 retained) | **0.54 MB** (1.01 rows/t) |
| **W @ 5,000 · nanocode DO** | **1.69 ms** (was DNF in W3) | **99.3 ms** | **5.83 MiB** isolate (5.04 retained) | **2.60 MB** (1.00 rows/t) |
| **W @ 10,000 · nanocode DO** | **3.11 ms** (was DNF in W3; +0.35 ms over mem) | **176.6 ms** | **7.49 MiB** isolate (7.37 retained · 120.5 MiB headroom) | **5.17 MB** (1.00 rows/t) |
| **W @ 10K · SQLite strict** | 1.10 ms | **27.3 ms** (vs 29.0 ms) | **31.3 MB** | **2.21 MB** |
| **W-compact @ 10K · SQLite strict** | **0.64 ms** | **10.1 ms** | **10.6 MB** | **1.66 MB** |
| **W @ 10K · Postgres strict** | 1.15 ms | **34.7 ms** | **28.7 MB** client | **2.95 MB** |
| **W-compact @ 10K · Postgres strict** | **0.64 ms** | **17.4 ms** | **9.75 MB** client | **2.41 MB** |
| **H @ 10K · SQLite strict** | 1.17 ms | **36.2 ms** (vs 61.1 ms — **1.69x faster**) | **38.8 MB** | 17.1 MB |
| **H @ 10K · Postgres strict** | 1.22 ms | **42.6 ms** (vs 59.4 ms — **1.40x faster**) | **39.1 MB** client | 17.9 MB |
| **T @ 250 / 500 · SQLite strict** | 39.2 / 52.9 ms | **99.6 / 190.5 ms** (vs 434 / 847 ms — **4.36x / 4.45x faster!**) | **79.8 / 129.0 MB** | 148 / 295 MB |
| **T @ 250 / 500 · Postgres strict** | 38.1 / 51.1 ms | **109.8 / 207.0 ms** (vs 332 / 621 ms — **3.02x / 3.00x faster!**) | **80.1 / 132.0 MB** client | 160 / 319 MB |
| **T @ 250 · nanocode DO** | 748 ms | **565.2 ms** (vs 5,439 ms W3 — **9.6x faster!**) | **58.9 MiB** isolate (41.0 retained · 69.1 MiB headroom) | 149 MB (0 violations) |
| **F · SQLite strict** | 8.10 ms (`cost-fast`) | F3: **2.3 ms** (0 dupes); F4a: **0/26** partial; F4b: **1.3 ms** (2/2 intact) | 53.7 MB | 146 KB |
| **DO Crash Parity (`do-crash.json`)** | PASS | **120.8 ms** resume; 0 dupes, 0 missing calls, 0 2 MiB violations | 190.6 MB workerd RSS | `state_parity: true` |

## Disclosed Issue Caught in Wave 4

- **`nanocode DO` Workload `W-compact` (`N=1,000, 5,000, 10,000`) DNF**: Both `ts-do-mem` and `ts-do-gatelog` exited with `rc=1` during `FastClaudeSession.drive` (`nano.js:806` -> `Object.transaction`, `nano.js:3852`) when compaction triggered in the new FastClaude DO lane. All 30 DNF rows are preserved unmodified in `do/results.jsonl` and `SCOREBOARD-do.md`.
