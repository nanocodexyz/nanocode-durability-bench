# Lane 7: nanocode 014677c10 + nanocode-ts e34a59f at head (2026-12-04, round 2)

The combined GateLog durability cost scoreboard, with every arm run on one host, plus two v6 snapshot writer arms. Deltas below are against the round-1 run (`2026-12-04-lane7-18a9bd8-2f75339-combined`, Slate v4).

- Host: AMD EPYC 9554, 5 vCPU, 30 GiB, kernel 6.18.56 (hosted-epyc-03, hosted, shared). This is the same machine as v4.
- Native arms: nanocode 014677c10fc0006c7f1bc90cf31ea92e2c4f37d1, bench 687c2cc (#150 content, with the `-v6w` arm), in directory `2026-12-04-lane7-014677c-native`.
- TS / DO / Worker / Vercel arms: nanocode-ts e34a59f60c7e351723af2c94783a2171dcd123e5 with sdk 57d8e806f1ae (the v6 read path), in directory `2026-12-04-lane7-e34a59f-ts`. Bench 4173168 is the #154 head before its review fixups (86d8dcf). Those fixups change only the compaction workload, retry bounds, a rebuild touch, and a fail-fast check for unrotated Vercel runs past 5,000 turns, none of which this run used.
- Block arms: final reference rows (`block-ref.jsonl`) from the fec6c5c run, the same as in v4.
- N = 1, 100, 1000, 3200, 6400, 3 repeats. No DNF cells, no hangs, and no hang retries.

Regenerate:

```
python3 scoreboard.py results/2026-12-04-lane7-014677c-native/results.jsonl \
  results/2026-12-04-lane7-e34a59f-ts/results.jsonl \
  results/2026-12-04-lane7-014677c-e34a59f-combined/block-ref.jsonl \
  --out results/2026-12-04-lane7-014677c-e34a59f-combined/SCOREBOARD.md \
  --json results/2026-12-04-lane7-014677c-e34a59f-combined/scoreboard.json
```

## What changed since v4

- **Vercel now runs to 6.4K.** The old cap of 1,000 turns existed because an unrotated Workflow run stops at world's DEFAULT_MAX_EVENTS_PER_RUN = 25,000 events, and W writes about 4 events per turn (6.4K turns needs 25,606). Since #154 the Vercel arms rotate the way the shipped App does (`Harness.defaultRotateEvents` = 400). That gives 9 world runs at 1K and 17 at 6.4K (25,894 events in total). Rotation cuts resume, because only the current run is replayed: ts-vercel-gatelog cold resume at 1K dropped from 404 to 169 ms and vercel-nc-gatelog from 688 to 374 ms. It costs about 7% more written per turn (163 to 174 KB at 1K), because each new run writes its own start state.
- **Retained heap is read on every DO and Worker arm at every N**, including N=1. The driver pumps /stats until HeapProfiler.collectGarbage answers. ts-do-mem idle also reads now (1,053 KiB/session), because /stats no longer calls the SQL API on the memory DO.
- **Native resume is faster at nanocode 014677c10:** sqlite-strict cold resume at 6.4K went from 181 to 163 ms and warm from 185 to 152 ms; pg-strict cold at 1K went from 134 to 101 ms. Written bytes per turn are unchanged.

## v6 snapshot writer arms (`-v6w`)

- **nc-gatelog-sqlite-strict-v6w** (`nanocode_gatelog::sim::write_snapshots_at(6)`): cold resume is 25.5 ms against 42.3 ms for the default writer at 1K, and 150 against 163 ms at 6.4K. Warm resume is 136 against 152 ms at 6.4K. It writes slightly more (6.62 against 6.58 KB/turn) and reads 569 KB on resume against 471 KB at 6.4K.
- **ts-do-gatelog-v6w** (the `-snap` arm on gates wasm built with SNAPSHOT_WRITE=6): resume reads 521 KB against 494 KB at 1K. Cold resume is 217 against 207 ms at 1K and 456 against 473 ms at 6.4K, both within noise. Warm resume is 61 against 70 ms at 1K and 255 against 281 ms at 6.4K.

## Written bar and resume

N = 1000 (v4 value in brackets where it moved 3% or more):

| arm | written/turn | ÷floor | pages/fsync | resume cold ms | resume warm ms | peak RSS MB | idle KiB/session |
|---|---|---|---|---|---|---|---|
| nc-mem | 0 KB | - | - | - | - | 13.1 (14) | 10.7 |
| nc-gatelog-sqlite-strict | 6.58 KB | 1.6 | 1.6 | 42.3 (35.2) | 25.3 (26.7) | 21.3 | 18.7 |
| nc-gatelog-sqlite-strict-v6w | 6.63 KB | 1.61 | 1.61 | 25.5 | 20.2 | 19.6 | 18.7 |
| nc-gatelog-sqlite-strict-nosnap | 6.44 KB | 1.57 | 1.57 | 79.5 (97.4) | 72.9 | 16.5 | 18.6 (18.1) |
| nc-gatelog-sqlite-process | 2.49 KB | 1.46 | - | 40.4 (52.2) | 25.1 | 21.4 | 18.5 |
| nc-gatelog-pg-strict | 10.2 KB | 2.48 | 2.48 | 101 (134) | 74.7 (78.4) | 15 | 18.3 |
| nc-gatelog-pg-process | 2.03 KB (1.88 KB) | 1.2 (1.1) | - | 106 (121) | 79.9 | 15.1 | 17.1 (17.9) |
| ts-do-mem | 0 KB | - | - | - | - | 214 | 1053 |
| ts-do-gatelog | 9.63 KB | 2.3 | 2.3 | 311 (294) | 167 (152) | 211 | 962 |
| ts-do-gatelog-snap | 9.63 KB | - | - | 207 | 69.5 | 212 | - |
| ts-do-gatelog-v6w | 9.63 KB | - | - | 217 | 61.2 | 210 | - |
| ts-vercel-mem | 0 KB | - | - | - | - | 151 | 1355 |
| ts-vercel-gatelog | 174 KB (163 KB) | 102 (95.9) | - | 169 (404) | 15 (119) | 316 (286) | 2428 |
| ts-cf-worker-warm | 23.5 KB | 2.83 | 2.83 | 298 (319) | 136 (150) | 297 | 270 |
| ts-cf-worker-cold | 93.2 KB | 5.61 | 5.61 | 222 (182) | 81.5 (73.4) | 252 | 271 |
| ts-cf-worker-shards | 23.5 KB | - | - | - | - | 297 | 26.8 (30.6) |
| vercel-nc-gatelog | 174 KB (162 KB) | 102 (95.6) | - | 374 (688) | 356 (511) | 347 (313) | - |
| vercel-nc-gatelog-nolive | 152 KB (140 KB) | 89.1 (82.1) | - | 370 (683) | 363 (542) | 321 (276) | - |
| nc-gatelog-block-strict | 4.6 KB | 1.12 | 1.12 | 98.3 | 77.9 | 13.9 | 17.3 |
| nc-gatelog-block-process | 0.528 KB | 0.311 | - | 98.1 | 74 | 14.2 | 17.5 |

N = 6400 (v4 value in brackets where it moved 3% or more):

| arm | written/turn | ÷floor | pages/fsync | resume cold ms | resume warm ms | peak RSS MB | idle KiB/session |
|---|---|---|---|---|---|---|---|
| nc-mem | 0 KB | - | - | - | - | 38.4 | 10.7 |
| nc-gatelog-sqlite-strict | 6.58 KB | 1.6 | 1.6 | 163 (181) | 152 (185) | 51.9 | 18.7 |
| nc-gatelog-sqlite-strict-v6w | 6.62 KB | 1.61 | 1.61 | 150 | 136 | 52 | 18.7 |
| nc-gatelog-sqlite-strict-nosnap | 6.45 KB | 1.57 | 1.57 | 509 (526) | 497 (527) | 45.1 | 18.6 (18.1) |
| nc-gatelog-sqlite-process | 0.932 KB | 0.548 | - | 172 (184) | 156 (177) | 51.9 | 18.5 |
| nc-gatelog-pg-strict | 9.45 KB | 2.31 | 2.31 | 536 (557) | 520 | 43.9 | 18.3 |
| nc-gatelog-pg-process | 1.24 KB | 0.732 | - | 540 (560) | 538 | 43.9 | 17.1 (17.9) |
| ts-do-mem | 0 KB | - | - | - | - | 281 | 1053 |
| ts-do-gatelog | 9.58 KB | 2.32 | 2.32 | 1018 (938) | 759 (707) | 270 | 962 |
| ts-do-gatelog-snap | 9.58 KB | - | - | 473 | 281 | 276 | - |
| ts-do-gatelog-v6w | 9.58 KB | - | - | 456 | 255 | 279 | - |
| ts-vercel-mem | 0 KB | - | - | - | - | 191 | 1355 |
| ts-vercel-gatelog | 175 KB | 103 | - | 432 | 61 | 504 | 2428 |
| ts-cf-worker-warm | 24.2 KB | 2.94 | 2.94 | 961 (914) | 737 (696) | 499 (599) | 270 |
| ts-cf-worker-cold | 320 KB | 18.7 | 18.7 | 409 | 218 (190) | 451 | 271 |
| ts-cf-worker-shards | 24.2 KB | - | - | - | - | 611 (583) | 26.8 (30.6) |
| vercel-nc-gatelog | 175 KB | 103 | - | 1290 | 1167 | 534 | - |
| vercel-nc-gatelog-nolive | 150 KB | 88.5 | - | 1370 | 1196 | 538 | - |
| nc-gatelog-block-strict | 4.71 KB | 1.15 | 1.15 | 540 | 519 | 38.6 | 17.3 |
| nc-gatelog-block-process | 0.623 KB | 0.367 | - | 569 | 524 | 38.6 | 17.5 |

## Isolate heap (DO / Worker), median of 3 repeats

| arm | N=1 retained / peak MiB | N=1000 retained / peak MiB | N=6400 retained / peak MiB |
|---|---|---|---|
| ts-cf-worker-cold | 2.4 / 3.5 (v4 not read) | 13.1 / 17.5 (v4 not read) | 38.2 / 46.9 (v4 not read) |
| ts-cf-worker-shards | 3.1 / 3.5 (v4 not read) | 9.9 / 13.9 (v4 not read) | 32.9 / 33.8 (v4 not read) |
| ts-cf-worker-warm | 3.1 / 3.5 (v4 not read) | 9.9 / 13.1 (v4 not read) | 32.7 / 33.7 (v4 not read) |
| ts-do-gatelog | 2.9 / 3.4 (v4 not read) | 9.4 / 19.7 (v4 9.2) | 29.2 / 51.1 (v4 32.0) |
| ts-do-gatelog-snap | 2.9 / 3.4 (new arm) | 9.6 / 20.0 (new arm) | 33.5 / 56.9 (new arm) |
| ts-do-gatelog-v6w | 2.9 / 3.4 (new arm) | 9.6 / 20.0 (new arm) | 33.3 / 56.7 (new arm) |
| ts-do-mem | 2.9 / 3.2 (v4 not read) | 9.7 / 20.0 (v4 9.6) | 34.7 / 58.2 (v4 33.9) |

## sqlite-strict cold resume at 6.4K: where the time goes

The run below used a split build on the shared Linux VM, median of 5. resume_ms covers session open through the first request.

| phase | default writer ms | v6w ms |
|---|---|---|
| process exec to main (not in resume_ms) | 5.8 | - |
| SQLite connect | 1.8 | - |
| session open and restore (incl. connect, reads 406 KB) | 125.7 | 104 |
| first request (builds a 5.86 MB body, because W never compacts) | 63.6 | 68.6 |
| total | 199 | 169 |

The matrix median for this cell is 162.9 ms, and warm resume is 177 ms (117 + 61). perf on a dedicated box splits the time as follows: zstd decode about 25%, ClaudeFold unpack about 17%, `LiveContext::from_kept_reader` about 14%, and the re-snapshot at close (`Kept::encode`, zstd) about 20%, which falls outside resume_ms. Against the memory lane's 85-90 ms, most of the gap is the first-request body build (about 60 ms) plus differences in machine and in what each measurement covers.
