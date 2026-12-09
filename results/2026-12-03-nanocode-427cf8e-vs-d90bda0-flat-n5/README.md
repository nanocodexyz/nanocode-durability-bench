# nanocode gate path overhead, round 5: 427cf8eeb vs d90bda031

nanocode-driver run mode, one quiet box, interleaved (cell order rotates per repeat), medians. flat.sh and summ.py
are round 2's (results/2026-12-03-nanocode-5a83ceb-vs-41a128d-flat-n2).

- Box: m4-metal-small FRA (AMD EPYC 4245P 6-core, 12 vCPU, powersave governor, Samsung NVMe, kernel
  6.8.0-151), the same class as rounds 4 and 4b. f4-metal-small FRA2 was out of stock.
- before = 427cf8eeb (master at start). after = 427cf8eeb plus the three commits that landed as 636264be8, 51e34170c
  and d90bda031 (master d90bda031 is those three on top of unrelated commits). Both dist profile.
- Allen 76b955c, pi-durable 1.7.0, omp 19.4.1.

## Changes

- 636264be8 perf(claude): recycle the turn cursor's pending list. Every durable turn built a fresh cursor, so its
  first retain_pending copied the whole history and dropping the cursor at turn end released N handles again.
- 51e34170c perf(gatelog): keep a sent gate's entries instead of decoding it back (Writer::committed decompressed
  and decoded the gate it had just encoded).
- d90bda031 perf(durability): parse a committed key's hash once per lookup.

## Final (final/): before vs after, 5 repeats

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |
|---|---|---|---|---|---|---|---|---|
| after | nc-gatelog-sqlite-process | 1000 | 0.491 (0.490-0.497) | 0.510 | 2904 B | 600064 | 34.4 | 5 |
| before | nc-gatelog-sqlite-process | 1000 | 0.527 (0.524-0.534) | 0.550 | 2904 B | 600064 | 34.3 | 5 |
| after | nc-gatelog-sqlite-strict | 1000 | 0.527 (0.519-0.530) | 0.520 | 7344 B | 600064 | 34.6 | 5 |
| before | nc-gatelog-sqlite-strict | 1000 | 0.558 (0.557-0.595) | 0.550 | 7344 B | 600064 | 33.8 | 5 |
| after | nc-mem | 1000 | 0.215 (0.206-0.217) | 0.220 | - | - | 20.1 | 5 |
| before | nc-mem | 1000 | 0.206 (0.203-0.209) | 0.210 | - | - | 20.0 | 5 |
| after | nc-gatelog-sqlite-process | 6400 | 1.082 (1.058-1.086) | 1.098 | 1261 B | 3741696 | 161.6 | 5 |
| before | nc-gatelog-sqlite-process | 6400 | 1.205 (1.194-1.211) | 1.222 | 1261 B | 3741696 | 162.6 | 5 |
| after | nc-gatelog-sqlite-strict | 6400 | 1.110 (1.108-1.129) | 1.103 | 7354 B | 3741696 | 163.8 | 5 |
| before | nc-gatelog-sqlite-strict | 6400 | 1.236 (1.220-1.261) | 1.230 | 7354 B | 3741696 | 163.6 | 5 |
| after | nc-mem | 6400 | 0.775 (0.748-0.782) | 0.780 | - | - | 81.8 | 5 |
| before | nc-mem | 6400 | 0.716 (0.708-0.718) | 0.722 | - | - | 81.9 | 5 |

fsyncs/turn (final/fsync.jsonl, strace, whole run incl. close): strict 1.058 (N=1000) and 1.050 (N=6400) before and
after; process 0 before and after.

- N=1000: strict 0.558 -> 0.527 ms (-6%), process 0.527 -> 0.491 ms (-7%); CPU/turn 0.550 -> 0.520 / 0.510.
- N=6400: strict 1.236 -> 1.110 ms (-10%), process 1.205 -> 1.082 ms (-10%); CPU/turn 1.230 -> 1.103 / 1.098.
- nc-mem reads 0.206 -> 0.215 and 0.716 -> 0.775 ms, but retires the same instructions (perf stat, 2.99G vs 2.97G at
  N=1000, 78.53G vs 78.71G at N=6400, profile/perf-stat.txt) and the frame-pointer builds show no nc-mem change
  (profile/us-per-turn.txt): it is code layout in the dist binary, not work. The table below therefore also gives
  after's overhead against before's nc-mem.

## Others (others/): before, Allen, pi, Oh My Pi, 3 repeats

Run on the same box before final, interleaved.

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |
|---|---|---|---|---|---|---|---|---|
| allen | allen-sqlite-strict | 1000 | 1.008 (1.003-1.008) | 0.870 | 229048 B | 6217728 | 19.8 | 3 |
| before | nc-gatelog-sqlite-process | 1000 | 0.527 (0.526-0.528) | 0.550 | 2904 B | 600064 | 34.5 | 3 |
| before | nc-gatelog-sqlite-strict | 1000 | 0.561 (0.555-0.568) | 0.550 | 7344 B | 600064 | 33.9 | 3 |
| before | nc-mem | 1000 | 0.205 (0.204-0.207) | 0.210 | - | - | 20.0 | 3 |
| omp | omp-jsonl | 1000 | 4.356 (4.345-4.377) | 5.920 | 5464 B | 3830077 | 490.1 | 3 |
| omp | omp-mem | 1000 | 4.170 (4.141-4.187) | 5.710 | 1618 B | - | 482.8 | 3 |
| pi | pi-sqlite-process | 1000 | 2.684 (2.683-2.709) | 3.140 | 564253 B | 5881856 | 270.0 | 3 |
| allen | allen-sqlite-strict | 6400 | 6.523 (6.459-6.607) | 6.341 | 255722 B | 39370752 | 95.0 | 3 |
| before | nc-gatelog-sqlite-process | 6400 | 1.195 (1.191-1.205) | 1.212 | 1261 B | 3741696 | 162.3 | 3 |
| before | nc-gatelog-sqlite-strict | 6400 | 1.226 (1.213-1.228) | 1.219 | 7354 B | 3741696 | 163.7 | 3 |
| before | nc-mem | 6400 | 0.715 (0.711-0.716) | 0.719 | - | - | 80.9 | 3 |
| omp | omp-jsonl | 6400 | 30.193 (29.928-30.586) | 33.941 | 5420 B | 24519784 | 747.4 | 3 |
| omp | omp-mem | 6400 | 29.851 (29.763-29.885) | 33.519 | 1583 B | - | 743.2 | 3 |
| pi | pi-sqlite-process | 6400 | 4.259 (4.245-4.268) | 4.298 | 572390 B | 37294080 | 581.4 | 3 |

## Gate path overhead (durable arm minus its in-memory arm, ms/turn)

| | N=1000 | N=6400 |
|---|---|---|
| nanocode before, strict - nc-mem (final) | 0.352 | 0.520 |
| nanocode after, strict - nc-mem (final) | 0.312 | 0.335 |
| nanocode after, strict - before's nc-mem (final) | 0.321 | 0.394 |
| nanocode before, process - nc-mem (final) | 0.321 | 0.489 |
| nanocode after, process - nc-mem (final) | 0.276 | 0.307 |
| nanocode after, process - before's nc-mem (final) | 0.285 | 0.366 |
| nanocode before, strict - nc-mem (others) | 0.356 | 0.511 |
| omp-jsonl - omp-mem (others, this box) | 0.186 | 0.342 |
| omp-jsonl - omp-mem (round 4 others/, same box class) | 0.228 | 0.598 |

- N=1000: still above Oh My Pi (after 0.31 strict / 0.28 process vs 0.19 on this run and 0.23 in round 4). This run's
  omp difference has min-max spread of about 0.04 ms at N=1000 and 0.6 ms at N=6400 (30 ms turns).
- N=6400: after's overhead (0.31-0.39 depending on the baseline) is level with this run's omp (0.34) and below round 4's
  (0.60); in turn time nanocode strict is 8x (N=1000) and 27x (N=6400) faster than omp-jsonl.
- Growth from N=1000 to N=6400 fell from about 0.17 ms to about 0.03 ms (against each label's own nc-mem) or 0.07 ms
  (against before's nc-mem).

## Profile (profile/)

perf record with frame pointers at 15 kHz (dist profile with symbols), N=1000 and 6400, nc-mem and
nc-gatelog-sqlite-process, us/turn of samples whose stack holds each function (perf inflates absolute time):
profile/us-per-turn.txt. History::refill on the process arm 117.5 -> 66.9 us at N=6400 (nc-mem 55), the cursor's drop
53.3 -> 1.2, Writer::committed 14.0 -> 3.4 (wire::decode 10 -> 0), KeyGeneration 17.7 -> 11.4. perf stat: 2.0
context switches per turn on the process arm before and after and 3.2 on strict before (the store-thread hop is not where the
CPU goes); the process arm retires 2.24M more instructions per turn than nc-mem at N=1000 before, 1.93M after.

## What is left (fixed gate-path CPU at N=1000, process arm, us/turn under perf)

- Durability session driver (handle_command: admit and apply_terminal) 47, incl. a full DurableState clone per
  transition (10-13) and stage_records_unless's key lookups (14).
- GateSession::drain 42 (reply encode + zstd, flush to the store, block extraction), GateFactLog::appended 20 and the
  facts actor 16, ClaudeFold 22, sync_facts 25 (its O(N) wire list and known compare grow it to 36 at N=6400).
- malloc/free about 65 vs 10 on nc-mem: allocation churn across the facts path.
- reaches_wire_uncleared and the wire cache's known scans run on both arms and still grow with N.
