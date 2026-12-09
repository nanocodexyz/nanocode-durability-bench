# Wave 9 Bare-Metal Verification (Matched AMD EPYC 4245P: DO + Native SQLite & Postgres)

Dedicated bare-metal verification across nanocode DO, SQLite, and Postgres on **identical AMD EPYC 4245P Zen 5 silicon** (one dedicated box per lane; both boxes torn down immediately after SHA-256 verification).

## Hardware Disclosure (Matched AMD EPYC 4245P Zen 5 Fallback)

`f4-metal-small` (AMD EPYC 4484PX) remained out of stock across 6 Latitude regions (`FRA2`, `NYC`, `DAL`, `LON`, `CHI`, `ASH`), so both Wave 9 lanes ran on dedicated `m4-metal-small` / `FRA` bare metal—landing on **identical AMD EPYC 4245P (6c/12t Zen 5)** CPUs for direct apples-to-apples comparison across DO, SQLite, and Postgres (and direct same-silicon comparison against Wave 8 DO and Wave 7 native):

- **nanocode DO lane** (`baremetal-epyc-70`): Latitude `m4-metal-small` / `FRA` — **AMD EPYC 4245P** (6c/12t Zen 5, 46.2 GiB RAM, NVMe, Ubuntu 24.04, kernel `6.8.0-155-generic`, Node v24.23.0, workerd 1.20261120.1).
- **Native SQLite + Postgres lane** (`baremetal-epyc-71`): Latitude `m4-metal-small` / `FRA` — **AMD EPYC 4245P** (6c/12t Zen 5, 46.2 GiB RAM, NVMe, Ubuntu 24.04, kernel `6.8.0-155-generic`, PostgreSQL 18.7, rustc 1.100.1, allocator `nanocode-heap`).

## Pinned Commits

- `nanocodexyz/nanocode`: `30e8fbff09cdc52633b7f8fa02da3d492eccec2d` (`30e8fbff0`) — includes `96b14819d`, `dbd936f05`, `4be2e0a6a` (read only a message's range from an external chunk blob), `a1b8dfaa8` (cap default Anthropic 1M auto-compaction below 200k cliff), `6cfe6add9` (keep every prompt ID across compactions so compacted turns read back and reposts do not rerun), and `30e8fbff0` (page interned blob digests with a compact open-addressed index).
- `nanocodexyz/nanocode-ts`: `ae89eab5634a1a818dc52f1d297c3ff7267016a3` (`ae89eab56`, pinned SDK `30e8fbff0` — exact match; includes `9353704e2`, `6f06eaab0`, `08b67106d` packed DO metadata row, and `ae89eab56`; `nanocode_wasm_gates.wasm` 6,128,148 B sha256 `96a0b7460e9c5b04`, `nanocode_wasm.wasm` 16,606,783 B sha256 `efb4a1603b6df8a9`).
- `t/workspace/nanocode-durability-bench`: `6b8cc1c7ba593e1f9c8cae944d3a8ecd7101be11` (`6b8cc1c7b`). Note: PR #224 (`7580def`, `lib/logbytes.bt` tracing) merged while Wave 9 was running, so these per-box scoreboards were rendered with `6b8cc1c7b:scoreboard.py` matching the recorded `write_bytes` schema; Wave 10 will adopt `log_write_bytes` / `tmp_write_bytes`.

## Per-Box Scoreboards (PR #205)

- [SCOREBOARD-do.md](./SCOREBOARD-do.md) — `baremetal-epyc-70` (AMD EPYC 4245P; nanocode DO `ts-do-gatelog` + `ts-do-mem`: W 1..10K, W-compact 1K/5K/10K, T 1..250 + crash)
- [SCOREBOARD-sqlite.md](./SCOREBOARD-sqlite.md) — `baremetal-epyc-71` (AMD EPYC 4245P; SQLite + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash, F)
- [SCOREBOARD-postgres.md](./SCOREBOARD-postgres.md) — `baremetal-epyc-71` (AMD EPYC 4245P; Postgres + in-memory baseline: W 1..10K, W-compact 1K/5K/10K, H 1K/10K, T 1..250 + crash)

## Headline Verified Wave 9 Deltas (Same-Silicon EPYC 4245P Comparisons)

### nanocode DO Lane (Wave 9 vs. Wave 8 — Both AMD EPYC 4245P Zen 5)

| Workload / Metric | Wave 9 (EPYC 4245P) | Wave 8 (EPYC 4245P) | Delta (W9 vs W8, same CPU) |
|---|---:|---:|---:|
| **W @ 10K** · turn / overhead / cold resume / warm resume | **2.47 ms/t** / **+0.208 ms/t** / **108 ms** / **39.8 ms** | 2.44 ms/t / +0.228 ms/t / 97.9 ms / 27.9 ms | +1.0% / **-8.8%** / **+10.1% reg.** / **+42.7% reg.** |
| **W @ 10K** · disk / read on resume / isolate peak (retained) / cost | **5.16 MB** / **224 KB** / **12.2 MiB** (6.72 ret) / **$17.7/1M** | 2.15 MB / 48 KB / 11.2 MiB (5.40 ret) / $17.6/1M | **+140% reg.** / **+367% reg.** / +8.7% / +$0.1 |
| **W-compact @ 10K** · turn / overhead / cold resume / warm resume | **2.34 ms/t** / **+0.206 ms/t** / **106 ms** / **41.0 ms** | 2.33 ms/t / +0.189 ms/t / 95.5 ms / 28.4 ms | +0.5% / +9.0% / **+11.2% reg.** / **+44.6% reg.** |
| **W-compact @ 10K** · disk / read on resume / isolate peak (retained) / cost | **6.60 MB** / **218 KB** / **12.7 MiB** (6.85 ret) / **$17.7/1M** | 2.14 MB / 42 KB / 12.2 MiB (5.16 ret) / $17.6/1M | **+208% reg.** / **+419% reg.** / +4.3% / +$0.1 |
| **Workload T @ 250** (6K calls) · turn / cold resume / crash | **34.5 ms/t** / **88.6 ms** / **77.6 ms** | 34.3 ms/t / 88.0 ms / 77.2 ms | Flat (+0.4%) / Flat / Flat (0 dupes) |
| **Workload T @ 250** · disk / isolate peak (retained) | **86.7 MB** / **43.7 MiB** (28.8 ret, **84.3 MiB headroom**) | 86.2 MB / 43.4 MiB (28.0 ret, 84.6 MiB headroom) | +0.6% / Flat (**14.3 MiB below `ts-do-mem`**) |
| **Control arm `ts-do-mem`** · W@1K / W@10K / W-compact@10K / T@250 | **2.64 / 2.25 / 2.15 / 29.6 ms/t** (T peak 57.9 MiB) | 2.60 / 2.22 / 2.14 / 29.2 ms/t (T peak 57.7 MiB) | Clean (0 traps) |

### Native SQLite + Postgres Lane (Wave 9 vs. Wave 7 — Both AMD EPYC 4245P Zen 5; plus Wave 8 EPYC 4244P)

| Lane / Workload | Wave 9 (EPYC 4245P) | Wave 7 (EPYC 4245P) | Wave 8 (EPYC 4244P) | Same-CPU Delta (W9 vs W7) |
|---|---:|---:|---:|---:|
| **SQLite strict** · W @ 10K turn / cold / warm / disk / RSS / cost | **0.656 ms/t** (`nc-mem` 0.977) / **16.0 ms** / **13.5 ms** / **4.74 MB** / **11.9 MB** / **$0.50/1M** | 0.930 ms/t / 8.02 ms / 6.53 ms / 1.91 MB / 11.5 MB / $0.37/1M | 1.10 ms/t / 8.88 ms / 7.21 ms / 1.88 MB / 10.9 MB / $0.37/1M | **-29.5% turn** · **+99% cold / +148% disk reg.** |
| **SQLite process** · W @ 10K turn / cold / RSS / cost | **0.617 ms/t** / **16.1 ms** / **11.9 MB** / **$0.39/1M** | 0.898 ms/t / 7.98 ms / 11.5 MB / $0.27/1M | 1.05 ms/t / 8.82 ms / 11.0 MB / $0.27/1M | **-31.3% turn** · **+102% cold reg.** |
| **SQLite strict** · W-compact @ 10K turn / cold / disk / RSS | **0.618 ms/t** / **17.7 ms** / **6.34 MB** / **12.6 MB** | 0.544 ms/t / 10.3 ms / 1.97 MB / 11.9 MB | 0.786 ms/t / 11.7 ms / 1.91 MB / 10.9 MB | +13.6% turn · **+72% cold / +222% disk reg.** |
| **SQLite strict** · H @ 10K turn / cold / disk / RSS | **0.859 ms/t** / **27.9 ms** / **8.76 MB** / **12.1 MB** | 0.992 ms/t / 20.2 ms / 5.95 MB / 13.3 MB | 1.46 ms/t / 27.8 ms / 5.92 MB / 11.4 MB | **-13.4% turn · -9.0% RSS** · **+38% cold / +47% disk reg.** |
| **SQLite strict** · Workload T @ 250 turn / cold / crash / disk / RSS | **20.8 ms/t** / **21.1 ms** / **7.06 ms** / **89.1 MB** / **40.0 MB** | 21.9 ms/t / 21.8 ms / 8.10 ms / 88.8 MB / 42.0 MB | 35.8 ms/t / 31.3 ms / 11.3 ms / 88.8 MB / 39.6 MB | **-5.3% turn · -12.8% crash · -4.9% RSS** |
| **Postgres strict** · W @ 10K turn / cold / warm / disk / RSS (cli+srv) / cost | **0.704 ms/t** (`nc-mem` 0.979) / **23.3 ms** / **13.8 ms** / **5.37 MB** / **16.3 MB** / **$1.08/1M** | 0.961 ms/t / 14.7 ms / 6.67 ms / 2.42 MB / 15.7 MB / $0.91/1M | 1.14 ms/t / 21.7 ms / 9.21 ms / 2.38 MB / 15.0 MB / $0.98/1M | **-26.7% turn** · **+58% cold / +122% disk reg.** |
| **Postgres strict** · W-compact @ 10K turn / cold / disk / RSS (cli+srv) | **0.643 ms/t** / **25.6 ms** / **7.05 MB** / **16.6 MB** | 0.566 ms/t / 17.3 ms / 2.47 MB / 16.0 MB | 0.829 ms/t / 24.0 ms / 2.41 MB / 15.1 MB | +13.6% turn · **+48% cold / +185% disk reg.** |
| **Postgres strict** · H @ 10K turn / cold / disk / RSS (cli+srv) | **0.895 ms/t** / **35.3 ms** / **8.99 MB** / **16.4 MB** | 1.02 ms/t / 27.8 ms / 6.06 MB / 17.5 MB | 1.50 ms/t / 40.6 ms / 6.01 MB / 15.3 MB | **-12.6% turn · -6.4% RSS** · **+27% cold / +48% disk reg.** |
| **Postgres strict** · Workload T @ 250 turn / cold / crash / disk / RSS | **20.8 ms/t** / **26.2 ms** / **13.6 ms** / **100.3 MB** / **36.4 MB** | 21.8 ms/t / 31.2 ms / 13.5 ms / 99.7 MB / 38.7 MB | 34.0 ms/t / 44.4 ms / 23.9 ms / 99.7 MB / 35.9 MB | **-4.6% turn · -16.1% cold · -6.1% RSS** |
| **SQLite strict** · Workload F (all 5 crash cases) | **5/5 PASS** (f1 45.7 ms, f2 17.0 ms, f3 2.41 ms 0 dupes, f4a 1.00 ms, f4b 1.06 ms; cost-fast 8.02 ms / 1.50 MB wr / 150.5 KB disk / 35 fsyncs; cost-stream 1,259 ms [8.79 ms harness] / 672 KB wr / 76.8 KB disk / 19 fsyncs) | 5/5 PASS | 5/5 PASS | Clean |

## Key Findings (Wins & Open Regression)

1. **WIN — Native turn latency slashed 27%–31% on identical EPYC 4245P silicon (`30e8fbff0` + `4be2e0a6a`):** Replacing `BTreeMap<Digest, BlobRef>` with paged `Arc<[Digest]>` + an open-addressed `Known` index (`30e8fbff0`) and reading only a message's byte range from sealed chunk blobs (`4be2e0a6a`) cut same-CPU W@10K turn latency **-29.5%** on SQLite strict (`0.930 -> 0.656 ms/t`, process **-31.3%** to `0.617 ms/t`) and **-26.7%** on Postgres strict (`0.961 -> 0.704 ms/t`, process **-28.9%** to `0.658 ms/t`), outrunning unpersisted `nc-mem` (`0.977 ms/t`) by **33%**. Unique-output H@10K dropped **-13.4%** (SQLite `0.859 ms/t`) / **-12.6%** (Postgres `0.895 ms/t`), and Workload T@250 dropped to **20.8 ms/t** on both SQLite and Postgres with **-16.1%** faster Postgres cold resume (`26.2 ms`) and **-12.8%** faster SQLite crash recovery (`7.06 ms`).
2. **REGRESSION FLAGGED — Disk footprint (+122% to +222%) and resume latency (+10% to +99%) regressed at 10K turns across ALL 3 backends (`6cfe6add9`):** Commit `6cfe6add9` (`fix(gates): keep every prompt ID across compactions so compacted turns read back and reposts do not rerun`) collects all historical `(turn, ClientId)` prompt IDs in `prompts_seen()` and re-emits the cumulative list in every compaction entry (`O(C * N)` on disk, `O(N)` on reopen):
   - **Read on resume at N=10K** jumped by **+176 to +212 KB** across every backend (DO `48 -> 224 KB`, SQLite `90 -> 270 KB`, Postgres `180 -> 385 KB`, matching ~18–20 B × 10,000 prompts).
   - **Cold / warm resume at N=10K** regressed across every backend: DO W@10K `97.9 -> 108 ms` (+10.1% cold, `27.9 -> 39.8 ms` +42.7% warm), SQLite W@10K `8.02 -> 16.0 ms` (+99% cold, `6.53 -> 13.5 ms` +107% warm), Postgres W@10K `14.7 -> 23.3 ms` (+58% cold, `6.67 -> 13.8 ms` +106% warm).
   - **Disk after close at N=10K** jumped **+2.9 to +3.0 MB** on W (~30 auto-compactions: DO `2.15 -> 5.16 MB` +140%, SQLite `1.91 -> 4.74 MB` +148%, Postgres `2.42 -> 5.37 MB` +122%) and **+4.4 to +4.6 MB** on W-compact (~50 compactions: DO `2.14 -> 6.60 MB` +208%, SQLite `1.97 -> 6.34 MB` +222%, Postgres `2.47 -> 7.05 MB` +185%). On DO, `bound_bytes_per_turn` rose `200 -> 500 B/t` (W) and `201 -> 642 B/t` (W-compact).
   - **Recommendation for Wave 10:** Store prompt IDs in an append-only/paged index (like `30e8fbff0` did for blob digests) or delta-per-compaction rather than rewriting the full cumulative `prompts_seen` vector inside every compaction entry, preserving `6cfe6add9`'s idempotency guarantee without quadratic disk growth or linear reopen reads.
3. **HOLDING STRONG — nanocode DO Workload T @ 250 & headroom:** Heavy-tool DO stays locked at **34.5 ms/t** (**21.7× faster** than baseline), **88.6 ms** cold resume, **77.6 ms** crash recovery (0 dupes), and **43.7 MiB** peak isolate memory (**84.3 MiB headroom**, still **14.3 MiB below** unpersisted `ts-do-mem` at 57.9 MiB). Standard W@10K DO overhead improved **-8.8%** (`+0.228 -> +0.208 ms/t`) with **12.2 MiB** peak (**115.8 MiB headroom**).
