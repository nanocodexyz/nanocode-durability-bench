# nanocode native SQLite: fsyncs and disk after close

nanocode-driver (bench 3d6b7cc) and omp-driver on one m4-metal-small (FRA, AMD EPYC 4245P, 12 vCPU; f4-metal-small/FRA2 was out of stock). Dist builds of nanocode f68e1be43 (scoreboard #57), 518e67a59 (master before this lane) and 518e67a59 plus 9e048e3b6 (`perf(store-sqlite): set synchronous before the WAL switch on open`). Run mode 5 repeats, arm order rotated per repeat, medians; fsync mode once (strace -f -c fsync, fdatasync, sync_file_range, msync, whole run incl. close). Command: `measure.sh OUT 5 base master fix1`, one `run.sh` per cell.

## Fsyncs (whole run)

| arm | N | f68e1be | 518e67a59 | 9e048e3b6 |
|---|---|---|---|---|
| nc-gatelog-sqlite-process | 1 | 6 | 4 | 0 |
| nc-gatelog-sqlite-process | 1000 | 9 | 4 | 0 |
| nc-gatelog-sqlite-process | 6400 | 24 | 4 | 0 |
| nc-gatelog-sqlite-strict | 1 | 11 | 11 | 11 |
| nc-gatelog-sqlite-strict | 1000 | 1058 | 1058 | 1058 |
| nc-gatelog-sqlite-strict | 6400 | 6722 | 6722 | 6722 |

The process arm now syncs nothing (omp-jsonl: 0). The 4 left at 518e67a59 came from the WAL switch on a fresh file, which ran as a rollback-journal transaction at SQLite's default FULL before synchronous OFF was set.

## Turn ms and disk after close (medians of 5)

| arm | N | turn ms f68e1be / 518e67a59 / 9e048e3b6 | disk B f68e1be / 518e67a59 / 9e048e3b6 |
|---|---|---|---|
| nc-gatelog-sqlite-process | 1 | 0.965 / 0.980 / 0.969 | 15360 / 16384 / 16384 |
| nc-gatelog-sqlite-process | 1000 | 0.770 / 0.577 / 0.576 | 540672 / 600064 / 600064 |
| nc-gatelog-sqlite-process | 6400 | 2.847 / 1.520 / 1.508 | 3373056 / 3741696 / 3741696 |
| nc-gatelog-sqlite-strict | 1 | 1.036 / 1.040 / 1.054 | 15360 / 16384 / 16384 |
| nc-gatelog-sqlite-strict | 1000 | 0.805 / 0.613 / 0.609 | 541696 / 600064 / 600064 |
| nc-gatelog-sqlite-strict | 6400 | 2.931 / 1.568 / 1.531 | 3373056 / 3741696 / 3741696 |
| omp-jsonl | 1 / 1000 / 6400 | 45.4 / 4.33 / 30.0 | 5477 / 3830057 / 24519786 |

Disk after close at N=1 is 16 pages of 1 KiB. Its rows: the request template (5,041 B of raw JSON in `mws_template`), the fold snapshot (3,520 B), one gate (539 B), the schema, `nanocode_formats` with its index, and `mws_root`, `mws_gate` and the empty `mws_spill`. The WAL is gone at close. The template alone needs a leaf and 5 overflow pages, so the file stays above omp's 5,477 B while the template stays raw JSON. A compressed template is a gate log format change that released readers can't open, so it needs a reader release first (docs/FORMATS.md). Skipping the fold snapshot when it outweighs the live gates gives 12,288 B. But the simulator's small sessions then never write one, and the `snapshot_unvalidated` and `snapshot_unchecked` canaries went uncaught (backend_facts seeds 0..20), so it did not land. Disk at N=1000 and 6400 grew between f68e1be and 518e67a59, which matches fold snapshot version 3 carrying the live gates.

## Strict checkpoint experiment (not landed)

`strict-checkpoint-experiment.diff` checkpoints the strict WAL at the process threshold (4062 frames) instead of SQLite's autocheckpoint at 128 pages. Same box, 5 rotated repeats of 9e048e3b6 against it (`strict-checkpoint-experiment.jsonl`):

| nc-gatelog-sqlite-strict | N=1000 | N=6400 |
|---|---|---|
| fsyncs | 1058 -> 1010 | 6722 -> 6419 (1.050 -> 1.003 per turn) |
| written | 7344128 -> 7016448 B | 47063040 -> 44658688 B |
| turn ms | 0.609 -> 0.647 | 1.530 -> 1.510 |

The 6% turn-time cost at N=1000 matches 41a128d0b, and the strict fsync column already goes to nc-gatelog-file-strict, so it stays out. Each strict checkpoint costs three syncs: the WAL, which every FULL commit already synced, then the database, then the new WAL header when the log restarts.
