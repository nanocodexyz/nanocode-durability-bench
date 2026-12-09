# nanocode gate log on native SQLite: 78de752a7 vs 37a8f854e

nanocode-driver, arms nc-mem, nc-gatelog-sqlite-strict (synchronous FULL), nc-gatelog-sqlite-process (NORMAL), and at 37a8f854e
also nc-gatelog-file-strict (the local gate file store), N = 1000, modes run, resume, fsync, idle, start, matrix.py one repeat at
a time alternating the two builds (3 repeats each). Hardware: AMD EPYC 9354, 4 vCPU (5 visible), kernel 6.18.56, a shared Linux VM shared with other build jobs, not the f4-metal-small boxes of results/lanes, so compare within this directory only.

- 78de752a7 (lane-78de752a7.jsonl): driver at c484736, the SQLite arms on the driver's own rusqlite host (78de752a7 predates
  nanocode-store-sqlite, f017f2199), the same binary as results/2026-12-03-nc-gates-sqlite-a731c4569-vs-78de752a7, rerun here
  interleaved with 37a8f854e.
- 37a8f854e (lane-37a8f854e.jsonl): driver at 08c2442, the SQLite arms on nanocode_store_sqlite::Sqlite, the native host nc-lite
  and NANOCODE_SESSIONS=gates-sqlite use. Between the two: f017f2199 (native SQLite host, one-call sole-writer gate log),
  33e8d99c9 (WAL checkpoint every 128 pages), 32b2974b2 (Settle::Ordered commits skip the fsync at FULL), 1cf618b78 (resume
  without cloning JSON trees), 37a8f854e (a facts-only scratch journal's store runs on the caller's runtime), and 66 more.

So the strict and process deltas are nanocode's commits plus the move from the driver's host to nanocode's own.

| N = 1000, medians of 3 | strict 78de752a7 | strict 37a8f854e | process 78de752a7 | process 37a8f854e | file-strict 37a8f854e |
|---|---|---|---|---|---|
| turn ms (mean) | 6.41 (5.21-6.75) | 5.49 (4.54-5.57) | 4.67 (4.51-4.92) | 4.09 (3.96-4.26) | 4.80 (4.64-4.96) |
| turn ms p50 | 5.53 | 4.38 | 4.21 | 3.71 | 4.47 |
| overhead vs nc-mem, same repeat | 2.26 | 0.92 | 0.52 | 0.47 | 1.14 |
| overhead per repeat (1, 2, 3) | 2.26, 1.51, 2.67 | 0.92, 0.87, 2.07 | 0.52, 1.21, 0.43 | -0.48, 0.60, 0.47 | 0.23, 1.30, 1.14 |
| written/turn | 9.91 KB | 10.0 KB | 5.82 KB | 5.93 KB | 5.37 KB |
| rows/turn | 1.001 | 1.001 | 1.001 | 1.001 | - |
| fsyncs / 1000 turns | 1015 | 1039 | 11 | 35 | 1001 |
| disk after close | 545 KB | 541 KB | 545 KB | 537 KB | 488 KB |
| resume cold ms | 92.4 (83.7-114) | 86.8 (85.1-113) | 92.2 (78.1-117) | 87.2 (72.3-137) | 76.5 (73.4-141) |
| resume warm ms | 53.0 (52.1-60) | 40.4 (36.8-58.5) | 46.5 (44.2-54.8) | 40.1 (35.3-58.7) | 35.2 (34.8-74.7) |
| read on resume (rchar) | 549 KB | 553 KB | 549 KB | 553 KB | 489 KB |
| peak RSS MB | 33.0 | 34.6 | 32.9 | 34.4 | 32.8 |
| idle KiB/session | 50.8 | 51.5 | 51.9 | 52.6 | 51.7 |
| main to ready ms (start) | 17.4 | 12.3 | 7.16 | 5.42 | 2.06 |

nc-mem turn ms per repeat: 78de752a7 4.15, 3.71, 4.08; 37a8f854e 4.57, 3.66, 3.50. The in-memory baseline itself moves by up to
1 ms between repeats on this Hand (other jobs share it), so overhead is each arm's turn time minus nc-mem's in the same repeat, and
the median of those. At N = 1000 nc-mem's turn is dominated by the request body growing with the transcript (1.02 GB of request
bodies over 2,000 requests), which every arm pays alike.

Read: at synchronous FULL the gate log on nanocode's native host costs about 0.9 ms a turn over memory with one fsync per turn
(1.04 including checkpoints) and one row per turn, against Allen's SQLite store at FULL with about 6 fsyncs and 16 rows per turn
(SCOREBOARD.md, f4-metal-small, N = 100). The file-strict arm's start is the fastest here; its turn overhead is within this Hand's
noise of the SQLite strict arm.
