# nanocode gate path overhead, round 6: d90bda031 vs d90bda031 + c3f717a5c + 6dab446e0

nanocode-driver run mode, one quiet box, interleaved (cell order rotates per repeat), medians. flat.sh and summ.py
are round 2's (results/2026-12-03-nanocode-5a83ceb-vs-41a128d-flat-n2).

- Box: m4-metal-small FRA (AMD EPYC 4245P 6-core, 12 vCPU, powersave governor, Samsung NVMe, kernel
  6.8.0-151), the same class as rounds 4, 4b and 5 (box.txt). f4-metal-small FRA2 was out of stock.
- before = d90bda031 (master at start). after = d90bda031 plus the two commits that landed as c3f717a5c and
  6dab446e0 (master 6dab446e0 is those two on top of unrelated commits). Both dist profile, built on one machine and
  run on the box.
- Allen 76b955c, pi-durable 1.7.0, omp 19.4.1.

## Changes

- c3f717a5c perf(durability): share retained operations between a transition's state copies. A Claude facts-only
  session runs a scratch DurableSession that keeps its resend window (64 turns here) of terminal operations; every
  persisted transition (admit and terminal, two per turn) deep-copied all of them for rollback and dropped the old
  copy, staging asked the committed-key set about every released payload, and retention sorted every terminal order.
  Operations now sit behind Arc (a transition copies only the one it changes), payloads with nothing to stage skip the
  key lookup, retention uses select_nth_unstable, and committed keys hex-parse through a table.
- 6dab446e0 perf(claude): read a paged message's mark instead of its content on every wire scan. It lowers both arms
  (nc-mem too), so it moves turn time, not the gate path's share.

## Final (final/): before vs after, 5 repeats

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |
|---|---|---|---|---|---|---|---|---|
| after | nc-gatelog-sqlite-process | 1000 | 0.462 (0.456-0.466) | 0.480 | 2904 B | 599040 | 34.6 | 5 |
| before | nc-gatelog-sqlite-process | 1000 | 0.493 (0.489-0.496) | 0.510 | 2904 B | 599040 | 34.5 | 5 |
| after | nc-gatelog-sqlite-strict | 1000 | 0.493 (0.490-0.499) | 0.490 | 7340 B | 599040 | 34.5 | 5 |
| before | nc-gatelog-sqlite-strict | 1000 | 0.527 (0.526-0.530) | 0.520 | 7340 B | 599040 | 34.6 | 5 |
| after | nc-mem | 1000 | 0.203 (0.202-0.205) | 0.210 | - | - | 18.5 | 5 |
| before | nc-mem | 1000 | 0.210 (0.207-0.211) | 0.220 | - | - | 18.7 | 5 |
| after | nc-gatelog-sqlite-process | 6400 | 0.958 (0.952-0.964) | 0.973 | 1261 B | 3740672 | 161.1 | 5 |
| before | nc-gatelog-sqlite-process | 6400 | 1.045 (1.040-1.051) | 1.062 | 1261 B | 3740672 | 161.3 | 5 |
| after | nc-gatelog-sqlite-strict | 6400 | 0.994 (0.987-1.021) | 0.986 | 7354 B | 3740672 | 163.1 | 5 |
| before | nc-gatelog-sqlite-strict | 6400 | 1.075 (1.069-1.135) | 1.067 | 7352 B | 3739648 | 162.9 | 5 |
| after | nc-mem | 6400 | 0.679 (0.673-0.688) | 0.683 | - | - | 72.2 | 5 |
| before | nc-mem | 6400 | 0.726 (0.717-0.732) | 0.730 | - | - | 72.8 | 5 |

fsyncs/turn (final/fsync.jsonl, strace, whole run incl. close): strict 1.058 (N=1000) and 1.050 (N=6400) before and
after; process 0 before and after.

Instructions (final/perf-stat.txt, perf stat instructions:u, one run each, deterministic to about 0.01%):

| | nc-mem | strict | process | gate path (process - nc-mem) per turn |
|---|---|---|---|---|
| N=1000 before | 2.983G | 4.815G | 4.817G | 1.834M |
| N=1000 after | 2.884G | 4.289G | 4.292G | 1.408M (-23%) |
| N=6400 before | 77.99G | 91.72G | 91.75G | 2.150M |
| N=6400 after | 74.04G | 84.97G | 84.99G | 1.708M (-21%) |

Context switches per turn are unchanged (process 2.03, strict 3.23 at N=1000).

- N=1000: strict 0.527 -> 0.493 ms (-6.5%), process 0.493 -> 0.462 ms (-6.3%), nc-mem 0.210 -> 0.203 ms.
- N=6400: strict 1.075 -> 0.994 ms (-7.5%), process 1.045 -> 0.958 ms (-8.3%), nc-mem 0.726 -> 0.679 ms.
- The gate path retires 23% fewer instructions but its time falls about 9%: what is left of it is not instruction-bound
  (the store-thread hop and SQLite's WAL write, 5 pwrite and 6 fcntl per turn on the process arm).

## Others (others/): Allen, pi, Oh My Pi and nanocode, 3 repeats

Run on the same box after final, interleaved.

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |
|---|---|---|---|---|---|---|---|---|
| allen | allen-mem | 1000 | 1.507 (1.503-1.507) | 1.500 | - | - | 21.8 | 3 |
| allen | allen-sqlite-strict | 1000 | 1.019 (1.009-1.020) | 0.880 | 228454 B | 6221824 | 19.6 | 3 |
| after | nc-gatelog-sqlite-process | 1000 | 0.457 (0.456-0.460) | 0.470 | 2904 B | 599040 | 34.6 | 3 |
| after | nc-gatelog-sqlite-strict | 1000 | 0.494 (0.492-0.498) | 0.490 | 7340 B | 599040 | 34.7 | 3 |
| after | nc-mem | 1000 | 0.205 (0.203-0.205) | 0.210 | - | - | 18.6 | 3 |
| before | nc-mem | 1000 | 0.210 (0.208-0.210) | 0.220 | - | - | 18.7 | 3 |
| omp | omp-jsonl | 1000 | 4.234 (4.202-4.236) | 5.730 | 5456 B | 3830079 | 485.9 | 3 |
| omp | omp-mem | 1000 | 4.061 (4.036-4.094) | 5.580 | 1610 B | - | 488.2 | 3 |
| pi | pi-mem | 1000 | 1.175 (1.155-1.204) | 1.860 | - | - | 276.1 | 3 |
| pi | pi-sqlite-process | 1000 | 2.670 (2.648-2.675) | 3.120 | 564253 B | 5881856 | 275.0 | 3 |
| allen | allen-mem | 6400 | 13.558 (13.333-13.741) | 13.569 | - | - | 156.1 | 3 |
| allen | allen-sqlite-strict | 6400 | 6.368 (6.236-6.510) | 6.187 | 255448 B | 39378944 | 94.9 | 3 |
| after | nc-gatelog-sqlite-process | 6400 | 0.978 (0.963-0.987) | 0.994 | 1261 B | 3740672 | 160.9 | 3 |
| after | nc-gatelog-sqlite-strict | 6400 | 0.998 (0.997-1.002) | 0.991 | 7354 B | 3740672 | 163.0 | 3 |
| after | nc-mem | 6400 | 0.676 (0.675-0.680) | 0.680 | - | - | 72.5 | 3 |
| before | nc-mem | 6400 | 0.721 (0.719-0.725) | 0.725 | - | - | 72.2 | 3 |
| omp | omp-jsonl | 6400 | 30.026 (29.992-30.119) | 33.766 | 5421 B | 24519894 | 748.0 | 3 |
| omp | omp-mem | 6400 | 29.461 (29.358-29.652) | 33.100 | 1575 B | - | 743.2 | 3 |
| pi | pi-mem | 6400 | 2.598 (2.584-2.631) | 2.955 | - | - | 698.3 | 3 |
| pi | pi-sqlite-process | 6400 | 4.193 (4.155-4.199) | 4.234 | 572390 B | 37294080 | 580.0 | 3 |

## Gate path overhead (durable arm minus its in-memory arm, ms/turn)

| | N=1000 | N=6400 |
|---|---|---|
| nanocode before, strict - nc-mem (final) | 0.317 | 0.349 |
| nanocode after, strict - nc-mem (final) | 0.290 | 0.315 |
| nanocode after, strict - before's nc-mem (final) | 0.283 | 0.268 |
| nanocode before, process - nc-mem (final) | 0.283 | 0.319 |
| nanocode after, process - nc-mem (final) | 0.259 | 0.279 |
| nanocode after, process - before's nc-mem (final) | 0.252 | 0.232 |
| nanocode after, strict / process - nc-mem (others) | 0.289 / 0.252 | 0.322 / 0.302 |
| omp-jsonl - omp-mem (others, this box) | 0.173 | 0.565 |
| omp-jsonl - omp-mem (round 5, same box class) | 0.186 | 0.342 |
| pi-sqlite-process - pi-mem (others) | 1.495 | 1.595 |
| allen-sqlite-strict - allen-mem (others) | -0.488 | -7.190 |

- N=1000: still above Oh My Pi (0.26 process / 0.29 strict vs 0.17-0.19); about 0.08-0.12 ms/turn to go.
- N=6400: below this run's omp (0.28-0.32 vs 0.57), as in round 5. In turn time nanocode strict is 8.6x (N=1000) and
  30x (N=6400) faster than omp-jsonl.
- Allen's in-memory arm is slower than its SQLite arm on this workload, so its difference is negative.

## What is left (fixed gate-path CPU, process arm, perf on a shared VM; ratios only)

After these commits the durability driver is about 60% of what it was (DurableState clone and drop are gone, staging
halved); the remaining gate path is spread across GateSession::drain (reply encode and zstd about 11 us on the box),
the GateFactLog append and ClaudeFold apply (re-parsing fact JSON), sync_facts (entry indexing of new messages, the
facts actor round trips), the gate_log actor (submit/start/finish), the store-thread hop and SQLite's WAL commit, and
glibc malloc/free.

