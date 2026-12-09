# Wave 11 Bare-Metal Verification (Matched AMD EPYC 4484PX: DO + Native SQLite & Postgres)

Dedicated bare-metal verification across nanocode DO, SQLite, and Postgres on **matched AMD EPYC 4484PX Zen 4 silicon** (`f4-metal-small` / `FRA2`, identical CPU/kernel to Wave 10 for apples-to-apples delta attribution; box torn down immediately after SHA-256 verification).

## Hardware Disclosure (Matched AMD EPYC 4484PX Zen 4)

All three Wave 11 lanes ran sequentially on a single dedicated Latitude `f4-metal-small` / `FRA2` bare-metal host (`baremetal-epyc-51`) with **AMD EPYC 4484PX (12-core / 24-thread Zen 4, 93.4 GiB RAM, NVMe, Ubuntu 24.04, kernel `6.8.0-155-generic`)** — matching Wave 10 silicon identically:

- **Native SQLite + Postgres lanes:** PostgreSQL 18.7, rustc 1.100.1, allocator `nanocode-heap`.
- **nanocode DO lane:** Node v24.23.0, workerd 1.20261120.1, `nanocode_wasm_gates.wasm` (6,144,141 B, sha256 `58df1a5f6d285475`), `nanocode_wasm.wasm` (16,613,503 B, sha256 `0c13429a99e7db7e`).

## Pinned Commits

- `nanocodexyz/nanocode`: `9cd3ce15474d0d2dddf30a1f2b58d905a9f95272` (`9cd3ce154`) — includes:
  - `4e7242b40` — `perf(gatelog): retire a session's gates below its compaction root in the compaction's own write` (in `sqlite.rs`; covers SQLite & DO)
  - `691d6829a` — `perf(gatelog): keep each session's delta window in one reused buffer`
  - `a025a9f03` — `fix(gatelog): cast mws_log_chunk.ord to bigint in CHUNKS query` (fixes Wave 10 Postgres Workload T crash recovery DNF)
  - `9cd3ce154` — `fix(pi,claude,codex): fail fast when pinned hand is disconnected or exposes zero tools`
- `nanocodexyz/nanocode-ts`: `6f0db6ee6dea79388d135194ae00cd93d8673cea` (`6f0db6ee6`, exact `sdk-revision.json` pin `9cd3ce15474d0d2dddf30a1f2b58d905a9f95272`; release `wasm-f4ba0afb0dcf1f861676`), including `d73c1b4a6` (binary event frame lazy parsing) and `5090d914d`.
- `t/workspace/nanocode-durability-bench`: `21bafc1b9e5109a57bbcd5699de229cd34251d6a` (`21bafc1`), PR #224 `bpftrace` durable log vs. client scratch accounting.

## Per-Lane Scoreboards

- [SCOREBOARD-do.md](./SCOREBOARD-do.md) — nanocode DO (`ts-do-gatelog` + `ts-do-mem`: W 1..10K, W-compact 1K/5K/10K, T 1..250 + crash)
- [SCOREBOARD-sqlite.md](./SCOREBOARD-sqlite.md) — SQLite + in-memory baseline (W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash, F)
- [SCOREBOARD-postgres.md](./SCOREBOARD-postgres.md) — Postgres 18.7 + in-memory baseline (W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash)

## Headline Verified Wave 11 Results (Same-Silicon AMD EPYC 4484PX vs. Wave 10)

### 1. 91%–98% On-Disk Collapse on SQLite & nanocode DO (`4e7242b40`)

| Workload | SQLite strict (W11 vs W10) | nanocode DO (W11 vs W10) | Postgres strict (W11 vs W10) |
|---|---:|---:|---:|
| **W @ 1K** disk | **95 KB** (vs 224 KB, **-57.7%**) | **127 KB** (vs 279 KB, **-54.5%**) | 500 KB (vs 492 KB) |
| **W @ 6.4K** disk | **291 KB** (vs 2.41 MB, **-87.9%**) | **315 KB** (vs 2.64 MB, **-88.1%**) | 2.89 MB (vs 2.89 MB) |
| **W @ 10K** disk | **419 KB** (vs 4.74 MB, **-91.2%**, 11.3× smaller) | **442 KB** (vs 5.16 MB, **-91.4%**, 11.7× smaller) | 5.37 MB (vs 5.37 MB) |
| **W-compact @ 10K** disk | **396 KB** (vs 6.34 MB, **-93.8%**, 16.0× smaller) | **426 KB** (vs 6.60 MB, **-93.5%**, 15.5× smaller) | 7.05 MB (vs 7.05 MB) |
| **H @ 10K** disk | **541 KB** (vs 8.75 MB, **-93.8%**, 16.2× smaller) | — | 8.99 MB (vs 9.00 MB) |
| **T @ 250** disk | **1.55 MB** (vs 78.5 MB, **-98.0%**, 50.8× smaller) | **1.49 MB** (vs 75.0 MB, **-98.0%**, 50.3× smaller) | 82.4 MB (vs 82.4 MB) |

*Row-write tradeoff (disclosed):* Retiring superseded gates adds ~1 deleted row per turn (`rows/turn`: 1.01 → 2.00 on SQLite, 1.01 → 1.99 on nanocode DO). On SQLite, durable log/turn still improved (1.77 KB → 1.71 KB at W@10K; 2.10 KB → 1.89 KB compacted) and cost fell ($0.57 → $0.54/1M). On **nanocode DO**, because Cloudflare bills row deletes at $1.00/1M rows written, DO durable log/turn ticked 5.41 KB → 5.65 KB and DO cloud cost ticked $17.7 → $18.6/1M (+5.1%, still 11.5× cheaper than Pi DO at $214/1M) in exchange for 91%–98% smaller session storage. Postgres disk stays flat (5.37 MB W@10K, 82.4 MB T@250, 1.01 rows/t) because `4e7242b40` updated `sqlite.rs` only.

### 2. Standard, Compaction & High-Entropy Workloads @ 10,000 Turns (EPYC 4484PX)

| Backend / Workload | Turn (strict / process) | Cold / Warm Resume | Disk | Durable Log / Turn (× raw) | Rows / Turn | Peak Memory | Cost / 1M |
|---|---:|---:|---:|---:|---:|---:|---:|
| **SQLite · W @ 10K** | **0.682** / 0.627 ms/t (`nc-mem` 1.16) | 31.1 / **3.14 ms** | **419 KB** | **1.71 KB (1.00×)** | 2.00 | 11.9 MB | **$0.54** |
| **Postgres · W @ 10K** | **0.701** / 0.649 ms/t (`nc-mem` 1.13) | 38.2 / **2.98 ms** | 5.37 MB | **742 B (0.44×)** | 1.01 | 10.5 + 5.55 MB | **$0.80** |
| **nanocode DO · W @ 10K** | **2.50 ms/t** (+0.229 vs `ts-do-mem` 2.27) | 133 / **17.8 ms** | **442 KB** | **5.65 KB (3.32×)** | 1.99 | **11.9 MiB** (116.1 headroom) | **$18.6** |
| **SQLite · W-compact @ 10K** | **0.625** / 0.570 ms/t | 33.8 / **4.53 ms** | **396 KB** | **1.89 KB (1.11×)** | 1.99 | 12.1 MB | **$0.58** |
| **Postgres · W-compact @ 10K** | **0.650** / 0.598 ms/t | 40.7 / **4.47 ms** | 7.05 MB | **831 B (0.49×)** | 1.01 | 10.8 + 5.55 MB | **$0.86** |
| **nanocode DO · W-compact @ 10K** | **2.41 ms/t** (`ts-do-mem` 2.18) | 128 / **17.7 ms** | **426 KB** | **5.82 KB (3.42×)** | 2.00 | **11.8 MiB** (116.2 headroom) | **$18.6** |
| **SQLite · H @ 10K** | **1.05** / 0.99 ms/t | 50.4 / **5.74 ms** | **541 KB** | **3.13 KB (1.84×)** | 1.99 | 12.7 MB | **$0.80** |
| **Postgres · H @ 10K** | **1.06** / 1.01 ms/t | 59.4 / **5.39 ms** | 8.99 MB | **1.08 KB (0.63×)** | 1.01 | 11.5 + 5.54 MB | **$1.13** |

### 3. Workload T @ 250 (6,000 Tool Calls, 194 MB Raw) — Postgres Crash Recovery FIXED (`a025a9f03`)

| Backend | Turn | Cold Resume (vs W10) | Crash Recovery | Disk (vs W10) | Peak Memory (vs W10) |
|---|---:|---:|---:|---:|---:|
| **SQLite strict** | 28.71 ms/t | 8.49 ms | **10.22 ms** (0 dupes) | **1.55 MB** (-98.0%) | **29.7 MB** |
| **Postgres strict** | 26.91 ms/t | **15.86 ms** (-6.8%) | **18.67 ms (FIXED — 0 dupes, full parity)** | 82.4 MB | **26.9 + 8.03 MB** |
| **nanocode DO** | **38.03 ms/t** (`ts-do-mem` 32.5) | **82.5 ms** (-6.5%) | **87.88 ms** (0 dupes, 0 2 MiB violations) | **1.49 MB** (-98.0%) | **34.2 MiB** (-12.2%, 93.8 MiB headroom; 1.4 MiB below `ts-do-mem` 35.6 MiB) |

### 4. Workload F (5/5 Crash Cases, SQLite Strict on EPYC 4484PX)

- `f1`: **47.4 ms** · `f2`: **19.4 ms** · `f3`: **3.46 ms** (0 dupes) · `f4a`: **1.50 ms** · `f4b`: **1.72 ms**
- `cost-fast`: **11.54 ms/t** · 1.41 MB written · 35 fsyncs · `cost-stream`: **1,262 ms/t** · 656 KB written · 19 fsyncs

## Open Targets for Wave 12

1. **Postgres compaction-root gate retirement (`crates/core/gatelog/src/log.rs`):** Port `4e7242b40` to Postgres so Postgres shares the 91%–98% disk reduction (5.37 MB W@10K, 82.4 MB T@250 vs. 419 KB / 1.55 MB on SQLite).
2. **Cross-compaction `prompts_seen` paged index (open since Wave 9 `6cfe6add9`):** Moving the cumulative prompt-ID list out of each compaction entry targets the remaining W@10K cold-resume overhead (31.1 / 38.2 / 133 ms vs. 8.9 / 21.7 / 97.9 ms in Wave 8).
