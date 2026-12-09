# js lane: pi-durable, libfx (fx) and Oh My Pi on workload W

One matrix on one f4-metal-small (FRA2) bare-metal box, baremetal-epyc-23: AMD EPYC 4484PX 12-core
(24 vCPUs), 93 GiB, Ubuntu 24.04, kernel 6.8.0-151, cpufreq governor powersave (box default, untuned), stores on
ext4 on NVMe (/var/tmp). Node v24.23.0, Bun 1.4.4. Versions: @earendil-works/pi-durable 1.7.0 (pi-ai, chord,
pi-schema 1.7.0; workerd 1.20261201.1 for the Durable Object arms), libfx 0.0.18 (native addon, bundled
@workflow/world-local 5.1.1), @oh-my-pi/pi-coding-agent 19.4.1. Every line of [js.jsonl](js.jsonl) carries its host.

Made with `python3 pi-driver/matrix.py` (SPEC order: arm order rotates per repeat, no two cells overlap, timings x3,
counts from repeat 1, caches dropped before each cold resume). Resume lines come from a rerun on the same repeat-1
stores after warm.txt support landed (caches dropped, then the driver's program re-read, so cold read bytes count
the store, as bench.sh does); they carry `program_rewarmed: "warm.txt"`.

Medians of 3, ms per turn (turn_ms_mean); overhead = durable arm minus its own in-memory arm:

| arm | guarantee | N=100 | N=1000 | N=6400 | written/turn (block) | fsyncs/turn | disk after 6400 (1000, 100) | resume cold / warm at 6400 | idle KiB/session | start ms |
|---|---|---|---|---|---|---|---|---|---|---|
| pi-mem | none | 1.94 | 1.36 | 3.97 | 0 | 0 | - | - | 58 | 91 |
| pi-sqlite-process | process | 3.66 | 3.15 | 5.89 | 572 KB | 0.40 | 37.3 MB | 644 / 155 | 51 | 95 |
| pi-sqlite-strict | strict | 4.82 | 4.04 | 6.84 | 621 KB | 12.4 | 37.3 MB | 646 / 157 | 50 | 95 |
| pi-jsonl-process | process | 5.17 | 4.20 | 6.75 | 75 KB | 0 | 37.4 MB | 602 / 519 | 55 | 89 |
| pi-jsonl-strict | strict | 9.34 | 8.38 | 10.79 | 129 KB | 30.0 | 37.4 MB | 602 / 523 | 59 | 93 |
| pi-do-mem | none | 2.27 | 1.71 | 2.12 | - | - | - | - | 301 | 183 |
| pi-do | strict | 5.57 | 4.99 | 5.46 | 573 KB (workerd wchar) | 12.4 | 37.3 MB | 644 / 167 | 679 | 186 |
| fx-mem | none | 4.00 | 20.93 | DNF (journal cap 1024 turns) | 0 | 0 | - | - | 133 | 97 |
| fx-durable | process | 32.95 | DNF (timeout) | DNF | 196 KB | 0 | (10.0 MB at 100) | 209 / 131 at N=100 | 132 | 94 |
| omp-mem | none | 4.97 | 6.55 | 36.33 | 1.6 KB (debug log) | 0 | - | - | 234 | 645 |
| omp-jsonl | process | 5.19 | 6.96 | 36.93 | 5.4 KB | 0 (32 per process, all agent-dir SQLite at setup) | 24.5 MB | 289 / 153 | 224 | 635 |

- Overhead per turn at N=1000: pi sqlite +1.8 ms (process) / +2.7 ms (strict), pi jsonl +2.8 / +7.0 ms, pi-do +3.3 ms
  over pi-do-mem, omp-jsonl +0.4 ms, fx-durable +29 ms already at N=100 (32.95 vs 4.00).
- pi-durable commits ~12 SQLite transactions per turn (54 rows, 52 write statements, ~10 KB bound), so WAL traffic is
  ~570 KB/turn for ~5.8 KB/turn of final database; strict pays 12.4 fsyncs/turn (pi-do the same through workerd).
- fx: libfx refuses turn 1025 of any session (FX_JOURNAL_TOO_LARGE), even on memory(); fx-durable is superlinear
  (whole-conversation checkpoints about every 10 turns, each step input written twice): a 1000-turn cell on this box
  did not finish in 15 minutes (see the fx-durable DNF line). Neither fx arm fsyncs.
- omp writes one JSONL line per entry with no fsync; its per-turn time is dominated by rebuilding context, the same
  in memory, and its start is ~640 ms (importing TypeScript source under Bun).

Known issues: the fsync-mode lines of pi-driver at N=6400 overlapped the first fx matrix run (that fx matrix was
discarded and rerun clean); fsync counts are deterministic and unaffected, the timings in fsync lines (under strace)
are not meant for comparison.
