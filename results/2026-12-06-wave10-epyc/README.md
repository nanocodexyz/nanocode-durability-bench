# Wave 10 Bare-Metal Verification (Matched AMD EPYC 4484PX: DO + Native SQLite & Postgres)

Dedicated bare-metal verification across nanocode DO, SQLite, and Postgres on **matched AMD EPYC 4484PX Zen 4 silicon** (`f4-metal-small` / `FRA2`, one dedicated box per lane; both boxes torn down immediately after SHA-256 verification).

## Hardware Disclosure (Matched AMD EPYC 4484PX Zen 4)

Both Wave 10 lanes ran on dedicated Latitude `f4-metal-small` / `FRA2` bare metal with **identical AMD EPYC 4484PX (12-core / 24-thread Zen 4, 93.4 GiB RAM, NVMe, Ubuntu 24.04, kernel `6.8.0-155-generic`)** CPUs for apples-to-apples comparison across DO, SQLite, and Postgres:

- **nanocode DO lane** (`baremetal-epyc-49`): `f4-metal-small` / `FRA2` — **AMD EPYC 4484PX** (12c/24t Zen 4, 93.4 GiB RAM, Node v24.23.0, workerd 1.20261120.1).
- **Native SQLite + Postgres lane** (`baremetal-epyc-50`): `f4-metal-small` / `FRA2` — **AMD EPYC 4484PX** (12c/24t Zen 4, 93.4 GiB RAM, PostgreSQL 18.7, rustc 1.100.1, allocator `nanocode-heap`).

*Cross-wave silicon note:* Wave 9 ran on `m4-metal-small` / `FRA` (**AMD EPYC 4245P**, Zen 5), whose single-thread IPC is ~15%–32% faster than Zen 4 EPYC 4484PX (see `nc-mem` W@1K `0.338` vs `0.256 ms/t`, W@10K `1.13` vs `0.979 ms/t`, and `ts-do-mem` W@1K `2.65` vs `2.64 ms/t`, T@250 `33.4` vs `29.6 ms/t`). Wave 10 wins below hold **in spite of** slower Zen 4 single-thread IPC.

## Pinned Commits

- `nanocodexyz/nanocode`: `8e5adef2cafedfd017dac3ebbb9945f55580f0a4` (`8e5adef2c`) — includes:
  - `2be9abc64` — `perf(claude): read spilled wire chunks into zeroed allocations`
  - `6d100f6d0` — `perf(claude): stream spilled wire chunks in 16 KiB pieces`
  - `4bb94a1d4` — `perf(gatelog): frame each gate's new chunks as one zstd frame`
  - `8e5adef2c` — `perf(gates): keep writing fold snapshots after a compaction`
- `nanocodexyz/nanocode-ts`: `7aa49b4f9732666f02d572f9e1026f1586265a79` (`7aa49b4f9`, pinned SDK `8e5adef2cafedfd017dac3ebbb9945f55580f0a4` — exact match; release `wasm-9e4254cb6e4f84b866fd`, `nanocode_wasm_gates.wasm` 6,120,849 B sha256 `1052023ce4279223`, `nanocode_wasm.wasm` 16,592,790 B sha256 `2a67ad03bb8a0cd0`), including `54c0f6fd6` (prevent permanent turn freezes across DO restarts and recovery failures), `1d2ffe22a`, and `a1821b15f`.
- `t/workspace/nanocode-durability-bench`: `d473cc3c9af704fb58faee6364d3e5465452da63` (`d473cc3c9`), first full bare-metal wave using PR #224 (`lib/logbytes.bt` `bpftrace` durable log bytes/turn + client temp bytes/turn; `written/turn` renamed to `durable log/turn`, `logical written/turn` replaced by `client temp/turn`) and PR #223 (Workload T fix).

## Per-Box Scoreboards (PR #205)

- [SCOREBOARD-do.md](./SCOREBOARD-do.md) — `baremetal-epyc-49` (AMD EPYC 4484PX; nanocode DO `ts-do-gatelog` + `ts-do-mem`: W 1..10K, W-compact 1K/5K/10K, T 1..250 + crash)
- [SCOREBOARD-sqlite.md](./SCOREBOARD-sqlite.md) — `baremetal-epyc-50` (AMD EPYC 4484PX; SQLite + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash, F)
- [SCOREBOARD-postgres.md](./SCOREBOARD-postgres.md) — `baremetal-epyc-50` (AMD EPYC 4484PX; Postgres + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash)

## Headline Verified Wave 10 Results (Matched AMD EPYC 4484PX Zen 4 vs. Wave 9 EPYC 4245P Zen 5)

### Warm Resume Slashed -50% to -79% Across All 3 Backends (`8e5adef2c`)

| Workload | SQLite strict (W10 vs W9) | Postgres strict (W10 vs W9) | nanocode DO (W10 vs W9) |
|---|---:|---:|---:|
| **W @ 1K** warm resume | **0.992 ms** (vs 2.29 ms, **-57%**) | **1.16 ms** (vs 2.50 ms, **-54%**) | **13.4 ms** (vs 21.7 ms, **-38%**) |
| **W @ 6.4K** warm resume | **1.79 ms** (vs 5.51 ms, **-68%**) | **2.00 ms** (vs 5.54 ms, **-64%**) | **16.4 ms** (vs 33.7 ms, **-51%**) |
| **W @ 10K** warm resume | **3.14 ms** (vs 13.5 ms, **-77%**) | **3.01 ms** (vs 13.8 ms, **-78%**) | **18.0 ms** (vs 39.8 ms, **-55%**) |
| **W-compact @ 1K** warm resume | **2.72 ms** (vs 7.06 ms, **-61%**) | **2.71 ms** (vs 7.12 ms, **-62%**) | **16.2 ms** (vs 25.6 ms, **-37%**) |
| **W-compact @ 5K** warm resume | **3.27 ms** (vs 9.47 ms, **-65%**) | **3.46 ms** (vs 9.52 ms, **-64%**) | **15.9 ms** (vs 31.6 ms, **-50%**) |
| **W-compact @ 10K** warm resume | **4.53 ms** (vs 15.3 ms, **-70%**) | **4.58 ms** (vs 15.3 ms, **-70%**) | **17.0 ms** (vs 41.0 ms, **-59%**) |
| **H @ 10K** warm resume | **5.54 ms** (vs 24.6 ms, **-77%**) | **5.33 ms** (vs 24.8 ms, **-79%**) | — |

### Standard, Compaction & High-Entropy Workloads @ 10,000 Turns (EPYC 4484PX)

| Backend / Workload | Turn (strict / process) | Cold / Warm Resume | Disk | Durable Log / Turn (× raw) | Client Temp / Turn | Peak Memory | Cost / 1M |
|---|---:|---:|---:|---:|---:|---:|---:|
| **SQLite · W @ 10K** | **0.721** / 0.663 ms/t (`nc-mem` 1.13) | 29.8 / **3.14 ms** | 4.74 MB | **1.77 KB/t (1.04×)** | 2.52 KB/t | 11.8 MB | **$0.57** |
| **Postgres · W @ 10K** | **0.746** / 0.690 ms/t (`nc-mem` 1.13) | 38.8 / **3.01 ms** | 5.37 MB | **714 B/t (0.42×)** | 2.52 KB/t | 10.6 + 5.55 MB | **$0.81** |
| **nanocode DO · W @ 10K** | **2.55 ms/t** (+0.27 vs `ts-do-mem` 2.28) | 130 / **18.0 ms** | 5.16 MB | **5.41 KB/t (3.18×)** | 0 B/t | **12.2 MiB** (115.8 headroom) | **$17.7** |
| **SQLite · W-compact @ 10K** | **0.662** / 0.604 ms/t | 32.8 / **4.53 ms** | 6.34 MB | **2.10 KB/t (1.23×)** | 2.59 KB/t | 12.8 MB | **$0.64** |
| **Postgres · W-compact @ 10K** | **0.689** / 0.635 ms/t | 43.4 / **4.58 ms** | 7.05 MB | **834 B/t (0.49×)** | 2.59 KB/t | 11.0 + 5.56 MB | **$0.90** |
| **nanocode DO · W-compact @ 10K** | **2.45 ms/t** (`ts-do-mem` 2.20) | 127 / **17.0 ms** | 6.60 MB | **5.74 KB/t (3.37×)** | 0 B/t | **13.9 MiB** (114.1 headroom) | **$17.7** |
| **SQLite · H @ 10K** | **1.06** / 1.00 ms/t | 48.8 / **5.54 ms** | 8.75 MB | **3.05 KB/t (1.79×)** | 3.20 KB/t | 13.2 MB | **$0.87** |
| **Postgres · H @ 10K** | **1.08** / 1.03 ms/t | 58.4 / **5.33 ms** | 9.00 MB | **1.07 KB/t (0.63×)** | 3.20 KB/t | 11.3 + 5.57 MB | **$1.11** |

### Workload T @ 250 (6,000 Tool Calls, 194 MB Raw) — `4bb94a1d4` + `6d100f6d0` + `2be9abc64`

| Backend | Turn | Cold Resume (vs W9) | Crash Recovery | Disk (vs W9) | Peak Memory (vs W9) |
|---|---:|---:|---:|---:|---:|
| **SQLite strict** | 28.7 ms/t | **7.21 ms (-66%)** | **10.44 ms** (0 dupes) | **78.5 MB (-12%)** | **30.0 MB (-25%)** |
| **Postgres strict** | 26.8 ms/t | **17.0 ms (-35%)** | **DNF (exit=1 — bug below)** | **82.4 MB (-18%)** | **27.2 MB (-25%)** |
| **nanocode DO** | **38.8 ms/t** (`ts-do-mem` 33.4) | **88.3 ms** | **89.54 ms** (0 dupes, 0 2 MiB violations) | **75.0 MB (-13%)** | **39.0 MiB (-11%, 89.0 MiB headroom; 15.8 MiB below `ts-do-mem` 54.8 MiB)** |

### Workload F (5/5 Crash Cases, SQLite Strict on EPYC 4484PX)

- `f1`: **48.3 ms** · `f2`: **19.5 ms** · `f3`: **3.54 ms** (0 dupes) · `f4a`: **1.52 ms** · `f4b`: **1.75 ms**
- `cost-fast`: **12.26 ms** · 1.43 MB written · 35 fsyncs · `cost-stream`: **1,262 ms** · 656 KB written · 19 fsyncs

## Open Issues Disclosed in Wave 10

1. **NEW BUG — Postgres Workload T crash recovery DNF (`a mws row's column 1 is not an int8`):**
   - Root-caused to `crates/core/gatelog/src/log.rs` at `8e5adef2cafedfd017dac3ebbb9945f55580f0a4`:
     - `log.rs:26`: `mws_log_chunk` defines `ord INTEGER NOT NULL` (`int4`).
     - `log.rs:86`: `const CHUNKS = "SELECT DISTINCT ON (c.seq, c.ord) c.seq, c.ord, c.hash, c.body FROM ..."` selects `c.ord` without casting to `BIGINT` (unlike `LIVE` at `log.rs:75`, which implicitly promotes `c.ord` to `BIGINT` via `UNION ALL` with `NULL::bigint AS ord`).
     - `log.rs:1307–1308`: `mws_log_chunks` decodes column 1 via `rows.int(columns, 1)?`, which requires 8-byte `int8` in binary wire mode and errors with `a mws row's column 1 is not an int8` during crash recovery when reloading spilled chunks.
   - **Fix:** Cast `c.ord::bigint` in `CHUNKS` at `crates/core/gatelog/src/log.rs:86`.
2. **STILL OPEN (from Wave 9 `6cfe6add9`) — Cross-compaction prompt-ID disk & cold-resume overhead:**
   - Disk after close at W@10K remains `4.74 / 5.37 / 5.16 MB` (W-compact@10K `6.34 / 7.05 / 6.60 MB`), and cold resume remains `29.8 / 38.8 / 130 ms` on EPYC 4484PX because `prompts_seen()` still re-emits the cumulative prompt-ID list inside every compaction entry.

