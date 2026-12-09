# Wave 3 Bare-Metal Verification (2026-12-06)

- **Hardware**: 3 parallel dedicated bare-metal Latitude `m4-metal-small` (`FRA`) hosts — AMD EPYC 4245P 6-Core (12 vCPU, 46.2 GiB RAM, NVMe, Ubuntu 24.04.5, Linux 6.8.0-155-generic, PostgreSQL 18.7, Node 24.23.0, workerd 1.20261120.1). (`f4-metal-small` was out of stock across FRA2, CHI, DAL, LON at run time.)
- **Native pins**: `nanocodexyz/nanocode@254bc0691300c5e383e2eeb72aba1536cce8dddd` (all Wave 3 PRs: `#1422` fat LTO WASM, `#1424` always-on native wire spilling + O(1) lazy cold resume, `#1418` legacy store removal, `#1420` Pi backend, `#1425`).
- **Worker+DO pins**: `nanocodexyz/nanocode-ts@9595f9594c26606657f6936f9c4f091da8341cd3` + pinned SDK `a36657edc852de41374a9dc3852f2508e9edb151` (`gates` WASM `6,084,616 B` [-11.2%], full WASM `18,384,487 B` [-9.3%]), running the unified `AgentSession` DO (`Checkpoints`+`Blobs`+`Metadata`+`Lease`) + stateless Worker (`RemoteSql` + `AgentRuntime`) topology.
- **Total verified rows**: 628 rows across SQLite (281), Postgres (262), and Worker+DO (85); **0 DNFs**.

## Headline Findings

| Workload & Arm | Turn ms | Cold Resume | Peak Memory | Database Size |
|---|---|---|---|---|
| W @ 10K · SQLite strict | 1.10 ms | **28.96 ms** (2.0x faster vs Wave 2A 56.5 ms) | **31.9 MB** (2.0x less vs 63.7 MB) | **2.21 MB** (2.6x smaller vs 5.73 MB) |
| W-compact @ 10K · SQLite strict | **0.62 ms** | **10.25 ms** | **11.2 MB** | **1.66 MB** |
| W @ 10K · Postgres strict | 1.16 ms | **34.81 ms** (1.4x faster vs 49.2 ms) | **30.7 MB** client (2.0x less vs 61.5 MB) | **2.96 MB** (2.0x smaller vs 5.83 MB) |
| W-compact @ 10K · Postgres strict | **0.64 ms** | **17.49 ms** | **10.9 MB** client | **2.37 MB** |
| H @ 10K · SQLite strict | 1.16 ms | **61.09 ms** (3.15x faster vs 192.4 ms) | **40.3 MB** (2.0x less vs 81.9 MB) | 17.14 MB |
| H @ 10K · Postgres strict | 1.22 ms | **59.42 ms** (2.85x faster vs 169.6 ms) | **40.3 MB** client (2.0x less vs 79.1 MB) | 17.90 MB |
| T @ 250 / 500 · SQLite strict | 39.0 / 53.1 ms | **434 / 847 ms** (-37% / -41%) | **81.2 / 131.3 MB** (3.6x / 4.3x less!) | **147.8 / 295.5 MB** (-20%) |
| T @ 250 / 500 · Postgres strict | 39.0 / 54.1 ms | **332 / 621 ms** (-38% / -45%) | **81.0 / 132.9 MB** client (3.5x / 4.2x less!) | **159.7 / 319.2 MB** (-19%) |
| F · SQLite strict | 8.09 ms (`cost-fast`, -30%) | F3: **2.50 ms** (0 dupes); F4A: **0.99 ms**; F4B: **1.10 ms** | 54.0 MB | 149 KB |
| W-compact @ 5K · nanocode DO | 19.48 ms | **104.65 ms** | **18.5 MiB** peak (4.99 MiB retained) | 3.49 MB (0 2 MiB violations) |
| T @ 250 · nanocode DO | 669.0 ms* | 5,439 ms* | **74.3 MiB** peak (40.8 MiB retained, down from 82.0 MiB) | **93.1 MB** (-35% vs 143 MB, 0 violations) |

\* **Wave 3 Worker+DO regression caught**: Starting at turn 59 (first ~100 KB sealed wire chunk), both `ts-do-mem` and `ts-cf-worker-warm` jump by +13 ms per 59-turn chunk (`at=58: 7.6 ms -> at=59: 17.6 ms -> at=118: 30.2 ms`, reaching `109.3 ms/turn` at W@1,000 vs Wave 2B's `2.96 ms/turn`). Matches the Turn-59 wire-cache sealing / `record_floor_edit` regression isolated by Wave 4A & 4C for incoming master fixes.
