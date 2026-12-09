# nanocode per-turn cost flat in N, round 4: 518e67a59 vs 4d55509c4

nanocode-driver run mode, one quiet box, interleaved (cell order rotates per repeat), medians. flat.sh and summ.py
are round 2's (results/2026-12-03-nanocode-5a83ceb-vs-41a128d-flat-n2).

- Box: m4-metal-small FRA (AMD EPYC 4245P 6-core, 12 vCPU, powersave governor, Samsung NVMe, kernel
  6.8.0-151). f4-metal-small FRA2 was out of stock. Rounds 3 ran on an m4-metal-large, so compare harnesses only
  within this table.
- before = 518e67a59 (master at start). after = 518e67a59 plus the change that landed as 4d55509c4
  (perf(claude): refill history lists past their shared prefix). Both dist profile.
- Allen 76b955c, pi-durable 1.7.0, omp 19.4.1.

## Final (final/): before vs after, 5 repeats

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |
|---|---|---|---|---|---|---|---|---|
| after | nc-gatelog-sqlite-process | 1000 | 0.549 (0.546-0.574) | 0.570 | 2912 B | 600064 | 34.3 | 5 |
| before | nc-gatelog-sqlite-process | 1000 | 0.569 (0.564-0.597) | 0.590 | 2912 B | 600064 | 35.0 | 5 |
| after | nc-gatelog-sqlite-strict | 1000 | 0.580 (0.579-0.617) | 0.580 | 7344 B | 600064 | 34.5 | 5 |
| before | nc-gatelog-sqlite-strict | 1000 | 0.599 (0.591-0.599) | 0.590 | 7344 B | 600064 | 34.1 | 5 |
| after | nc-mem | 1000 | 0.219 (0.218-0.221) | 0.230 | - | - | 20.0 | 5 |
| before | nc-mem | 1000 | 0.238 (0.238-0.241) | 0.250 | - | - | 20.2 | 5 |
| after | nc-gatelog-sqlite-process | 6400 | 1.353 (1.336-1.362) | 1.369 | 1263 B | 3741696 | 163.0 | 5 |
| before | nc-gatelog-sqlite-process | 6400 | 1.453 (1.447-1.487) | 1.469 | 1263 B | 3741696 | 165.9 | 5 |
| after | nc-gatelog-sqlite-strict | 6400 | 1.373 (1.370-1.389) | 1.366 | 7354 B | 3741696 | 163.1 | 5 |
| before | nc-gatelog-sqlite-strict | 6400 | 1.486 (1.479-1.522) | 1.478 | 7354 B | 3741696 | 165.7 | 5 |
| after | nc-mem | 6400 | 0.814 (0.809-0.828) | 0.819 | - | - | 81.3 | 5 |
| before | nc-mem | 6400 | 0.932 (0.926-0.934) | 0.936 | - | - | 83.3 | 5 |

- N=6400: nc-mem 0.932 -> 0.814 ms (-13%), strict 1.486 -> 1.373 ms (-8%), process 1.453 -> 1.353 ms (-7%).
- N=1000: nc-mem 0.238 -> 0.219 ms, strict 0.599 -> 0.580 ms, process 0.569 -> 0.549 ms.
- CPU per turn falls the same. Written bytes per turn, disk after close and peak RSS match before.

## Others (others/): after, Allen, pi, Oh My Pi, 3 repeats

Run after final on the same box, interleaved.

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |
|---|---|---|---|---|---|---|---|---|
| allen | allen-sqlite-strict | 1000 | 1.013 (1.007-1.017) | 0.880 | 228995 B | 6209536 | 20.4 | 3 |
| after | nc-gatelog-sqlite-process | 1000 | 0.549 (0.546-0.551) | 0.570 | 2912 B | 600064 | 34.6 | 3 |
| after | nc-gatelog-sqlite-strict | 1000 | 0.587 (0.582-0.589) | 0.580 | 7344 B | 600064 | 33.6 | 3 |
| after | nc-mem | 1000 | 0.219 (0.218-0.220) | 0.220 | - | - | 19.9 | 3 |
| omp | omp-jsonl | 1000 | 4.338 (4.338-4.361) | 5.850 | 5464 B | 3830074 | 466.3 | 3 |
| omp | omp-mem | 1000 | 4.110 (4.106-4.132) | 5.630 | 1618 B | - | 483.1 | 3 |
| pi | pi-sqlite-process | 1000 | 2.689 (2.684-2.706) | 3.150 | 564253 B | 5881856 | 272.7 | 3 |
| allen | allen-sqlite-strict | 6400 | 6.435 (6.274-6.504) | 6.250 | 255375 B | 39378944 | 94.8 | 3 |
| after | nc-gatelog-sqlite-process | 6400 | 1.351 (1.343-1.359) | 1.367 | 1263 B | 3741696 | 163.7 | 3 |
| after | nc-gatelog-sqlite-strict | 6400 | 1.385 (1.380-1.398) | 1.377 | 7354 B | 3741696 | 163.5 | 3 |
| after | nc-mem | 6400 | 0.814 (0.811-0.817) | 0.819 | - | - | 81.2 | 3 |
| omp | omp-jsonl | 6400 | 29.950 (29.866-30.000) | 33.658 | 5426 B | 24519998 | 745.0 | 3 |
| omp | omp-mem | 6400 | 29.352 (29.252-29.478) | 32.953 | 1580 B | - | 735.1 | 3 |
| pi | pi-sqlite-process | 6400 | 4.215 (4.167-4.267) | 4.250 | 572390 B | 37294080 | 580.6 | 3 |

## Gate path overhead (durable arm minus its in-memory arm)

| | N=1000 | N=6400 |
|---|---|---|
| nanocode before, strict - nc-mem (final) | 0.361 | 0.554 |
| nanocode after, strict - nc-mem (final) | 0.361 | 0.559 |
| nanocode before, process - nc-mem (final) | 0.331 | 0.521 |
| nanocode after, process - nc-mem (final) | 0.330 | 0.539 |
| nanocode after, strict - nc-mem (others) | 0.368 | 0.571 |
| nanocode after, process - nc-mem (others) | 0.330 | 0.537 |
| omp-jsonl - omp-mem (others) | 0.228 | 0.598 |

- The change speeds up the history copies the in-memory and durable arms share, so it lowers turn time at both N
  but leaves the gate-only overhead where it was.
- On this box nanocode's overhead is above Oh My Pi's at N=1000 (0.36 vs 0.23 ms) and below it at N=6400 (0.56 vs
  0.60 ms). In turn time nanocode strict is 7.5x (N=1000) and 22x (N=6400) faster than omp-jsonl.
- nanocode's overhead still grows about 0.2 ms from N=1000 to N=6400. The process arm's extra CPU per turn over
  nc-mem (0.34 ms at N=1000) is most of its overhead, so it is gate-path CPU, not sync latency.

## What is left

- Gate-only O(N) per round: sync_facts' wire-id list and known-prefix compare, the wire cache's per-request known
  scans, reaches_wire_uncleared's marks scan.
- Fixed per-turn gate cost (fact encode, store-thread hop, wakeups), about 0.33 ms of CPU at N=1000 here.

## Profile (profile/)

perf with frame pointers (dist profile with symbols), after build, N=1000, nc-mem and nc-gatelog-sqlite-process,
self time of nanocode-driver. HistoryMessage::clone_from is still 6.3% (mem) and 3.8% (process): the side view and
boundary snapshot refills take the full-copy path because consume_steering and drop_cut_thinking take the pending
list as &mut Vec every round, which marks it edited. wire_cleared (the wire cache's known scans) is 5.4% / 2.6%.
