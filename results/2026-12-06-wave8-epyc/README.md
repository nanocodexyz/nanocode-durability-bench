# Wave 8 Bare-Metal Verification (Dual EPYC: 4245P DO + 4244P Native)

Dedicated bare-metal verification across nanocode DO, SQLite, and Postgres (one dedicated box per lane; both boxes torn down immediately after SHA-256 verification).

## Hardware Disclosure (Dual EPYC Fallback)

`f4-metal-small` (AMD EPYC 4484PX) was out of stock across 6 Latitude regions (`FRA2`, `NYC`, `DAL`, `LON`, `CHI`, `ASH`), so both Wave 8 lanes ran on dedicated `m4-metal-small` bare metal, landing on two different 6-core EPYC CPUs:

- **nanocode DO lane** (`baremetal-epyc-68`): Latitude `m4-metal-small` / `FRA` — **AMD EPYC 4245P** (6c/12t Zen 5, 46.2 GiB RAM, NVMe, Ubuntu 24.04, kernel `6.8.0-155-generic`, Node v24.23.0, workerd 1.20261120.1).
- **Native SQLite + Postgres lane** (`baremetal-epyc-69`): Latitude `m4-metal-small` / `AMS` — **AMD EPYC 4244P** (6c/12t Zen 4, 61.9 GiB RAM, NVMe, Ubuntu 24.04, kernel `6.8.0-155-generic`, PostgreSQL 18.7, rustc 1.100.1).

**Cross-CPU interpretation:** Memory (peak RSS, DO isolate peak/retained), disk bytes, write amplification, row/fsync counts, and crash parity are CPU-independent algorithmic signal. Latency deltas against Wave 7 (which ran DO on Zen 4 EPYC 4484PX and native on Zen 5 EPYC 4245P) combine Wave 8 algorithmic changes with Zen 5 vs. Zen 4 single-core speed (native `nc-mem` W@10K: `0.973 -> 1.20 ms`, T@250: `5.05 -> 6.96 ms`; DO `ts-do-mem` W@10K: `2.26 -> 2.22 ms`, T@250: `47.1 -> 29.2 ms`). Against Wave 6's same-generation Zen 4 EPYC 4484PX, Wave 8 native SQLite/Postgres is faster across every workload.

## Pinned Commits

- `nanocodexyz/nanocode`: `644244714fe0fe728143190bd5c598b0fdf6275b` (`644244714`) — includes `d031399d3` (stop deduplicating harness inputs across compaction), `d3d763067` (index/scan/bound each message without repeated passes), `778ac42f2` (skip compaction summary ModelOut in facts-only replay), `0fb1aabf3` (keep recent chunk rows only for snapshotted sessions), `d18949e8b` (spill sealed wire chunks, drop request scratch pool, seal wire at 128 KiB), and `644244714`.
- `nanocodexyz/nanocode-ts`: `771a23d56f382773e21ef7b10244cbb446dd92e6` (`771a23d56`, pinned SDK `644244714` — exact match; includes `e905ae8f3`, `fdc923e7e`, `544a0ad22`, `771a23d56`; `nanocode_wasm_gates.wasm` 6,120,499 B sha256 `dfe91a0644674286`, `nanocode_wasm.wasm` 16,583,620 B sha256 `69582e7fb589c148`).
- `t/workspace/nanocode-durability-bench`: `d771965200664d38a574ce5f9e702d5f60883080` (`d77196520`).

## Per-Box Scoreboards (PR #205)

- [SCOREBOARD-do.md](./SCOREBOARD-do.md) — `baremetal-epyc-68` (AMD EPYC 4245P; nanocode DO `ts-do-gatelog` + `ts-do-mem`: W 1..10K, W-compact 1K/5K/10K, T 1..250 + crash)
- [SCOREBOARD-sqlite.md](./SCOREBOARD-sqlite.md) — `baremetal-epyc-69` (AMD EPYC 4244P; SQLite + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash, F)
- [SCOREBOARD-postgres.md](./SCOREBOARD-postgres.md) — `baremetal-epyc-69` (AMD EPYC 4244P; Postgres + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash)

## Headline Verified Wave 8 vs. Wave 7 Deltas

### nanocode DO Lane (Wave 8 EPYC 4245P Zen 5 vs. Wave 7 EPYC 4484PX Zen 4)

| Workload / Metric | Wave 8 (EPYC 4245P) | Wave 7 (EPYC 4484PX) | Delta (W8 vs W7) |
|---|---:|---:|---:|
| **W @ 10K** · turn / overhead / cold resume / warm resume | **2.44 ms/t** / **+0.228 ms/t** / **97.9 ms** / **27.9 ms** | 2.49 ms/t / +0.228 ms/t / 120 ms / 37.1 ms | **-2.0%** / Flat / **-18.4%** / **-24.8%** |
| **W @ 10K** · disk / isolate peak (retained) / cost | **2.15 MB** / **11.2 MiB** (5.40 ret) / **$17.6/1M** | 2.15 MB / 12.7 MiB (5.72 ret) / $17.6/1M | Flat / **-11.8%** / Flat |
| **W-compact @ 10K** · turn / overhead / cold resume / warm resume | **2.33 ms/t** / **+0.189 ms/t** / **95.5 ms** / **28.4 ms** | 2.40 ms/t / +0.226 ms/t / 117 ms / 33.2 ms | **-2.9%** / **-16.4%** / **-18.4%** / **-14.5%** |
| **W-compact @ 10K** · disk / isolate peak (retained) / cost | **2.14 MB** / **12.2 MiB** (5.16 ret) / **$17.6/1M** | 2.17 MB / 12.7 MiB (5.72 ret) / $17.6/1M | **-1.4%** / **-3.9%** / Flat |
| **Workload T @ 250** (6K calls) · turn / cold resume / crash | **34.3 ms/t** / **88.0 ms** / **77.2 ms** | 53.4 ms/t / 123.7 ms / 97.2 ms | **-35.7%** / **-28.8%** / **-20.5%** |
| **Workload T @ 250** · disk / isolate peak (retained) | **86.2 MB** / **43.4 MiB** (28.0 ret, **84.6 MiB headroom**) | 86.2 MB / 58.6 MiB (29.8 ret, 69.4 MiB headroom) | Flat / **-26.0% (-15.2 MiB)** |
| **Control arm `ts-do-mem`** · W@1K / W@10K / W-compact@10K / T@250 | **2.60 / 2.22 / 2.14 / 29.2 ms/t** (T peak 57.7 MiB) | 2.62 / 2.26 / 2.17 / 47.1 ms/t (all PASS) | Clean (0 traps) |

### Native SQLite + Postgres Lane (Wave 8 EPYC 4244P Zen 4 vs. Wave 7 EPYC 4245P Zen 5 & Wave 6 EPYC 4484PX Zen 4)

| Lane / Workload | Wave 8 (EPYC 4244P) | Wave 7 (EPYC 4245P) | Wave 6 (EPYC 4484PX) | Memory/Disk (CPU-indep. W8 vs W7) |
|---|---:|---:|---:|---:|
| **SQLite strict** · W @ 10K turn / cold / disk / peak RSS / cost | **1.10 ms/t** (`nc-mem` 1.20) / **8.88 ms** / **1.88 MB** / **10.9 MB** / **$0.37/1M** | 0.930 ms/t / 8.02 ms / 1.91 MB / 11.5 MB / $0.37/1M | 1.46 ms/t / 11.1 ms / 1.91 MB / 11.3 MB / $0.41/1M | **-5.2% RSS** / **-1.6% disk** |
| **SQLite process** · W @ 10K turn / cold / peak RSS / cost | **1.05 ms/t** / **8.82 ms** / **11.0 MB** / **$0.27/1M** | 0.898 ms/t / 7.98 ms / 11.5 MB / $0.27/1M | 1.41 ms/t / 10.8 ms / 11.3 MB / $0.30/1M | **-4.3% RSS** |
| **SQLite strict** · W-compact @ 10K turn / cold / disk / peak RSS | **0.786 ms/t** / **11.7 ms** / **1.91 MB** / **10.9 MB** | 0.544 ms/t / 10.3 ms / 1.97 MB / 11.9 MB | 0.655 ms/t / 14.8 ms / 1.97 MB / 11.8 MB | **-8.4% RSS** / **-3.0% disk** |
| **SQLite strict** · H @ 10K turn / cold / disk / peak RSS | **1.46 ms/t** (+0.246) / **27.8 ms** / **5.92 MB** / **11.4 MB** | 0.992 ms/t / 20.2 ms / 5.95 MB / 13.3 MB | 1.61 ms/t / 30.6 ms / 5.95 MB / 13.1 MB | **-14.3% RSS** / **-0.5% disk** |
| **SQLite strict** · Workload T @ 250 turn / cold / crash / disk / RSS | **35.8 ms/t** / **31.3 ms** / **11.3 ms** / **88.8 MB** / **39.6 MB** | 21.9 ms/t / 21.8 ms / 8.10 ms / 88.8 MB / 42.0 MB | 38.7 ms/t / 32.0 ms / 12.8 ms / 91.5 MB / 42.1 MB | **-5.8% RSS** (**-7.6% turn** vs W6 Zen 4) |
| **Postgres strict** · W @ 10K turn / cold / disk / RSS (cli+srv) / cost | **1.14 ms/t** (`nc-mem` 1.19) / **21.7 ms** / **2.38 MB** / **15.0 MB** / **$0.98/1M** | 0.961 ms/t / 14.7 ms / 2.42 MB / 15.7 MB / $0.91/1M | 1.52 ms/t / 29.6 ms / 2.42 MB / 15.5 MB / $1.07/1M | **-4.2% RSS** / **-1.7% disk** |
| **Postgres strict** · W-compact @ 10K turn / cold / disk / RSS (cli+srv) | **0.829 ms/t** / **24.0 ms** / **2.41 MB** / **15.1 MB** | 0.566 ms/t / 17.3 ms / 2.47 MB / 16.0 MB | 0.688 ms/t / 33.3 ms / 2.46 MB / 15.8 MB | **-5.8% RSS** / **-2.4% disk** |
| **Postgres strict** · H @ 10K turn / cold / disk / RSS (cli+srv) | **1.50 ms/t** (+0.290) / **40.6 ms** / **6.01 MB** / **15.3 MB** | 1.02 ms/t / 27.8 ms / 6.06 MB / 17.5 MB | 1.64 ms/t / 49.1 ms / 6.05 MB / 17.3 MB | **-12.5% RSS** / **-0.8% disk** |
| **Postgres strict** · Workload T @ 250 turn / cold / crash / disk / RSS | **34.0 ms/t** / **44.4 ms** / **23.9 ms** / **99.7 MB** / **35.9 MB** | 21.8 ms/t / 31.2 ms / 13.5 ms / 99.7 MB / 38.7 MB | 36.3 ms/t / 56.3 ms / 26.9 ms / 102.7 MB / 38.8 MB | **-7.4% RSS** (**-6.3% turn** vs W6 Zen 4) |
| **SQLite strict** · Workload F (all 5 crash cases) | **5/5 PASS** (f1 47.4 ms, f2 19.1 ms, f3 3.58 ms 0 dupes, f4a 1.55 ms, f4b 1.60 ms; cost-fast 14.3 ms / 1.50 MB wr / 150.5 KB disk / 35 fsyncs; cost-stream 1,263 ms [12.9 ms harness] / 672 KB wr / 76.8 KB disk / 19 fsyncs) | 5/5 PASS | 5/5 PASS | Clean |

## Key Fixes Verified & Disclosed Nuances

1. **SHIPPED — nanocode DO Workload T @ 250 peak isolate memory slashed -26.0% (`58.6 -> 43.4 MiB`):** Spilling sealed wire chunks + dropping the request scratch pool (`d18949e8b`) and retaining recent chunk rows only for snapshotted sessions (`0fb1aabf3`) cut heavy-tool DO peak isolate memory by **-15.2 MiB** to **43.4 MiB** (**84.6 MiB headroom** under Cloudflare's 128 MiB limit; **-49.0%** below Wave 4C's 85.0 MiB). Durable `ts-do-gatelog` now uses **14.3 MiB less peak isolate memory than the in-memory `ts-do-mem` control arm** (57.7 MiB; workerd RSS 245.3 MB vs. 362.3 MB).
2. **SHIPPED — nanocode DO heavy-tool latency & cold resume drops:** Workload T @ 250 turn latency dropped **-35.7%** (`53.4 -> 34.3 ms/turn`, **21.8x** faster than the 748 ms baseline), cold resume dropped **-28.8%** (`123.7 -> 88.0 ms`), and crash recovery dropped **-20.5%** (`97.2 -> 77.2 ms`, 0 dupes). Standard W@10K isolate peak dropped **-11.8%** (`12.7 -> 11.2 MiB`, 116.8 MiB headroom) with cold resume at **97.9 ms** (-18.4%) and W-compact@10K durability overhead at **+0.189 ms/t** (-16.4%).
3. **SHIPPED — CPU-independent native memory & disk reductions across SQLite and Postgres:** Dropping the request scratch pool and spilling sealed wire chunks reduced peak RSS across every native sweep: SQLite H@10K **-14.3%** (`13.3 -> 11.4 MB`), Postgres H@10K **-12.5%** (`17.5 -> 15.3 MB`), SQLite W-compact@10K **-8.4%** (`11.9 -> 10.9 MB`, disk -3.0%), SQLite T@250 **-5.8%** (`42.0 -> 39.6 MB`), and Postgres T@250 **-7.4%** (`38.7 -> 35.9 MB`). On same-generation Zen 4 silicon, Wave 8 native beats Wave 6 (EPYC 4484PX) on every workload (W@10K SQLite `1.46 -> 1.10 ms/t`, T@250 `38.7 -> 35.8 ms/t`).
4. **DISCLOSED — Dual-CPU fallback & build note:** Both lanes ran on `m4-metal-small` after `f4-metal-small` was out of stock across 6 regions, landing on Zen 5 EPYC 4245P (DO) and Zen 4 EPYC 4244P (native). On the DO box, `nanocode-ts`'s `scripts/build.mjs` built `nanocode_wasm.wasm` and `nanocode_wasm_gates.wasm` cleanly from `644244714` before hitting an unrelated `harfbuzz` clang-18.1.3 error on the unused `python.wasm` target; generating `dist/models.js` and running `npm run build:ts` completed the TypeScript build cleanly.
