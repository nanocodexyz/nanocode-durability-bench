# nanocode per-turn cost flat in N, round 3: 41a128d0b vs bb2fa4469

nanocode-driver run mode, one box, interleaved (cell order rotates per repeat), 5 repeats at N=1000 and N=6400,
medians. flat.sh and summ.py are round 2's (results/2026-12-03-nanocode-5a83ceb-vs-41a128d-flat-n2).

- Box: m4-metal-large FRA2 (AMD EPYC 9254 24-core, 48 vCPU, schedutil governor, SATA SSD, kernel
  6.8.0-151). f4-metal-small, m4-metal-small, f4-metal-medium and m4-metal-medium were out of stock. rustc 1.100.1.
  Bench drivers at dd0f2ff. Allen 76b955c, pi-durable 1.7.0, omp 19.4.1.
- before = 41a128d0b (round 2). after = 070298f45 plus the change that landed as bb2fa4469
  (perf(claude): reuse history lists across rounds instead of copying them) and b56172cfa (the simulator canary).
- This box is not round 2's. nanocode runs about 1.8x slower here than on m4-metal-small, Allen about 5x and
  pi about 2.5x (Allen and pi wait on fsync and thread wake-ups, which the slower clocks, schedutil and SATA SSD
  stretch). Compare before and after here, and compare harnesses only within this table.

## Final (final/)

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |
|---|---|---|---|---|---|---|---|---|
| allen | allen-sqlite-strict | 1000 | 5.498 (5.169-5.718) | 5.410 | 229102 B | 6209536 | 20.2 | 5 |
| after | nc-gatelog-sqlite-process | 1000 | 1.732 (1.728-1.738) | 1.850 | 7033 B | 2620416 | 42.8 | 5 |
| before | nc-gatelog-sqlite-process | 1000 | 2.068 (2.067-2.078) | 2.180 | 7033 B | 2620416 | 42.9 | 5 |
| after | nc-gatelog-sqlite-strict | 1000 | 1.854 (1.842-1.877) | 1.910 | 11428 B | 2620416 | 42.7 | 5 |
| before | nc-gatelog-sqlite-strict | 1000 | 2.202 (2.155-2.209) | 2.240 | 11428 B | 2620416 | 43.2 | 5 |
| after | nc-mem | 1000 | 0.817 (0.812-0.818) | 0.860 | - | - | 25.2 | 5 |
| before | nc-mem | 1000 | 1.014 (1.012-1.021) | 1.060 | - | - | 26.1 | 5 |
| pi | pi-do | 1000 | 11.407 (11.287-11.759) | 13.070 | 564280 B | 5890048 | 242.2 | 5 |
| pi | pi-sqlite-process | 1000 | 6.763 (6.731-6.821) | 9.030 | 564253 B | 5881856 | 276.0 | 5 |
| allen | allen-sqlite-strict | 6400 | 18.974 (18.605-20.173) | 18.214 | 255471 B | 39383040 | 75.8 | 5 |
| after | nc-gatelog-sqlite-process | 6400 | 4.095 (4.057-4.106) | 4.147 | 6991 B | 16673792 | 170.2 | 5 |
| before | nc-gatelog-sqlite-process | 6400 | 6.292 (6.275-6.306) | 6.344 | 7001 B | 16673792 | 167.4 | 5 |
| after | nc-gatelog-sqlite-strict | 6400 | 4.229 (4.221-4.266) | 4.227 | 11457 B | 16673792 | 169.5 | 5 |
| before | nc-gatelog-sqlite-strict | 6400 | 6.409 (6.398-6.437) | 6.402 | 11462 B | 16673792 | 168.4 | 5 |
| after | nc-mem | 6400 | 2.670 (2.642-2.676) | 2.681 | - | - | 92.7 | 5 |
| before | nc-mem | 6400 | 4.092 (4.080-4.113) | 4.105 | - | - | 101.5 | 5 |
| pi | pi-do | 6400 | 12.520 (12.138-12.626) | 12.589 | 572822 B | 37302272 | 393.8 | 5 |
| pi | pi-sqlite-process | 6400 | 12.472 (12.439-12.534) | 13.345 | 572401 B | 37294080 | 580.2 | 5 |

- N=6400: strict 6.41 -> 4.23 ms (-34%), process 6.29 -> 4.10 ms, nc-mem 4.09 -> 2.67 ms. CPU per turn falls the same.
- N=1000: strict 2.20 -> 1.85 ms (-16%), process 2.07 -> 1.73 ms, nc-mem 1.01 -> 0.82 ms.
- Growth from N=1000 to N=6400 (strict): before +4.21 ms, after +2.38 ms.
- Written bytes per turn, disk after close and peak RSS match before.

## Gate path overhead (durable arm minus nc-mem, same table)

| | N=1000 before | N=1000 after | N=6400 before | N=6400 after |
|---|---|---|---|---|
| strict - mem | 1.188 | 1.037 | 2.317 | 1.559 |
| process - mem | 1.054 | 0.915 | 2.200 | 1.425 |

The overhead still grows with N (about 0.5 ms from 1K to 6.4K after). The gate-only per-round work that scales
with N is the held cursor's two list refreshes (clone_from over the whole history), sync_facts' wire-id list and
its known-prefix compare, and the wire cache's known scans the facts renderer repeats.

## Oh My Pi (omp/)

Run after final on the same box, interleaved with the after build. The box expired during the second repeat
(an omp N=6400 run takes about 8 minutes here), so n is 1 or 2.

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |
|---|---|---|---|---|---|---|---|---|
| after | nc-gatelog-sqlite-process | 1000 | 1.736 (1.725-1.746) | 1.840 | 7033 B | 2620416 | 43.0 | 2 |
| after | nc-gatelog-sqlite-strict | 1000 | 1.833 (1.833-1.833) | 1.890 | 11428 B | 2620416 | 43.2 | 1 |
| after | nc-mem | 1000 | 0.829 (0.819-0.838) | 0.875 | - | - | 25.3 | 2 |
| omp | omp-jsonl | 1000 | 19.645 (19.645-19.645) | 25.490 | 5485 B | 3829599 | 488.2 | 1 |
| omp | omp-mem | 1000 | 18.938 (18.889-18.986) | 24.565 | 1624 B | - | 469.4 | 2 |
| after | nc-gatelog-sqlite-process | 6400 | 4.131 (4.131-4.131) | 4.183 | 7010 B | 16673792 | 171.2 | 1 |
| after | nc-gatelog-sqlite-strict | 6400 | 4.217 (4.217-4.217) | 4.211 | 11462 B | 16673792 | 171.7 | 1 |
| after | nc-mem | 6400 | 2.628 (2.628-2.628) | 2.641 | - | - | 92.3 | 1 |
| omp | omp-jsonl | 6400 | 73.777 (73.777-73.777) | 88.752 | 5513 B | 24517669 | 755.0 | 1 |
| omp | omp-mem | 6400 | 75.375 (75.375-75.375) | 90.569 | 1622 B | - | 783.0 | 1 |

## Profile (profile/)

perf with frame pointers, nc-gatelog-sqlite-strict, run mode. At N=6400 HistoryMessage clone plus drop went
from about 20% of samples to about 5%, and has_companions from 5.7% to under 1%. What remains of the history-
length term: clone_from passes over the whole list (side views, boundaries, held cursor, conversation refresh,
about 11%), Entry::original via reaches_wire_uncleared (4%), the wire cache's known scans (about 7%), and
Words::mentioned (1.2%). allen1k.self.txt is Allen's flat profile on this box.

## What is left

- O(N) streaming passes: each refresh is now clone_from (reads both lists, no reference-count writes), so the
  slope is about 2x lower but not zero. A shared append-only history with O(1) snapshots needs the round loop's
  pending list to track its unchanged prefix instead of handing out &mut Vec.
- Per-request known scans in the wire cache (layouts, hashed, body, clearing, images) each compare N wire ids.
  One shared known prefix per request would make them O(new).
- reaches_wire_uncleared reads every entry's marks per request.
- The mock's body collection (InProc::send plus from_utf8) is 5-9% of nanocode's samples and grows with N.
- Re-run on m4-metal-small or f4-metal-small when in stock to compare with Allen and pi under round 2's
  conditions.
