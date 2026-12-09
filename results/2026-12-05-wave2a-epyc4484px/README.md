# Durability Wave 2A — Native SQLite & Postgres A/B Results (`EPYC 4484PX`)

- **Date:** 2026-12-05
- **Hardware:** `f4-metal-small` (`FRA2`), AMD EPYC 4484PX (24 threads, 93 GiB RAM), Ubuntu 24.04, kernel `6.8.0-155-generic`, NVMe
- **Software:** PostgreSQL `18.7`, rustc `1.100.1`, `--profile dist`
- **Baseline (`base-*`):** `nanocodexyz/nanocode@12ec965`
- **Candidate (`w2a-*`):** `nanocodexyz/nanocode@53b2484` (Wave 2A v3 patchset rebased cleanly onto `551aa7e`)
- **Bench harness:** `t/workspace/nanocode-durability-bench@ba7678c` (`lane-*.jsonl`, 180 rows split per lane for `scoreboard.py` compatibility)

## Arms (per-lane JSONL files)

- `lane-base-v8.jsonl` / `lane-w2a-v8.jsonl` (56 rows each): `NC_SECTIONS=1 NC_SNAPSHOT_WRITE=8 NC_SNAPSHOT_TURNS=1` (chunked v8 snapshot + turn index)
- `lane-base-def.jsonl` / `lane-w2a-def.jsonl` (20 rows each): stock default format writers (v5 snapshot, no switches)
- `lane-w2a-v8sw.jsonl` (20 rows): `w2a-v8` + `NC_TEMPLATES=1 NC_KEYED_FORMATS=1 NC_TEMPLATE_DICT=1 NC_LAZY_SPILL=1`
- `lane-w2a-wire.jsonl` (8 rows): `w2a-v8` + `NC_SPILL_WIRE=1` (opt-in hot `WireCache` chunk spilling for memory-capped hosts)

## Workload H (`1..10,000` turns, unique text — Cold Resume Fix)

Root cause: `gates::facts` priced snapshot worthiness on `sealed.len() >= stored`, including optional `WIRE_BODY`. On Workload H (`N=1,000`), `WIRE_BODY` (`329 KB`) pushed `sealed.len()` above `stored` (`1.18 MB`), skipping snapshot writes and forcing resume to replay all `1,005` gates. Pricing on `sealed.required_len() >= stored` restores snapshotting on H:

| Backend | N | Baseline v8 `res_ms` | Wave 2A v8 `res_ms` | Speedup | Baseline v5 `res_ms` | Wave 2A v8 `peak_rss` (MB) |
|---|---:|---:|---:|---:|---:|---:|
| SQLite strict | 100 | 12.2 | **4.0** | 3.1x | — | 12.9 |
| SQLite strict | 1,000 | 106.0 | **19.1** | **5.5x** | 48.1 | 25.3 |
| SQLite strict | 10,000 | 1,081.6 | **192.4** | **5.6x** | — | 81.9 (vs 89.8) |
| Postgres strict | 100 | 13.5 | **3.3** | 4.1x | — | 12.2 |
| Postgres strict | 1,000 | 107.9 | **12.3** | **8.8x** | 42.2 | 22.1 |
| Postgres strict | 10,000 | 1,107.9 | **169.6** | **6.5x** | — | 79.1 (vs 89.1) |

## Workload T (`1..500` turns, heavy tool calls — O(1) Scaling & RAM Cut)

### SQLite strict (`base-v8` vs `w2a-v8`)

| N | `turn_ms` (base -> w2a) | `close_ms` (base -> w2a) | `res_ms` (base -> w2a) | `loop_rss` MB (base -> w2a) | `peak_rss` MB (base -> w2a) | `res_rss` MB (base -> w2a) |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 24.34 -> **21.56** | 16.1 -> **11.0** | 8.6 -> **8.0** | 14.7 -> 15.3 | 17.6 -> 18.7 | 27.9 -> 29.3 |
| 10 | 27.04 -> **22.97** | 120.1 -> **99.4** | 39.0 -> **35.4** | 42.9 -> 44.0 | 42.9 -> 44.0 | 47.5 -> **43.2** |
| 50 | 27.14 -> **22.76** | 665.5 -> **518.6** | 171.1 -> **153.9** | 77.5 -> **76.8** | 112.0 -> **87.0** (-22%) | 117.7 -> **110.0** |
| 100 | 27.18 -> **22.88** | 1,418.5 -> **1,122.3** | 340.0 -> **304.1** | 119.6 -> **107.1** | 210.1 -> **140.8** (-33%) | 223.5 -> **196.5** |
| 250 | 27.45 -> **23.24** | 3,739.3 -> **2,896.2** (-23%) | 754.7 -> **693.3** (`685.1` v8sw; vs `2,396.5` v5) | 246.5 -> **197.4** | 471.7 -> **293.2** (-38%) | 454.0 -> **366.6** |
| 500 | 28.32 -> **23.94** | 8,002.7 -> **5,945.7** (-26%) | 1,580.4 -> **1,428.1** | 465.7 -> **358.3** | 935.4 -> **558.6** (-40%) | 955.1 -> **776.0** |

- **O(1) turn-latency slope (SQLite):** `T@250 / T@50 = 1.021x`, `T@500 / T@50 = 1.052x` (`<= 1.2x` target met; 15–16% faster across the board).

### Postgres strict (`base-v8` vs `w2a-v8`)

| N | `turn_ms` (base -> w2a) | `close_ms` (base -> w2a) | `res_ms` (base -> w2a) | `loop_rss` MB (base -> w2a) | `peak_rss` MB (base -> w2a) | `res_rss` MB (base -> w2a) |
|---:|---:|---:|---:|---:|---:|---:|
| 50 | 25.21 -> **21.03** | 454.7 -> **313.2** | 135.5 -> **122.0** | 72.9 -> **72.6** | 128.5 -> **85.3** (-34%) | 115.9 -> **108.2** |
| 100 | 25.36 -> **21.04** | 934.2 -> **645.8** | 264.6 -> **240.5** | 116.3 -> **103.8** | 237.2 -> **138.9** (-41%) | 218.8 -> **193.3** |
| 250 | 25.51 -> **21.39** | 2,333.6 -> **1,591.2** (-32%) | 603.7 -> **539.1** (`537.4` v8sw; vs `2,110.4` v5) | 240.9 -> **192.9** | 467.8 -> **285.9** (-39%) | 449.6 -> **363.3** |
| 500 | 26.26 -> **22.44** | 4,774.9 -> **3,209.2** (-33%) | 1,257.9 -> **1,121.0** | 462.2 -> **353.8** | 1,029.1 -> **554.3** (-46%) | 951.9 -> **773.0** |

- **O(1) turn-latency slope (Postgres):** `T@250 / T@50 = 1.017x`, `T@500 / T@50 = 1.067x` (`<= 1.2x` target met; 15–17% faster across the board).

### Opt-in `NC_SPILL_WIRE=1` (`w2a-wire`, SQLite strict)

For memory-capped production hosts where network I/O dominates over local `pread64`:
- `W@10,000`: `loop_rss` `51.4 -> 29.9 MB`, `peak_rss` `57.9 -> 37.5 MB`, `res_ms` `55.5 ms` (`turn_ms` `2.25 ms` vs `0.65 ms` default due to synthetic mock reading 207 GB via `pread64`).
- `T@50 / 100 / 250`: `loop_rss` flat at `51.2 / 51.7 / 59.5 MB`, `peak_rss` `51.2 / 63.0 / 102.0 MB` (`turn_ms` `101 / 176 / 400 ms` on local mock because every turn re-reads all prior tool payloads via `pread64`).

## Workload W (`1..10,000` turns) & Storage Writer Switch Evaluation

| Backend | N | Arm | `turn_ms` | `close_ms` | `res_ms` | `peak_rss` (MB) | `netW` (MB) | `disk` (KB) |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| SQLite strict | 1 | `base-def` | 1.67 | 0.3 | 1.7 | 8.8 | 0.03 | 11.5 |
| SQLite strict | 1 | `w2a-v8sw` | 1.45 | 0.4 | 1.4 | 9.7 | **0.02** (-39%) | **4.5** (-58%) |
| SQLite strict | 1,000 | `base-def` | 0.69 | 23.5 | 17.5 | 15.5 | 6.59 | 590.5 |
| SQLite strict | 1,000 | `w2a-v8` | 0.68 | 22.2 | **8.1** | 16.1 | 6.66 | 623.5 |
| SQLite strict | 1,000 | `w2a-v8sw` | 1.09 | 22.1 | **7.1** | 16.2 | 6.64 | 617.0 |
| SQLite strict | 10,000 | `base-v8` | 0.65 | 240.0 | 56.1 | 57.9 | 66.13 | 5,870.5 |
| SQLite strict | 10,000 | `w2a-v8` | 0.65 | 443.9 | 56.5 | 63.7 | 66.13 | 5,871.5 |
| SQLite strict | 10,000 | `w2a-v8sw` | 0.65 | 445.0 | 56.1 | 63.2 | 66.10 | 5,863.0 |
| Postgres strict | 10,000 | `base-v8` | 0.68 | 240.7 | 50.2 | 57.0 | — | — |
| Postgres strict | 10,000 | `w2a-v8` | 0.68 | 444.8 | **49.2** | 61.5 | — | — |
| Postgres strict | 10,000 | `w2a-v8sw` | 0.68 | 445.1 | **48.8** | 60.9 | — | — |

### N-1 Format Safety Note
Per `bin/nanocode-sim/formats.txt` and `docs/FORMATS.md`, none of the unflipped formats (`nanocode_formats_table 2`, `gatelog_template 1`, `gatelog_template_dict 1`, `gatelog_lazy_spill 1`, `gatelog_snapshot 7/8`, `gatelog_snapshot_turns 1`, `claude_fold_cold 3`) have a `deployed <date>` marker yet; `nanocode-sim --tidy` enforces refusing default writer flips before reader deployment. No default writers were flipped; all were benchmarked via opt-in switches (`w2a-v8` / `w2a-v8sw`).
