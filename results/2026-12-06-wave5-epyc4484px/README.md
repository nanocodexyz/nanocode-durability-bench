# Wave 5 Bare-Metal Verification (AMD EPYC 4484PX)

Dedicated bare-metal Latitude `f4-metal-small` (AMD EPYC 4484PX 12c/24t, 96 GiB RAM, NVMe, Ubuntu 24.04, PostgreSQL 18.7, Node 24.23.0, workerd 1.20261120.1) verification across SQLite, Postgres, and nanocode DO (one dedicated box per lane; both boxes torn down immediately after sha256 verification).

## Pinned Commits

- `nanocodexyz/nanocode`: `182452bf044125a8774446ffb5f02c66e3b6635f` (`182452bf0`)
- `nanocodexyz/nanocode-ts`: `efb5b1b6d73fc398beadff62ebd6604f7cff2198` (`efb5b1b6d`, pinned SDK `182452bf0`)
- `t/workspace/nanocode-durability-bench`: `1edbac4` (PR #209 unified 200K auto-compaction + PR #210 + PR #211)

## Per-Box Scoreboards (PR #205)

- [SCOREBOARD-sqlite.md](./SCOREBOARD-sqlite.md) — `baremetal-epyc-63` (SQLite + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash, F)
- [SCOREBOARD-postgres.md](./SCOREBOARD-postgres.md) — `baremetal-epyc-63` (Postgres + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash)
- [SCOREBOARD-do.md](./SCOREBOARD-do.md) — `baremetal-epyc-62` (nanocode DO `ts-do-gatelog` + `ts-do-mem`: W 1..10K, W-compact 1K/5K/10K, T 1..250 + crash)

## Headline Verified Wave 5 vs. Wave 4C Deltas

| Lane / Workload | Wave 5 (EPYC 4484PX) | Wave 4C (EPYC 4484PX) | Delta |
|---|---:|---:|---:|
| **nanocode DO** · Workload T @ 250 (6K calls) peak isolate | **46.4 MiB** (31.6 MiB retained, 81.6 MiB headroom) | 85.0 MiB | **-45.4%** |
| **nanocode DO** · Workload T @ 250 turn / resume | **59.4 ms/t** / **118 ms** (crash 95 ms) | 65.7 ms/t / 121 ms | **-9.6% / -2.7%** |
| **nanocode DO** · W @ 10K turn / disk / cost | **2.55 ms/t** / **2.14 MB** / **$17.9/1M** | 2.75 ms/t / 2.36 MB / $17.8/1M | **-7.3% / -9.3%** |
| **nanocode DO** · W-compact @ 10K turn / disk | **2.33 ms/t** / **2.16 MB** | 2.54 ms/t / 2.32 MB | **-8.3% / -6.9%** |
| **SQLite strict** · W @ 10K overhead / raw write | **0.284 ms/t** / **5.55 KB/t** | 0.443 ms/t / 8.14 KB/t | **-35.9% / -31.8%** |
| **SQLite process** · W @ 10K overhead / raw write | **0.230 ms/t** / **662 B/t** | 0.396 ms/t / 3.22 KB/t | **-41.9% / -79.4%** |
| **SQLite strict** · W-compact @ 10K turn / raw write | **0.631 ms/t** / **5.57 KB/t** | 0.738 ms/t / 8.31 KB/t | **-14.5% / -33.0%** |
| **SQLite strict** · H @ 10K disk | **5.95 MB** ($595/1M sessions/mo) | 9.02 MB ($902) | **-34.0%** |
| **Postgres strict** · W @ 10K overhead | **0.333 ms/t** | 0.494 ms/t | **-32.6%** |
| **Postgres strict** · W-compact @ 10K turn | **0.664 ms/t** | 0.770 ms/t | **-13.8%** |
| **Postgres strict** · H @ 10K disk | **6.05 MB** ($908/1M sessions/mo) | 9.11 MB ($1,366) | **-33.6%** |
| **SQLite strict** · Workload T @ 250 turn / resume | **36.5 ms/t** / **31.6 ms** | 27.8 ms/t / 31.3 ms | **+31.1% regression** |
| **Postgres strict** · Workload T @ 250 turn / resume | **33.9 ms/t** / **53.4 ms** | 25.7 ms/t / 53.3 ms | **+32.1% regression** |
| **SQLite strict** · Workload F (all 5 crash cases) | **5/5 PASS** (f1 48.8 ms, f2 20.2 ms, f3 3.99 ms 0 dupes, f4a 1.92 ms, f4b 1.93 ms) | 5/5 PASS | Clean |

## Disclosed Nuances & Regressions

1. **Native Workload T @ 250 turn-latency regression:** Both SQLite strict (+31.1%, 27.8 -> 36.5 ms/turn) and Postgres strict (+32.1%, 25.7 -> 33.9 ms/turn) regressed on heavy-tool Workload T turn latency vs. Wave 4C while cold resume and peak memory stayed flat (~31.6 ms / 42.1 MB SQLite; ~53.4 ms / 39.1 MB Postgres).
2. **`ts-do-mem` DNF at N >= 1,000:** The unpersisted in-memory TypeScript DO control arm failed on Workload W (N = 1,000, 6,400, 10,000) and W-compact (1K/5K/10K) with a WebAssembly trap in `nano.js` (`Object.enter` / `Object.send`). Durable `ts-do-gatelog` passed every Workload W, W-compact, and Workload T point with 0 errors and 0 losses.
3. **`nc-mem` W-compact unmeasured overhead:** Per PR #205, `nc-mem` runs without compaction persistence (1.17 ms/turn, 39.0 MB at 10K) so durable SQLite (0.631 ms) and Postgres (0.664 ms) run faster than in-memory and durability overhead is reported as unmeasured.
