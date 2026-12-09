# nanocode warm and cold resume: 2137d1483 vs 874132c84, with Allen and pi-durable on the same box

One f4-metal-small (FRA2, AMD EPYC 4484PX, 24 vCPU, kernel 6.8.0-151, governor powersave), nothing else
running. nanocode-driver source at bench 909a967 (closes each session with Agent::shutdown, so a clean close writes
the gate log's fold snapshot), built by build.sh's generator against each nanocode checkout. Allen 76b955c and
pi-durable 1.7.0 through allen-driver/build.sh and pi-driver/build.sh (pins-*.json).

- base: nanocode 2137d1483 (perf(gates): resume a cleanly closed gate log session from a fold snapshot).
- after: nanocode 874132c84, which adds 4eb929d21 (word finders, fold token lengths), 9f39ac6d6 (compressed snapshot,
  xxh64), 6c95e895f (word marks from the snapshot), 6c80f5948 (sole writer reads every live gate again; 666dc007d had
  broken every multi-gate resume on SQLite) and 874132c84 (live context from the snapshot), plus everyone else's
  commits between.

box_bench.sh: one run per arm and N, then 9 repeats of every resume, arm order rotating per repeat. Each resume starts
from a fresh copy of the run's work dir after `sync; echo 3 > /proc/sys/vm/drop_caches` and re-reading the program
files. Cold = resume_ms (first open to first model request), warm = resume_warm_ms (second open in the process).

## Resume, medians of 9 (min-max), ms

| N | arm | cold | warm |
|---|---|---|---|
| 1000 | nc-gatelog-sqlite-strict base | 47.2 (45.5-48.7) | 33.6 (32.6-35.4) |
| 1000 | nc-gatelog-sqlite-strict after | **23.5** (23.0-24.4) | **14.2** (14.1-14.3) |
| 1000 | nc-gatelog-sqlite-process base | 47.0 (44.5-49.8) | 33.8 (32.2-36.5) |
| 1000 | nc-gatelog-sqlite-process after | **23.5** (22.1-25.1) | **14.1** (13.6-14.8) |
| 1000 | allen-sqlite-strict | 114.5 (111.2-115.8) | 29.5 (28.0-34.8) |
| 1000 | pi-sqlite-strict | 121.6 (119.9-126.3) | 37.6 (35.0-39.6) |
| 1000 | pi-sqlite-process | 120.9 (119.2-124.5) | 36.6 (33.8-38.0) |
| 6400 | nc-gatelog-sqlite-strict base | 292.8 (288.1-299.6) | 236.3 (233.8-238.5) |
| 6400 | nc-gatelog-sqlite-strict after | **136.9** (136.0-141.0) | **113.2** (111.6-114.4) |
| 6400 | nc-gatelog-sqlite-process base | 294.1 (285.5-299.3) | 243.6 (238.7-246.3) |
| 6400 | nc-gatelog-sqlite-process after | **138.2** (137.4-142.1) | **111.7** (109.5-113.8) |
| 6400 | allen-sqlite-strict | 722.7 (698.9-739.1) | 214.8 (178.4-248.5) |
| 6400 | pi-sqlite-strict | 666.2 (654.2-678.8) | 160.9 (146.5-164.1) |
| 6400 | pi-sqlite-process | 664.2 (652.3-666.2) | 158.8 (136.0-162.5) |

After halves both resumes at both sizes and leads Allen and pi-durable on every resume column here. Process warm at
6,400 is 111.7 ms against Allen's 214.8 and pi's 158.8. Warm at 1,000 is 14.1 ms, not yet under 8.3.

## Disk after close (run-*.json), bytes

| N | base | after | Allen | pi |
|---|---|---|---|---|
| 1000 | 2,620,416 | 600,064 | 6,225,920 | 5,881,856 |

The fold snapshot row after close: 3,518 bytes at N = 1 (gate log 540 bytes, file 16,384) and 68,642 bytes at
N = 1,000 (gate log 440,456 bytes).

## Where a warm open still goes (callgrind, after, 1,000 turns)

225.7M Ir to the first request: the request body (wire encode of messages that resume typed, MessageDigests),
the fold state JSON parse (Folded::open with the snapshot's word scan), snapshot decompression, and the turn listing.
