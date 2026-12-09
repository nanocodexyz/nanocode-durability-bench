# Lane 7: nanocode a861da2f4 + nanocode-ts 23c1133 at head (2026-12-04, round 3)

The combined GateLog durability cost scoreboard on the director's 12-04 14:03 PST pins, with every arm run on one host. Native arms ran twice: with sections off (nanocode's default) and with sections on (`-sec` rows). Deltas below are against round 2 (`2026-12-04-lane7-014677c-e34a59f-combined`, Slate v6).

- Host: AMD EPYC 9554, 5 vCPU, 30 GiB, the same shared Linux VM as v4 and v6.
- Native arms: nanocode a861da2f41e738692de2d25e47193c4a171a9cdc. Sections off is in `2026-12-04-lane7-a861da2f4-native` (bench f7e8da1, then 169aa60), sections on is in `2026-12-04-lane7-a861da2f4-native-sec` (bench 169aa60). Combined renames the sections-on arms to `<arm>-sec` (`native-sec-renamed.jsonl`).
- TS / DO / Worker arms: release build-23c1133, i.e. nanocode-ts 23c113395765e8136539ec803f33d27d065ad8e5, SDK e84873e3dff52be5255194896d84a3187bf7a509, gates wasm a4135a9cbf104fd76a3c (tarball sha256 a5789f0630920cc270ef0ce356229014140de63ec85e25fe012a36e54f39fc40). The bench builds the wasm from that SDK source; `pins-ts.json` confirms nanocode-ts 23c1133 and SDK e84873e3. They're in `2026-12-04-lane7-23c1133-ts`, bench 169aa60 (= #169). N ≥ 3200, idle and start also carry the #178 startup watchdog.
- Bench 169aa60 predates #166, so Postgres and DO snapshot defaults are the same as in v6. It also predates #175's `run.py` changes, so Postgres `resume_read_bytes` here is still logical SQL bytes and the server is not sampled during resume. `SCOREBOARD.md` is rendered with main's `scoreboard.py` after #175 (Postgres strict write floor 4.1 KB, client+server memory bars); the per-cell numbers in `scoreboard.json` match the pre-#175 render exactly.
- Vercel arms are not in this round.
- Block arms: final reference rows (`block-ref.jsonl`) from the fec6c5c run, the same as in v4 and v6.
- N = 1, 100, 1000, 3200, 6400, 3 repeats. 0 DNF in the final data.

## How the TS data was assembled

1. The first TS run ran N ≤ 1000. One cell, ts-do-mem N=1000 r3, was a DNF that hit the 2,400 s timeout. It was rerun in `-fill1000`. The run was stopped during N=3200.
2. The hang came from workerd: it sometimes never reports its HTTP listen socket, so every thread sits in a futex/epoll wait with no listener. The 120 s call watchdog did not cover startup. [#178](https://github.com/t/workspace/nanocode-durability-bench/pull/178) adds `TS_DO_START_TIMEOUT_MS` (60 s), kills the traced workerd and raises a Hang, so the cell retries once.
3. N = 3200 and 6400 (run, resume, fsync) were rerun with the startup-timeout fix in `-hi`, with 0 hangs and 0 DNF. ts-cf-worker-cold fsync at 6400 and the idle/start cells (at n0 = 3200, as before) ran in `-tail` / `-tail2`.
4. `2026-12-04-lane7-23c1133-ts/results.jsonl` is the first run (N ≤ 1000 without the DNF), plus the fill, plus `-hi`, `-tail` and `-tail2`. Each part's logs are under `logs-<part>/`.

**Caveat:** an orphan workerd left over from a stopped a0cfb44 run used about 9% of one core during part of the sections-off native run. It was killed at 22:48 UTC. Sections-off native turn times are within about 6% of v6, so its effect is within noise.

Regenerate:

```
python3 scoreboard.py results/2026-12-04-lane7-a861da2f4-native/results.jsonl \
  results/2026-12-04-lane7-a861da2f4-23c1133-combined/native-sec-renamed.jsonl \
  results/2026-12-04-lane7-23c1133-ts/results.jsonl \
  results/2026-12-04-lane7-a861da2f4-23c1133-combined/block-ref.jsonl \
  --out results/2026-12-04-lane7-a861da2f4-23c1133-combined/SCOREBOARD.md \
  --json results/2026-12-04-lane7-a861da2f4-23c1133-combined/scoreboard.json
```

## What changed since v6

- **The sections-off cold resume regression seen on nanocode cccacbb is not there at a861da2f4**, so no bisect was run. At 6.4K: sqlite-strict 121 ms (163 in v6), sqlite-process 122 (172), sqlite-strict-v6w 110 (150), pg-strict 513 (536), pg-process 521 (540). SQLite peak RSS fell to 44.7 MB from 51.9 MB. Written per turn is unchanged.
- **Sections on** halves SQLite cold resume again: at 6.4K sqlite-strict-sec is 58.9 ms and sqlite-process-sec 66.3 ms. Cost per 1M turns for sqlite-strict is 2.11 with sections off, 1.45 with sections on, and 2.67 in v6. Sections on writes 1-7% more per turn. Postgres is within noise either way.
- **DO arms:** turn time is 5-20% lower. ts-do-gatelog-snap and -v6w cold resume at 6.4K are 372 and 352 ms (473 and 456 in v6), and warm resume is 164 and 129 ms (281 and 255). Cost per 1M turns falls from 24.5 to 17.9. Rows and requests per turn are unchanged (table below).
- **Worker arms moved the wrong way, consistently across repeats:** ts-cf-worker-warm and -shards peak RSS is about 10% higher at every N (328 against 295 MB at 1K, 470 against 426 at 3.2K). ts-cf-worker-cold cold resume at 6.4K is 439-461 ms against 399-416 in v6. Not bisected. The 1K native resume moves in the tables (sqlite-strict-v6w 32.7 against 25.5, pg-strict 114 against 101) fall within the repeat spread of both runs.

## Deltas

N = 1000 (v6 value in brackets where it moved 3% or more; -sec rows compare with their sections-off arm in v6):

| arm | turn ms | CPU ms/turn | written/turn | resume cold ms | resume warm ms | peak RSS MB | $ per 1M turns |
|---|---|---|---|---|---|---|---|
| nc-mem | 0.496 | 0.495 | 0 KB | - | - | 13 | - |
| nc-gatelog-sqlite-strict | 1.59 | 0.97 | 6.62 KB | 20.8 (42.3) | 15.8 (25.3) | 18.7 (21.3) | 0.672 (0.944) |
| nc-gatelog-sqlite-strict-v6w | 1.62 | 1.01 (0.96) | 6.66 KB | 32.7 (25.5) | 16.8 (20.2) | 19.1 | 0.814 (0.738) |
| nc-gatelog-sqlite-strict-nosnap | 1.53 (1.61) | 0.973 | 6.47 KB | 89.5 (79.5) | 66.7 (72.9) | 15.8 (16.5) | 1.4 (1.29) |
| nc-gatelog-sqlite-process | 0.86 | 0.85 | 2.53 KB | 32.4 (40.4) | 15.8 (25.1) | 19 (21.4) | 0.715 (0.834) |
| nc-gatelog-pg-strict | 1.41 (1.46) | 0.905 (0.936) | 10.1 KB | 114 (101) | 72.8 | 14.5 (15) | 2.19 (2.06) |
| nc-gatelog-pg-process | 1.03 (0.995) | 0.865 | 2.03 KB | 112 (106) | 71.5 (79.9) | 14.6 (15.1) | 1.76 (1.71) |
| nc-mem-sec | 0.549 (0.5) | 0.546 (0.499) | 0 KB | - | - | 13.1 | - |
| nc-gatelog-sqlite-strict-sec | 1.69 (1.57) | 1.01 (0.954) | 6.75 KB | 19.7 (42.3) | 13 (25.3) | 17.7 (21.3) | 0.657 (0.944) |
| nc-gatelog-sqlite-process-sec | 0.911 | 0.897 | 2.65 KB (2.49 KB) | 26.7 (40.4) | 15.1 (25.1) | 17.6 (21.4) | 0.644 (0.834) |
| nc-gatelog-pg-strict-sec | 1.4 (1.46) | 0.856 (0.936) | 10.2 KB | 112 (101) | 73.9 | 14.6 | 2.18 (2.06) |
| nc-gatelog-pg-process-sec | 0.998 | 0.856 | 2.04 KB | 124 (106) | 71.1 (79.9) | 14.8 | 1.91 (1.71) |
| ts-do-mem | 5.02 (5.57) | 6.44 (6.87) | 0 KB | - | - | 215 | - |
| ts-do-gatelog | 6.59 (7.47) | 6.91 (7.42) | 9.63 KB | 311 | 158 (167) | 212 | 18.8 |
| ts-do-gatelog-snap | 6.63 (8.28) | 6.9 (8.12) | 9.63 KB | 191 (207) | 55.2 (69.5) | 210 | 17.6 (18.7) |
| ts-do-gatelog-v6w | 6.32 (7.33) | 6.7 (7.65) | 9.63 KB | 180 (217) | 41.1 (61.2) | 211 | 17.6 (18.7) |
| ts-cf-worker-warm | 8.93 (10.2) | 9.22 (10.2) | 23.5 KB | 348 (298) | 175 (136) | 327 (297) | 5.08 |
| ts-cf-worker-cold | 33.4 (36.6) | 35.1 (38.5) | 93.4 KB | 221 | 64.9 (81.5) | 255 | 7.9 |
| ts-cf-worker-shards | 9.25 (9.63) | 9.48 (9.83) | 23.5 KB | - | - | 329 (297) | 3.07 |

N = 6400 (v6 value in brackets where it moved 3% or more; -sec rows compare with their sections-off arm in v6):

| arm | turn ms | CPU ms/turn | written/turn | resume cold ms | resume warm ms | peak RSS MB | $ per 1M turns |
|---|---|---|---|---|---|---|---|
| nc-mem | 0.529 | 0.528 | 0 KB | - | - | 36.8 (38.4) | - |
| nc-gatelog-sqlite-strict | 1.3 (1.38) | 0.954 | 6.6 KB | 121 (163) | 104 (152) | 44.7 (51.9) | 2.11 (2.67) |
| nc-gatelog-sqlite-strict-v6w | 1.35 (1.4) | 0.975 (1.03) | 6.63 KB | 110 (150) | 87.7 (136) | 44.7 (52) | 1.99 (2.53) |
| nc-gatelog-sqlite-strict-nosnap | 1.36 | 0.955 (1) | 6.46 KB | 503 | 477 (497) | 41.2 (45.1) | 6.36 |
| nc-gatelog-sqlite-process | 0.882 (0.935) | 0.873 (0.919) | 0.942 KB | 122 (172) | 107 (156) | 44.9 (51.9) | 2.01 (2.66) |
| nc-gatelog-pg-strict | 1.47 | 0.913 | 9.43 KB | 513 (536) | 485 (520) | 39.9 (43.9) | 6.94 (7.26) |
| nc-gatelog-pg-process | 0.994 (1.06) | 0.864 (0.916) | 1.27 KB | 521 (540) | 480 (538) | 40 (43.9) | 6.62 (6.89) |
| nc-mem-sec | 0.519 (0.54) | 0.518 (0.54) | 0 KB | - | - | 36.8 (38.4) | - |
| nc-gatelog-sqlite-strict-sec | 1.33 (1.38) | 0.97 | 6.7 KB | 58.9 (163) | 53 (152) | 46.7 (51.9) | 1.45 (2.67) |
| nc-gatelog-sqlite-process-sec | 0.882 (0.935) | 0.872 (0.919) | 0.995 KB (0.932 KB) | 66.3 (172) | 54.8 (156) | 46.7 (51.9) | 1.41 (2.66) |
| nc-gatelog-pg-strict-sec | 1.42 | 0.911 | 9.46 KB | 487 (536) | 481 (520) | 40.3 (43.9) | 6.66 (7.26) |
| nc-gatelog-pg-process-sec | 1.04 | 0.876 (0.916) | 1.25 KB | 528 | 483 (538) | 40.1 (43.9) | 6.7 |
| ts-do-mem | 4.3 (4.54) | 4.47 | 0 KB | - | - | 278 | - |
| ts-do-gatelog | 5.79 (6.04) | 5.05 | 9.58 KB | 984 (1018) | 728 (759) | 266 | 25.2 |
| ts-do-gatelog-snap | 5.74 | 4.97 | 9.57 KB | 372 (473) | 164 (281) | 271 | 17.9 (24.5) |
| ts-do-gatelog-v6w | 5.68 (6.22) | 4.91 (5.33) | 9.58 KB | 352 (456) | 129 (255) | 274 | 17.9 (24.4) |
| ts-cf-worker-warm | 11.1 (11.5) | 10.2 (10.5) | 24.2 KB | 1061 (961) | 732 | 573 (499) | 15.9 |
| ts-cf-worker-cold | 126 (140) | 132 (146) | 322 KB | 458 (409) | 229 (218) | 402 (451) | 20.5 |
| ts-cf-worker-shards | 11.3 | 10.5 | 24.2 KB | - | - | 621 | 3.08 |

DO / Worker storage per turn (same at every N; N = 6400 shown):

| arm | rows written | rows read | object requests |
|---|---|---|---|
| ts-do-gatelog | 1 | 1 | 1 |
| ts-do-gatelog-snap | 1 | 1 | 1 |
| ts-do-gatelog-v6w | 1 | 1 | 1 |
| ts-cf-worker-warm | 2 | 9 | 3 |
| ts-cf-worker-cold | 4 | 6414 | 5 |
| ts-cf-worker-shards | 2 | 9 | 3 |
