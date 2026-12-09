# Wave 6 Bare-Metal Verification (AMD EPYC 4484PX)

Dedicated bare-metal Latitude `f4-metal-small` (AMD EPYC 4484PX 12c/24t, 96 GiB RAM, NVMe, Ubuntu 24.04, PostgreSQL 18.7, Node 24.23.0, workerd 1.20261120.1) verification across SQLite, Postgres, and nanocode DO (one dedicated box per lane; both boxes torn down immediately after sha256 verification).

## Pinned Commits

- `nanocodexyz/nanocode`: `48eee27151c6635838a654cefd952a88ef8f5a48` (`48eee2715`)
- `nanocodexyz/nanocode-ts`: `aadafdf35d54a0eb0e1a0141584a83eef90e3cbb` (`aadafdf35`, pinned SDK `48eee2715`)
- `t/workspace/nanocode-durability-bench`: `c9832f731` (unified 200K auto-compaction PR #209 + per-box scoreboards PR #205)

## Per-Box Scoreboards (PR #205)

- [SCOREBOARD-sqlite.md](./SCOREBOARD-sqlite.md) — `baremetal-epyc-65` (SQLite + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash, F)
- [SCOREBOARD-postgres.md](./SCOREBOARD-postgres.md) — `baremetal-epyc-65` (Postgres + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash)
- [SCOREBOARD-do.md](./SCOREBOARD-do.md) — `baremetal-epyc-64` (nanocode DO `ts-do-gatelog` + `ts-do-mem`: W 1..10K, W-compact 1K/5K/10K, T 1..250 + crash)

## Headline Verified Wave 6 vs. Wave 5 Deltas

| Lane / Workload | Wave 6 (EPYC 4484PX) | Wave 5 (EPYC 4484PX) | Delta (W6 vs W5) |
|---|---:|---:|---:|
| **nanocode DO** · W @ 10K turn / cold resume / warm resume | **2.42 ms/t** / **122 ms** / **40.6 ms** | 2.55 ms/t / 131 ms / 50.2 ms | **-5.1% / -6.9% / -19.1%** |
| **nanocode DO** · W @ 10K disk / isolate peak / cost | **2.14 MB** / **13.3 MiB** / **$17.9/1M** | 2.14 MB / 13.2 MiB / $17.9/1M | Flat / +0.8% / Flat |
| **nanocode DO** · W-compact @ 10K turn / cold resume / isolate peak | **2.36 ms/t** / **118 ms** / **12.9 MiB** | 2.33 ms/t / 124 ms / 13.2 MiB | +1.3% / **-4.8%** / **-2.3%** |
| **nanocode DO** · Workload T @ 250 (6K calls) turn / cold resume | **58.1 ms/t** / **124 ms** (crash 98 ms) | 59.4 ms/t / 118 ms (crash 95 ms) | **-2.2%** / +5.1% |
| **nanocode DO** · Workload T @ 250 peak / retained isolate | **51.1 MiB** peak / **27.6 MiB** retained (76.9 MiB headroom) | 46.4 MiB peak / 31.6 MiB retained | +10.3% peak / **-12.7% retained** (-39.9% peak vs W4C) |
| **SQLite strict** · W @ 10K overhead / cold resume / disk | **0.284 ms/t** / **11.1 ms** / **1.91 MB** | 0.284 ms/t / 11.4 ms / 1.91 MB | Flat / **-2.6%** / Flat |
| **SQLite process** · W @ 10K overhead / cold resume / cost | **0.231 ms/t** / **10.8 ms** / **$0.30/1M** | 0.230 ms/t / 11.5 ms / $0.31/1M | +0.4% / **-6.1%** / **-3.2%** |
| **SQLite strict** · W-compact @ 10K turn / disk / peak RAM | **0.655 ms/t** / **1.97 MB** / **11.8 MB** | 0.631 ms/t / 1.97 MB / 12.0 MB | +3.8% / Flat / **-1.7%** |
| **SQLite strict** · H @ 10K overhead / disk / peak RAM | **0.422 ms/t** / **5.95 MB** / **13.1 MB** | 0.426 ms/t / 5.95 MB / 13.3 MB | **-0.9%** / Flat / **-1.5%** |
| **Postgres strict** · W @ 10K overhead / cold resume / disk | **0.357 ms/t** / **29.6 ms** / **2.42 MB** | 0.333 ms/t / 28.7 ms / 2.42 MB | +7.2% / +3.1% / Flat |
| **Postgres strict** · W-compact @ 10K turn / disk | **0.688 ms/t** / **2.46 MB** | 0.664 ms/t / 2.47 MB | +3.6% / **-0.4%** |
| **Postgres strict** · H @ 10K overhead / disk | **0.462 ms/t** / **6.05 MB** | 0.476 ms/t / 6.05 MB | **-2.9%** / Flat |
| **SQLite strict** · Workload T @ 250 turn / cold resume | **38.7 ms/t** / **32.0 ms** | 36.5 ms/t / 31.6 ms | **+6.0%** (+39.1% vs W4C 27.8 ms/t) |
| **Postgres strict** · Workload T @ 250 turn / cold resume | **36.3 ms/t** / **56.3 ms** | 33.9 ms/t / 53.4 ms | **+7.2%** (+41.4% vs W4C 25.7 ms/t) |
| **SQLite strict** · Workload F (all 5 crash cases) | **5/5 PASS** (f1 48.3 ms, f2 20.4 ms, f3 4.23 ms 0 dupes, f4a 1.87 ms, f4b 1.88 ms) | 5/5 PASS | Clean |

## Disclosed Nuances & Regressions

1. **Native Workload T @ 250 turn-latency regression (still open):** SQLite strict (`38.7 ms/turn`, +6.0% vs Wave 5 / +39.1% vs Wave 4C `27.8 ms/turn`) and Postgres strict (`36.3 ms/turn`, +7.2% vs Wave 5 / +41.4% vs Wave 4C `25.7 ms/turn`) remain regressed on heavy 24-tool-call turns while cold resume and peak memory stayed flat (`32.0 ms` / `42.6 MB` SQLite; `56.3 ms` / `39.2 MB` Postgres client).
2. **nanocode DO Workload T @ 250 isolate peak vs. retained:** Peak isolate memory ticked up from `46.4 MiB` (Wave 5) to `51.1 MiB` (+4.8 MiB, still **-39.9%** vs Wave 4C's `85.0 MiB` with `76.9 MiB` headroom under Cloudflare's 128 MiB limit), while retained memory dropped **-12.7%** (`31.6 -> 27.6 MiB`) and turn latency improved **-2.2%** (`59.4 -> 58.1 ms/turn`).
3. **`ts-do-mem` DNF at N >= 1,000:** The unpersisted in-memory TypeScript DO control arm still fails on Workload W (`N = 1,000, 6,400, 10,000`) and W-compact (`1K/5K/10K`) with a WebAssembly trap in `nano.js`. Durable `ts-do-gatelog` passed every Workload W, W-compact, and Workload T point with 0 errors and 0 losses.
4. **`nc-mem` W-compact unmeasured overhead:** Per PR #205, `nc-mem` runs without compaction persistence (`1.19 ms/turn`, `39.1 MB` at 10K) so durable SQLite (`0.655 ms`) and Postgres (`0.688 ms`) run faster than in-memory and durability overhead is reported as unmeasured.
