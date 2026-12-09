# nanocode gate log on native SQLite: 845d99b8e vs 37a8f854e, with Allen on the same host

Same Hand, same driver, same build settings for both nanocode builds: nanocode-driver source at 08c2442, generated build as
build.sh does (path dependencies, nanocode's [patch.crates-io], [profile.release*] and .cargo/config.toml [env], so bundled
SQLite has fdatasync), plus `features = ["code-mode"]` on the nanocode dependency: with default features off, nanocode at
both commits needs code-mode to compile. Allen 76b955c through allen-driver/build.sh at cee7dc4 (rustc 1.100.0, the toolchain
Allen pins). Hardware: AMD EPYC 9354, 4 vCPU (5 visible), kernel 6.18.56, a shared Linux VM that other build jobs share
(load 3-9 during these runs), not the f4-metal-small boxes of results/lanes, so compare within this directory only.

- after: nanocode 845d99b8e (master head, 2026-12-03 09:30 UTC). Between the two, 20 commits, among them 359013783 (a
  facts-only session's scratch operation journal stops serializing its whole state to JSON on each of its two commits per
  turn), c703597e0, 18c05a3f0, 08926cb36, c06c5bf0b and 1b5464cdd (shared store queues, actor state, Claude client and
  request reuse; the last three also speed up nc-mem).
- before: nanocode 37a8f854e (results/2026-12-03-nc-gates-sqlite-37a8f854e-vs-78de752a7 ran it with the same driver
  source, built without the code-mode feature).

## Run mode, N = 1000, 9 interleaved repeats (run-9x.json)

interleave.py runs every arm of all three builds once per repeat, rotating the order each repeat; overhead is each arm's turn
time minus its own harness's in-memory arm in the same repeat, then the median; CPU is the process's user + system time per
turn (getrusage of the child).

| median of 9 | turn ms | p50 | p99 | overhead vs mem | CPU ms/turn | CPU over mem |
|---|---|---|---|---|---|---|
| nc-gatelog-sqlite-strict 845d99b8e | **5.70** | 5.08 | 16.1 | **1.44** | 4.62 | 0.54 |
| nc-gatelog-sqlite-strict 37a8f854e | 6.98 | 6.15 | 20.3 | 1.86 | 5.81 | 1.08 |
| allen-sqlite-strict 76b955c | 7.36 | 4.93 | 29.0 | 2.92 | 2.83 | -0.68 |
| nc-gatelog-sqlite-process 845d99b8e | **4.97** | 4.33 | 13.0 | **0.71** | 4.53 | 0.56 |
| nc-gatelog-sqlite-process 37a8f854e | 6.06 | 5.38 | 22.8 | 1.00 | 5.49 | 0.75 |
| nc-gatelog-file-strict 845d99b8e | 5.59 | 5.02 | 15.6 | 1.50 | 4.73 | 0.75 |
| nc-gatelog-file-strict 37a8f854e | 6.90 | 6.12 | 23.2 | 2.00 | 5.75 | 0.98 |
| nc-mem 845d99b8e | 4.09 | 3.83 | 11.4 | - | 3.93 | - |
| nc-mem 37a8f854e | 4.76 | 4.26 | 14.7 | - | 4.52 | - |
| allen-mem 76b955c | 3.78 | 3.48 | 12.9 | - | 3.54 | - |

At synchronous FULL the gate log turn is 23% faster than Allen's SQLite store at FULL (5.70 vs 7.36 ms) with half its
overhead over memory (1.44 vs 2.92 ms), 1 row and 1.04 fsyncs a turn against 16 rows and 6.1 fsyncs. Allen's store spends
its time waiting on its fsyncs (138 voluntary context switches a turn) rather than on CPU.

## Matrix, N = 1000, 3 repeats (lane-*.jsonl)

nanocode-driver/matrix.py at cee7dc4, one repeat at a time alternating 845d99b8e, 37a8f854e and Allen (allen-driver's arms
through the same matrix.py with HERE pointed at allen-driver). fsync is repeat 1 under strace; resume copies repeat 1's run and
drops the OS caches first.

| N = 1000, medians of 3 | strict 845d99b8e | strict 37a8f854e | allen strict | process 845d99b8e | process 37a8f854e | file-strict 845d99b8e |
|---|---|---|---|---|---|---|
| written/turn | 10.0 KB | 10.0 KB | 229 KB | 5.94 KB | 5.90 KB | 5.16 KB |
| rows/turn | 1.001 | 1.001 | 16.0 | 1.001 | 1.001 | - |
| fsyncs/turn | 1.039 | 1.039 | 6.14 | 0.035 | 0.035 | 1.001 |
| disk after close | 537 KB | 541 KB | 6.22 MB | 541 KB | 528 KB | 488 KB |
| resume cold ms | 133 (130-622) | 131 (127-145) | 263 (220-281) | 112 (99.8-706) | 137 (114-139) | 110 (108-543) |
| resume warm ms | 46.3 (45.4-672) | 66.0 (43.4-93.9) | 79.7 (72.6-91) | 77.3 (59.1-488) | 57.3 (41.8-68.2) | 71.6 (55.3-690) |
| read on resume (rchar) | 549 KB | 553 KB | 11.5 MB | 553 KB | 541 KB | 488 KB |
| peak RSS MB | 33.9 | 34.1 | 24.0 | 33.8 | 34.0 | 32.4 |
| idle KiB/session | 36.4 | 52.0 | 15.5 | 35.9 | 51.6 | 35.6 |
| main to ready ms (start) | 15.8 | 9.76 | 12.9 | 11.5 | 8.91 | 1.80 |

The matrix's own turn times are left out: nc-mem moved 3.7-6.4 ms between its repeats under the shared load, so overhead per
repeat there spreads more than the differences it would show (run-9x.json is the turn-time comparison). The cold resume
outliers (500-700 ms) are single repeats that ran during concurrent builds; resume does not change between the builds.
Still behind Allen at this head: peak RSS, idle KiB/session.

## Commands

    python3 interleave.py 9 1000 run-9x.json memH=drv-845d99b8e:nc-mem fullH=drv-845d99b8e:nc-gatelog-sqlite-strict:memH ... memA=allen-driver:allen-mem fullA=allen-driver:allen-sqlite-strict:memA
    NC_DRIVER_BIN=drv-<sha> python3 nanocode-driver/matrix.py --out lane-<sha>.jsonl --points 1000 --repeats R --rep-from R --arms nc-mem,nc-gatelog-sqlite-strict,nc-gatelog-sqlite-process,nc-gatelog-file-strict --modes run,resume,fsync,idle,start
