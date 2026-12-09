# nanocode per-turn cost flat in N, round 4b: 4d55509c4 vs 427cf8eeb

Same box and method as results/2026-12-03-nanocode-518e67a-vs-4d55509-flat-n4 (m4-metal-small FRA, AMD EPYC
4245P, flat.sh run mode, 5 interleaved repeats, medians, dist profile). base = 4d55509c4. edit = 4d55509c4 plus
the change that landed as 427cf8eeb (perf(claude): keep the round's pending list unedited across steers).

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |
|---|---|---|---|---|---|---|---|---|
| base | nc-gatelog-sqlite-process | 1000 | 0.557 (0.555-0.559) | 0.580 | 2904 B | 600064 | 33.8 | 5 |
| edit | nc-gatelog-sqlite-process | 1000 | 0.531 (0.529-0.534) | 0.550 | 2904 B | 600064 | 34.0 | 5 |
| base | nc-gatelog-sqlite-strict | 1000 | 0.589 (0.588-0.592) | 0.590 | 7344 B | 600064 | 34.3 | 5 |
| edit | nc-gatelog-sqlite-strict | 1000 | 0.566 (0.560-0.570) | 0.560 | 7344 B | 600064 | 34.7 | 5 |
| base | nc-mem | 1000 | 0.226 (0.224-0.227) | 0.240 | - | - | 19.9 | 5 |
| edit | nc-mem | 1000 | 0.210 (0.207-0.217) | 0.220 | - | - | 20.1 | 5 |
| base | nc-gatelog-sqlite-process | 6400 | 1.419 (1.391-1.428) | 1.436 | 1261 B | 3741696 | 162.3 | 5 |
| edit | nc-gatelog-sqlite-process | 6400 | 1.243 (1.227-1.277) | 1.259 | 1261 B | 3741696 | 162.4 | 5 |
| base | nc-gatelog-sqlite-strict | 6400 | 1.449 (1.430-1.473) | 1.441 | 7354 B | 3741696 | 164.0 | 5 |
| edit | nc-gatelog-sqlite-strict | 6400 | 1.277 (1.247-1.286) | 1.270 | 7354 B | 3741696 | 163.8 | 5 |
| base | nc-mem | 6400 | 0.852 (0.846-0.862) | 0.856 | - | - | 81.7 | 5 |
| edit | nc-mem | 6400 | 0.775 (0.741-0.780) | 0.778 | - | - | 82.4 | 5 |

## Gate path overhead (durable arm minus nc-mem)

| | N=1000 base | N=1000 edit | N=6400 base | N=6400 edit |
|---|---|---|---|---|
| strict - mem | 0.363 | 0.356 | 0.597 | 0.502 |
| process - mem | 0.331 | 0.321 | 0.567 | 0.468 |
| omp-jsonl - omp-mem (round 4 others/, same box) | 0.228 | | 0.598 | |

- N=6400: strict 1.449 -> 1.277 ms (-12%), process 1.419 -> 1.243 ms (-12%), overhead now below Oh My Pi's.
- N=1000: overhead is still above Oh My Pi's (0.36 vs 0.23 ms); that part is fixed per-turn gate CPU.
- The overhead still grows about 0.15 ms from N=1000 to N=6400 (gate-only scans: sync_facts' wire-id list,
  the wire cache's known scans, reaches_wire_uncleared).
