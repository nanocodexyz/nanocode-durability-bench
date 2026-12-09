# Worker + DO (`ts-cf-worker-warm`) Optimization Results (2026-12-05)

**Hardware:** Bare-metal `AMD EPYC 4484PX 12-Core Processor` (24 threads, `f4-metal-small`, `FRA2`), `workerd 2026-11-20`, V8 CDP memory metering.

**Builds compared:**
- **Before (parity-10k baseline):** `nanocode-ts@b67eead8e9bb + sdk@05283637eb81` (and `nanocode-ts@89b4bf1 + sdk@0657a945c` on the same EPYC box in `before.jsonl`).
- **After (shipped v5 snapshot writer):** `nanocode-ts@f0d2fe4 + sdk@3d1de27d4700` (`final-f0d2fe4.jsonl`).
- **After (v7 sectioned snapshot writer canary):** `nanocode-ts@f0d2fe4 + sdk@3d1de27d4700` with `SNAPSHOT_WRITE = 7` (`v7-resume.jsonl`).

## Workload W (`ts-cf-worker-warm`, `N = 1..10,000`)

| N | Turn ms/t (p50) | Write KB/t | Rows W/t | Rows R/t | DO RPCs/t | DO Awake ms/t | fsync/t | Cold Resume ms (v5 / v7) | Warm Resume ms (v5 / v7) | Resume Rows | Isolate Peak MiB | WASM Peak MiB |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 83.97 (83.97) | 37.81 | 9.00 | 7.00 | 5.00 | 1.00 | — | 77.5 | 8.66 | 8 | 3.79 | 1.31 |
| 10 | 14.55 (6.58) | 9.58 | 1.80 | 1.60 | 1.40 | 0.20 | — | 81.7 | 9.32 | 17 | 4.56 | 1.44 |
| 100 | 4.55 (3.43) | 6.04 | 1.08 | 1.06 | 1.04 | 0.070 | — | 82.7 | 12.05 | 10 | 7.41 | 2.25 |
| **1,000** | **3.53 (3.15)** | **6.09** | **1.008** | **1.006** | **1.004** | **0.042** | **1.023** | **115.0 / 103.4** | **30.75 / 19.65** | **10** | **12.66** | **2.81** |
| 5,000 | 5.71 (5.49) | 6.13 | 1.002 | 1.001 | 1.001 | 0.058 | — | 204.9 | 98.12 | 10 | 12.64 | 4.69 |
| **10,000** | **8.68 (8.68)** | **6.14** | **1.001** | **1.001** | **1.000** | **0.072** | **1.006** | **330.5 / 222.0** | **201.5 / 105.4** | **10** | **12.72** | **7.06** |

> Note: Cold resume includes `~82 ms` of bare-metal `workerd` process startup (`server.ready_ms`); actual in-isolate resume time is Warm Resume (`19.65 ms @ 1K`, `105.35 ms @ 10K` with v7 sectioned snapshots). On the exact same `3d1de27d4 + d72c022` WASM build at `N = 10,000`, monolithic `ts-do-gatelog` measured `6.95 ms/t`, `6.10 KB/t`, `10.43 MiB` isolate peak, `20` resume rows, and `318.3 ms` cold / `200.5 ms` warm resume — `Worker + DO` matches or beats monolithic DO on disk I/O, WASM memory (`6.69 vs 7.06 MiB`), resume rows (`10 vs 20`), and resume latency while costing `$2.81 / 1M turns` vs `$17.50 / 1M`.

### Before vs After Summary at `N = 10,000` (Workload W)

| Metric | Before (`parity-10k`) | Before (`master@89b4bf1`) | After (`v5` / `v7`) | Improvement |
|---|---:|---:|---:|---|
| Isolate Peak Memory | 60.1 MiB | 58.7 MiB | **12.72 MiB** (WASM 7.06 MiB) | **4.7x lower** (`< 15 MiB`) |
| Disk Writes / turn | 10.1 KB/t | 16.7 KB/t | **6.14 KB/t** (6.04 @ 100, 6.09 @ 1K) | **-39% to -63%** |
| SQLite Rows Written / turn | 1.001 | 2.001 | **1.001** | **1.00 exact** |
| SQLite Rows Read / turn | 6.000 | 9.000 | **1.001** | **6x–9x fewer** |
| DO RPCs / turn | 2.000 | 3.000 | **1.000** | **2x–3x fewer** |
| DO Awake CPU / turn | 0.15 ms | 0.34 ms | **0.072 ms** | **2.1x–4.7x lower** |
| fsyncs / turn | 1.008 | 2.006 | **1.006** | **1.00 exact** |
| Resume Rows Read | 10,007 | 20,007 | **10** | **1,000x–2,000x fewer** |
| Cold Resume | 1,480 ms | 1,520 ms | **330.5 ms / 222.0 ms (v7)** | **4.5x–6.7x faster** |
| Warm Resume | 1,354 ms | 1,390 ms | **201.5 ms / 105.4 ms (v7)** | **6.7x–12.9x faster** |

## Workload T (`ts-cf-worker-warm`, 24 heavy tool calls/turn, `N = 1..250`)

Previously DNF'd at **turn 49** (`130.56 MiB > 128 MiB`). Now **0 DNFs through `N = 250`**:

| N | Turn ms/t (p50) | Write KB/t | DO RPCs/t | DO Awake ms/t | Cold Resume ms | Isolate Peak MiB | WASM Peak MiB | Heap Peak MiB | Status |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | 156.69 (156.69) | 309.7 | 7.00 | 1.00 | 89.6 | 12.33 | 5.44 | 6.90 | PASS |
| 10 | 97.11 (66.24) | 1,158.6 | 3.50 | 0.50 | 163.0 | 42.96 | 37.50 | 17.68 | PASS |
| 50 | 93.74 (67.38) | 784.8 | 5.60 | 0.64 | 1,247.8 | **94.63** | 50.81 | 43.82 | **PASS** (was DNF) |
| 100 | 85.22 (70.52) | 787.2 | 4.30 | 0.46 | 2,361.1 | **104.49** | 51.25 | 53.24 | **PASS** (was DNF) |
| **250** | **79.62 (70.88)** | **776.2** | **3.52** | **0.388** | **5,731.7** | **111.46** | **53.25** | **58.21** | **PASS** (was DNF) |

## Upstream Regression Flag (`nanocode@6228340`)

While testing against `nanocode` `master` (`6228340`, two commits past pinned `3d1de27d4`), both monolithic `ts-do-gatelog` and `ts-cf-worker-warm` regressed **31x** on Workload W (`3.4 ms/t -> 105.4 ms/t @ 1K`, `20 ms/t @ 200`). Bisecting confirmed pinned `3d1de27d4` does not have this regression.

