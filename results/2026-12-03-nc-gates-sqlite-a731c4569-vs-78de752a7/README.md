# nanocode gate log on native SQLite: before / after 5c54c64d0 + 78de752a7

nanocode-driver (this repo at c484736), arms nc-mem, nc-gatelog-sqlite-strict (synchronous FULL), nc-gatelog-sqlite-process (NORMAL), N = 1000, modes run, resume, fsync, idle, start, matrix.py one repeat at a time alternating the two builds (3 repeats each). Hardware: AMD EPYC 9354, 4 vCPU (5 visible), kernel 6.18.56, a shared Linux VM, not the f4-metal-small boxes of results/lanes, so compare within this directory only.

- before: nanocode a731c4569 (lane-a731c4569.jsonl)
- after: nanocode 78de752a7 = a731c4569 + upstream commits + 5c54c64d0 (a fold catches up on unseen facts in place instead of a JSON snapshot round trip per append) + 78de752a7 (a facts-only Claude history stops re-scanning and re-parsing every message per request) (lane-78de752a7.jsonl)

| N = 1000, medians of 3 | strict before | strict after | process before | process after |
|---|---|---|---|---|
| turn ms (mean) | 15.6 | 6.41 | 14.1 | 4.89 |
| overhead vs nc-mem (3.73-3.93 ms) | 11.7 | 2.54 | 10.2 | 1.02 |
| written/turn | 9.91 KB | 9.91 KB | 5.82 KB | 5.82 KB |
| rows/turn | 1.001 | 1.001 | 1.001 | 1.001 |
| fsyncs / 1000 turns | 1015 | 1015 | 11 | 11 |
| disk after close | 545 KB | 545 KB | 545 KB | 545 KB |
| resume warm ms | 56.8 | 53.5 | 55.9 | 52.5 |
| resume cold ms | 95.4 | 155 (88-173) | 98.5 | 123 |
| read on resume (rchar) | 549 KB | 549 KB | 549 KB | 549 KB |
| peak RSS MB | 37.4 | 33.0 | 37.1 | 32.7 |
| idle KiB/session | 50.9 | 50.8 | 50.8 | 50.9 |
| main to ready ms (start) | 6.87 | 7.33 | 5.07 | 6.22 |

Cold resume spreads with page-in after drop_caches on this Hand; the commits do not touch the resume path. Still behind the best competitor at this head: resume warm, peak RSS, idle KiB/session, and turn ms against Allen at strict.
