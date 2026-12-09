# Wave 7 Bare-Metal Verification (Mixed EPYC: 4484PX DO + 4245P Native)

Dedicated bare-metal verification across nanocode DO, SQLite, and Postgres (one dedicated box per lane; both boxes torn down immediately after SHA-256 verification).

## Hardware Disclosure (Mixed EPYC)

- **nanocode DO lane** (`baremetal-epyc-66`): Latitude `f4-metal-small` / `FRA2` — **AMD EPYC 4484PX** (12c/24t, 93.4 GiB RAM, NVMe, Ubuntu 24.04, Node v24.23.0, workerd 1.20261120.1). **Exact same CPU as Wave 6 (apples-to-apples).**
- **Native SQLite + Postgres lane** (`baremetal-epyc-67`): Latitude `m4-metal-small` / `FRA` — **AMD EPYC 4245P** (6c/12t, 46.2 GiB RAM, NVMe, Ubuntu 24.04, PostgreSQL 18.7, rustc 1.100.1). Used as fallback after `f4-metal-small` was out of stock across 6 regions (`FRA2`, `NYC`, `DAL`, `LON`, `CHI`, `ASH`). Native latency gains reflect both Wave 7 algorithmic fixes (`377bbe493` one-pass tool text, `65d05af6d` serde_json 8-byte scan, `d08582a77` rolling delta-window reset) and EPYC 4245P vs. 4484PX single-core characteristics.

## Pinned Commits

- `nanocodexyz/nanocode`: `d08582a77ee9d8b675be1b450aa0ba20d764100a` (`d08582a77`)
- `nanocodexyz/nanocode-ts`: `9fe9ac7ceb750c6b03b5a1ed8ace6d2491930022` (`9fe9ac7ce`, pinned SDK `d08582a77` — exact match to `nanocode` master)
- `t/workspace/nanocode-durability-bench`: `5c97e53c733cec1461ada1161037e4928360170c` (`5c97e53c7`, unified 200K auto-compaction PR #209 + per-box scoreboards PR #205)

## Per-Box Scoreboards (PR #205)

- [SCOREBOARD-do.md](./SCOREBOARD-do.md) — `baremetal-epyc-66` (AMD EPYC 4484PX; nanocode DO `ts-do-gatelog` + `ts-do-mem`: W 1..10K, W-compact 1K/5K/10K, T 1..250 + crash)
- [SCOREBOARD-sqlite.md](./SCOREBOARD-sqlite.md) — `baremetal-epyc-67` (AMD EPYC 4245P; SQLite + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash, F)
- [SCOREBOARD-postgres.md](./SCOREBOARD-postgres.md) — `baremetal-epyc-67` (AMD EPYC 4245P; Postgres + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash)

## Headline Verified Wave 7 vs. Wave 6 Deltas

### nanocode DO Lane (AMD EPYC 4484PX — exact apples-to-apples vs. Wave 6)

| Workload / Metric | Wave 7 (EPYC 4484PX) | Wave 6 (EPYC 4484PX) | Delta (W7 vs W6) |
|---|---:|---:|---:|
| **W @ 10K** · turn / overhead / cold resume / warm resume | **2.49 ms/t** / **+0.228 ms/t** / **120 ms** / **37.1 ms** | 2.42 ms/t / DNF / 122 ms / 40.6 ms | +2.9% / **Restored** / **-1.6%** / **-8.6%** |
| **W @ 10K** · disk / isolate peak (retained) / cost | **2.15 MB** / **12.7 MiB** (5.72 ret) / **$17.6/1M** | 2.14 MB / 13.3 MiB (6.26 ret) / $17.9/1M | +0.5% / **-4.5%** / **-1.7%** |
| **W-compact @ 10K** · turn / overhead / cold resume / warm resume | **2.40 ms/t** / **+0.226 ms/t** / **117 ms** / **33.2 ms** | 2.36 ms/t / DNF / 118 ms / 35.2 ms | +1.7% / **Restored** / **-0.8%** / **-5.7%** |
| **W-compact @ 10K** · disk / isolate peak (retained) / cost | **2.17 MB** / **12.7 MiB** (5.72 ret) / **$17.6/1M** | 2.16 MB / 12.9 MiB (5.83 ret) / $17.8/1M | +0.5% / **-1.6%** / **-1.1%** |
| **Workload T @ 250** (6K calls) · turn / cold resume / crash | **53.4 ms/t** / **123.7 ms** / **97.2 ms** | 58.1 ms/t / 124.1 ms / 98.5 ms | **-8.1%** / -0.3% / **-1.3%** |
| **Workload T @ 250** · disk / isolate peak (retained) | **86.2 MB** / **58.6 MiB** (29.8 ret, 69.4 MiB headroom) | 89.8 MB / 51.1 MiB (27.6 ret) | **-4.0%** / +14.7% peak |
| **Control arm `ts-do-mem`** · W@1K / W@10K / W-compact@10K / T@250 | **2.62 / 2.26 / 2.17 / 47.1 ms/t** (all PASS) | DNF at N>=1000 (WASM trap) | **FIXED (0 traps)** |

### Native SQLite + Postgres Lane (AMD EPYC 4245P fallback vs. Wave 6 EPYC 4484PX)

| Lane / Workload | Wave 7 (EPYC 4245P) | Wave 6 (EPYC 4484PX) | Delta (W7 vs W6, cross-CPU) |
|---|---:|---:|---:|
| **SQLite strict** · Workload T @ 250 turn / cold resume / crash | **21.9 ms/t** / **21.8 ms** / **8.10 ms** | 38.7 ms/t / 32.0 ms / 12.8 ms | **-43.3%** (**-21.1%** vs W4C) / **-31.8%** / **-36.5%** |
| **Postgres strict** · Workload T @ 250 turn / cold resume / crash | **21.8 ms/t** / **31.2 ms** / **13.5 ms** | 36.3 ms/t / 56.3 ms / 26.9 ms | **-40.1%** (**-15.4%** vs W4C) / **-44.5%** / **-49.9%** |
| **SQLite strict** · W @ 10K turn / cold resume / disk / cost | **0.930 ms/t** (`nc-mem` 0.973) / **8.02 ms** / **1.91 MB** / **$0.37/1M** | 1.460 ms/t / 11.1 ms / 1.91 MB / $0.41/1M | **-36.3%** / **-27.7%** / Flat / **-9.8%** |
| **SQLite process** · W @ 10K turn / cold resume / cost | **0.898 ms/t** / **7.98 ms** / **$0.27/1M** | 1.410 ms/t / 10.8 ms / $0.30/1M | **-36.3%** / **-26.1%** / **-10.0%** |
| **SQLite strict** · W-compact @ 10K turn / cold resume / disk / peak RAM | **0.544 ms/t** / **10.3 ms** / **1.97 MB** / **11.9 MB** | 0.655 ms/t / 14.8 ms / 1.97 MB / 11.8 MB | **-16.9%** / **-30.4%** / Flat / +0.8% |
| **SQLite strict** · H @ 10K turn / cold resume / disk / peak RAM | **0.992 ms/t** / **20.2 ms** / **5.95 MB** / **13.3 MB** | 1.610 ms/t / 30.6 ms / 5.95 MB / 13.1 MB | **-38.4%** / **-34.0%** / Flat / +1.5% |
| **Postgres strict** · W @ 10K turn / cold resume / disk / cost | **0.961 ms/t** (`nc-mem` 0.973) / **14.7 ms** / **2.42 MB** / **$0.91/1M** | 1.520 ms/t / 29.6 ms / 2.42 MB / $1.07/1M | **-36.8%** / **-50.3%** / Flat / **-15.0%** |
| **Postgres strict** · W-compact @ 10K turn / cold resume / disk | **0.566 ms/t** / **17.3 ms** / **2.47 MB** | 0.688 ms/t / 33.3 ms / 2.46 MB | **-17.7%** / **-48.0%** / +0.4% |
| **Postgres strict** · H @ 10K turn / overhead / cold resume / disk | **1.02 ms/t** (+0.039 ms/t) / **27.8 ms** / **6.06 MB** | 1.64 ms/t (+0.462 ms/t) / 49.1 ms / 6.05 MB | **-37.8%** / **-43.4%** / +0.2% |
| **SQLite strict** · Workload F (all 5 crash cases) | **5/5 PASS** (f1 45.6 ms, f2 17.0 ms, f3 2.48 ms 0 dupes, f4a 1.00 ms, f4b 1.06 ms; cost-fast 8.69 ms / 1.25 MB / 35 fsyncs; cost-stream 1,259 ms / 380 KB / 19 fsyncs) | 5/5 PASS | Clean |

## Key Fixes Verified & Disclosed Nuances

1. **FIXED — Native Workload T @ 250 regression completely resolved (beats Wave 4C):** SQLite strict dropped from `38.7` to **21.9 ms/turn** (**-43.3%** vs. Wave 6; **-21.1%** faster than Wave 4C's `27.8 ms/turn`), and Postgres strict dropped from `36.3` to **21.8 ms/turn** (**-40.1%** vs. Wave 6; **-15.4%** faster than Wave 4C's `25.7 ms/turn`). Cold resume fell to **21.8 ms** (SQLite) and **31.2 ms** (Postgres), and crash recovery fell to **8.10 ms** and **13.5 ms**.
2. **FIXED — `ts-do-mem` WebAssembly trap at N >= 1,000 completely resolved:** `ts-do-mem` passed every point through `N = 10,000` (`W@1K` 2.62 ms/t, `W@10K` 2.26 ms/t, `W-compact@10K` 2.17 ms/t, `T@250` 47.1 ms/t), restoring direct durability overhead measurement on Cloudflare Durable Objects: **+0.228 ms/turn** on W@10K (+0.302 ms/t at 1K) and **+0.226 ms/turn** on W-compact@10K.
3. **IMPROVED — nanocode DO Workload T @ 250 speed & disk:** Turn latency dropped **-8.1%** (`58.1 -> 53.4 ms/turn`, **14.0x** faster than the 748 ms baseline), warm resume on W@10K dropped **-8.6%** (`40.6 -> 37.1 ms`), and Workload T@250 disk dropped **-4.0%** (`89.8 -> 86.2 MB`) via zstd level-3 gate compression (`51366f65e`) + rolling delta-window reset (`d08582a77`).
4. **DISCLOSED — Mixed hardware across lanes:** DO ran on AMD EPYC 4484PX (`f4-metal-small/FRA2`, apples-to-apples with Wave 6), while native SQLite/Postgres ran on AMD EPYC 4245P (`m4-metal-small/FRA`) because `f4-metal-small` was out of stock across 6 Latitude regions.
5. **DISCLOSED — nanocode DO Workload T @ 250 isolate peak uptick (`51.1 -> 58.6 MiB`):** Peak isolate memory rose +7.5 MiB vs. Wave 6 (`29.8 MiB` retained vs. `27.6 MiB` W6), while still holding **69.4 MiB headroom** under Cloudflare's 128 MiB limit and remaining **-31.0%** below Wave 4C's `85.0 MiB`. Standard W@10K isolate peak dropped **-4.5%** (`13.3 -> 12.7 MiB`, `115.3 MiB` headroom).
6. **DISCLOSED — Durable SQLite/Postgres beat `nc-mem` at N = 10,000 on Workload W:** On EPYC 4245P, durable SQLite strict (`0.930 ms/t`) and Postgres strict (`0.961 ms/t`) run slightly faster than unpersisted `nc-mem` (`0.973 ms/t`, which holds 38.3 MB uncompacted heap vs. 10.5–11.5 MB), so the scoreboard marks W@10K overhead `-` (direct overhead at N = 1,000 is `+0.713 ms/t` SQLite and `+0.677 ms/t` Postgres).
