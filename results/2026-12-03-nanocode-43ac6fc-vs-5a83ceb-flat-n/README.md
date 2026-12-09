# nanocode per-turn cost flat in N: 43ac6fc54 vs 5a83ceb4f

nanocode 5a83ceb4f perf(claude): answer per-turn history scans from per-message marks. Run mode only, one box,
interleaved (cell order rotates per repeat), 5 repeats at N=1000 and N=6400, medians.

- Box: m4-metal-small FRA (AMD EPYC 4245P, 12 vCPU, kernel 6.8.0-151, governor powersave; no f4-metal-small
  was in stock). rustc 1.100.1. bench 88a2a0b drivers (nanocode-driver via build.sh; flat.sh in this dir calls each
  driver's run.sh under /usr/bin/time for CPU = user+sys of the whole run.sh process tree, divided by turns).
- before = 43ac6fc54 (the PR #33 scoreboard build). head = 4a2fac80f (master when measured). after = 4a2fac80f plus
  the change, the same diff that landed as 5a83ceb4f on b6a40ce87 (the change touches no file that changed between).
- Master at 9efbf1b41 (perf(durability): inline acquire_agent for idle sessions) hung the driver's
  nc-gatelog-sqlite-strict run (0% CPU, epoll wait); b6a40ce87 (spawn the Driver inline instead of deferring) fixed
  it before 5a83ceb4f landed, and 5a83ceb4f runs both arms (checked at N=300).

## Turn time and CPU per turn

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | request body B/turn | n |
|---|---|---|---|---|---|---|
| allen | allen-sqlite-strict | 1000 | 1.011 (1.009-1.014) | 0.870 | - | 5 |
| after | nc-gatelog-sqlite-strict | 1000 | 1.447 (1.444-1.458) | 1.400 | 1021493 | 5 |
| before | nc-gatelog-sqlite-strict | 1000 | 2.209 (2.204-2.230) | 2.200 | 1021493 | 5 |
| head | nc-gatelog-sqlite-strict | 1000 | 2.256 (2.246-2.258) | 2.200 | 1021493 | 5 |
| after | nc-mem | 1000 | 0.806 (0.797-0.811) | 0.810 | 1021493 | 5 |
| before | nc-mem | 1000 | 1.961 (1.953-1.971) | 1.970 | 1021493 | 5 |
| pi | pi-do | 1000 | 4.261 (4.240-4.278) | 4.850 | - | 5 |
| pi | pi-sqlite-process | 1000 | 2.676 (2.671-2.680) | 3.120 | - | 5 |
| allen | allen-sqlite-strict | 6400 | 6.458 (6.214-6.496) | 6.270 | - | 5 |
| after | nc-gatelog-sqlite-strict | 6400 | 5.730 (5.677-5.834) | 5.681 | 5931768 | 5 |
| before | nc-gatelog-sqlite-strict | 6400 | 11.569 (11.381-11.590) | 11.517 | 5931768 | 5 |
| head | nc-gatelog-sqlite-strict | 6400 | 11.541 (11.429-11.681) | 11.489 | 5931768 | 5 |
| after | nc-mem | 6400 | 4.342 (4.295-4.384) | 4.347 | 5931768 | 5 |
| before | nc-mem | 6400 | 14.112 (13.968-14.288) | 14.116 | 5931768 | 5 |
| pi | pi-do | 6400 | 4.520 (4.467-4.600) | 4.678 | - | 5 |
| pi | pi-sqlite-process | 6400 | 4.238 (4.209-4.252) | 4.256 | - | 5 |

Request body bytes per turn are what the mock model sees (two requests per turn): 1.02 MB at N=1000 and 5.93 MB at
N=6400 on average over the run.

## Where the remaining N-growth is (perf, after, nc-gatelog-sqlite-strict, N=6400)

profiles/*.txt are perf report --children --no-inline at -F 999 with frame pointers (the before profiles were taken
with four driver runs in parallel on an m4-metal-large, so only their shape is comparable).

- Request body bytes, ~45% of the run: WireProfile::wire_body building the body 19.7%, the driver's in-process
  transport collecting the streamed body into the String HttpRequest needs 19.8%, dropping the 3 MB PreparedWire
  5.5% (mostly page faults and brk trims of fresh multi-MB buffers). One pass over the bytes (~20%, ~1.1 ms of
  5.7 ms) is the inherent serialization. The second copy is ours: the Whole-body path copies the wire cache's
  message buffer into a fresh body string each request (planned bodies avoid it, but planning is on only with a
  memory budget or plan_request_bodies). Neither competitor driver serializes: Allen's and pi's mocks receive the
  request as in-memory objects, so their turn time contains no body bytes at all.
- O(N) history scans left, ~25%: HistoryMessage::mentions 12% (now a mark lookup, but still called per message by
  ~10 scans per model call), wire_cleared 8%, clear_tool_results 2.5%, images 1.6%, Vec<HistoryMessage> clone and
  drop ~4%. Making these flat needs history-level incremental state (a scan that keeps its answer and extends it by
  the new messages), not per-message caching.
- Gate commits are flat: GateSession is 4.4% of the run at N=1000 and 1.4% at N=6400.

## SQLite 4a2fac80f (1 KiB pages, wal_autocheckpoint 10000) on top of the change

Asked to recover the 6.4K regression attributed to 4a2fac80f. 3 interleaved repeats, same box. vA = 5a83ceb4f,
vB = vA with 4a2fac80f reverted, vC = vA with 4096-byte pages (checkpoint 10000), vD = vA with checkpoint 128
(1 KiB pages).

| variant | arm | N | turn ms median (min-max) | CPU ms/turn | written/turn | disk after close |
|---|---|---|---|---|---|---|
| vA | nc-gatelog-sqlite-process | 1000 | 1.367 (1.362-1.379) | 1.380 | 2777 B | 530432 |
| vB | nc-gatelog-sqlite-process | 1000 | 1.384 (1.367-1.387) | 1.400 | 5927 B | 536576 |
| vC | nc-gatelog-sqlite-process | 1000 | 1.369 (1.367-1.387) | 1.390 | 5788 B | 540672 |
| vD | nc-gatelog-sqlite-process | 1000 | 1.374 (1.373-1.402) | 1.390 | 3162 B | 530432 |
| vA | nc-gatelog-sqlite-strict | 1000 | 1.455 (1.450-1.473) | 1.400 | 6873 B | 530432 |
| vB | nc-gatelog-sqlite-strict | 1000 | 1.415 (1.396-1.417) | 1.410 | 9990 B | 532480 |
| vC | nc-gatelog-sqlite-strict | 1000 | 1.460 (1.443-1.462) | 1.400 | 9875 B | 536576 |
| vD | nc-gatelog-sqlite-strict | 1000 | 1.408 (1.402-1.424) | 1.390 | 7205 B | 530432 |
| vA | nc-gatelog-sqlite-process | 6400 | 5.740 (5.626-5.778) | 5.750 | 2774 B | 3329024 |
| vB | nc-gatelog-sqlite-process | 6400 | 5.680 (5.663-5.786) | 5.684 | 5872 B | 3313664 |
| vC | nc-gatelog-sqlite-process | 6400 | 5.678 (5.676-5.687) | 5.688 | 5707 B | 3317760 |
| vD | nc-gatelog-sqlite-process | 6400 | 5.743 (5.670-5.763) | 5.748 | 3198 B | 3329024 |
| vA | nc-gatelog-sqlite-strict | 6400 | 5.854 (5.767-5.892) | 5.806 | 6851 B | 3329024 |
| vB | nc-gatelog-sqlite-strict | 6400 | 5.805 (5.749-5.825) | 5.791 | 9933 B | 3317760 |
| vC | nc-gatelog-sqlite-strict | 6400 | 5.793 (5.749-5.823) | 5.727 | 9795 B | 3317760 |
| vD | nc-gatelog-sqlite-strict | 6400 | 5.807 (5.714-5.830) | 5.794 | 7229 B | 3329024 |

- On this box 4a2fac80f costs at most 0.05 ms per turn (strict, +3% at N=1000, +1% at N=6400), and before
  (43ac6fc54) vs head (4a2fac80f) in the main table above is within noise at N=6400 (11.57 vs 11.54 ms). The 1 ms
  regression seen on f4-metal-small in #39 did not reproduce here.
- The write win comes from page_size 1024 (strict 9.9 -> 6.9 KB/turn, process 5.9 -> 2.8 KB/turn); the checkpoint
  cadence adds little to it. vD keeps the 1 KiB pages and goes back to wal_autocheckpoint 128: strict N=1000
  1.455 -> 1.408 ms, N=6400 5.854 -> 5.807 ms, written/turn 6.9 -> 7.2 KB (strict) and 2.8 -> 3.2 KB (process).
  Not landed: the effect is within 1-3% here; rerun vA vs vD on an f4-metal-small to confirm before changing it.
