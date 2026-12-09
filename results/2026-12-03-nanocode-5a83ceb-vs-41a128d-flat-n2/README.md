# nanocode per-turn cost flat in N, round 2: 5a83ceb4f vs 41a128d0b

nanocode-driver run mode, one box, interleaved (cell order rotates per repeat), 5 repeats at N=1000 and N=6400,
medians. flat.sh here is the round-1 harness (CPU = user+sys of run.sh's process tree over turns); summ.py adds
written bytes per turn (whole process), disk after close and peak RSS.

- Box: m4-metal-small FRA (AMD EPYC 4245P, 12 vCPU, kernel 6.8.0-151), no f4-metal-small in stock. rustc
  1.100.1. Bench drivers at 2be6e6b (nanocode-driver closes each session with Agent::shutdown). Allen 76b955c (the
  round-1 pin), pi-durable 1.7.0.
- Landed on nanocode master:
  - 18a334002 perf(claude): send cached message bytes uncopied and skip scans for absent words
  - f85e09300 perf(claude): refresh conversation history in place with clone_from
  - 41a128d0b perf(store-sqlite): checkpoint the strict WAL every 128 pages

## Final: nanocode with the three commits vs the competitors (final/)

final = b70dbcad3 plus the three commits (the same diff that landed on 069be0936 as 18a334002..41a128d0b).

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |
|---|---|---|---|---|---|---|---|---|
| allen | allen-sqlite-strict | 1000 | 1.018 (1.010-1.087) | 0.880 | 228798 B | 6217728 | 19.8 | 5 |
| final | nc-gatelog-sqlite-process | 1000 | 0.989 (0.986-1.003) | 1.010 | 7033 B | 2620416 | 43.5 | 5 |
| final | nc-gatelog-sqlite-strict | 1000 | 1.017 (1.012-1.023) | 1.010 | 11428 B | 2620416 | 43.2 | 5 |
| final | nc-mem | 1000 | 0.454 (0.451-0.458) | 0.460 | - | - | 26.2 | 5 |
| pi | pi-do | 1000 | 4.225 (4.170-4.270) | 4.820 | 564280 B | 5890048 | 227.8 | 5 |
| pi | pi-sqlite-process | 1000 | 2.700 (2.683-2.737) | 3.150 | 564253 B | 5881856 | 273.9 | 5 |
| allen | allen-sqlite-strict | 6400 | 6.348 (6.337-6.504) | 6.167 | 255195 B | 39370752 | 94.9 | 5 |
| final | nc-gatelog-sqlite-process | 6400 | 3.422 (3.355-3.439) | 3.441 | 6991 B | 16673792 | 168.3 | 5 |
| final | nc-gatelog-sqlite-strict | 6400 | 3.405 (3.370-3.483) | 3.398 | 11457 B | 16673792 | 171.8 | 5 |
| final | nc-mem | 6400 | 2.272 (2.211-2.301) | 2.277 | - | - | 99.5 | 5 |
| pi | pi-do | 6400 | 4.453 (4.379-4.593) | 4.594 | 572822 B | 37302272 | 418.0 | 5 |
| pi | pi-sqlite-process | 6400 | 4.244 (4.233-4.304) | 4.284 | 572390 B | 37294080 | 582.1 | 5 |

- N=6400: strict 3.41 ms vs Allen 6.35, pi-do 4.45, pi-sqlite-process 4.24. Round 1 left it at 5.73.
- N=1000: strict 1.017 ms ties Allen's 1.018 (ranges overlap), process 0.989. Allen still uses less CPU per turn
  (0.88 vs 1.01 ms) and less memory (19.8 vs 43.2 MB peak RSS).

## Step by step (round/)

before = 5a83ceb4f (round 1). head = 586b25e34 (master when measured, without these changes). after =
586b25e34 plus the first commit's diff. ckpt = after with wal_autocheckpoint 128 for both synchronous modes.

| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |
|---|---|---|---|---|---|---|---|---|
| allen | allen-sqlite-strict | 1000 | 1.009 (1.003-1.023) | 0.870 | 228442 B | 6217728 | 21.1 | 5 |
| after | nc-gatelog-sqlite-process | 1000 | 1.030 (1.025-1.045) | 1.060 | 7033 B | 2620416 | 43.4 | 5 |
| before | nc-gatelog-sqlite-process | 1000 | 1.369 (1.362-1.397) | 1.380 | 2777 B | 530432 | 35.7 | 5 |
| ckpt | nc-gatelog-sqlite-process | 1000 | 1.027 (1.023-1.037) | 1.050 | 7385 B | 2620416 | 43.4 | 5 |
| after | nc-gatelog-sqlite-strict | 1000 | 1.113 (1.103-1.129) | 1.060 | 11137 B | 2620416 | 43.2 | 5 |
| before | nc-gatelog-sqlite-strict | 1000 | 1.450 (1.442-1.476) | 1.390 | 6873 B | 530432 | 35.5 | 5 |
| ckpt | nc-gatelog-sqlite-strict | 1000 | 1.056 (1.049-1.079) | 1.050 | 11428 B | 2620416 | 43.2 | 5 |
| head | nc-gatelog-sqlite-strict | 1000 | 1.504 (1.491-1.521) | 1.460 | 11137 B | 2620416 | 42.4 | 5 |
| after | nc-mem | 1000 | 0.486 (0.485-0.494) | 0.490 | - | - | 26.2 | 5 |
| before | nc-mem | 1000 | 0.806 (0.800-0.823) | 0.810 | - | - | 26.6 | 5 |
| pi | pi-do | 1000 | 4.267 (4.228-4.334) | 4.840 | 564280 B | 5890048 | 229.6 | 5 |
| pi | pi-sqlite-process | 1000 | 2.689 (2.676-2.704) | 3.140 | 564253 B | 5881856 | 274.6 | 5 |
| allen | allen-sqlite-strict | 6400 | 6.461 (6.432-6.566) | 6.281 | 255023 B | 39391232 | 94.7 | 5 |
| after | nc-gatelog-sqlite-process | 6400 | 3.613 (3.577-3.683) | 3.631 | 6996 B | 16673792 | 169.1 | 5 |
| before | nc-gatelog-sqlite-process | 6400 | 5.758 (5.670-5.780) | 5.767 | 2766 B | 3329024 | 131.5 | 5 |
| ckpt | nc-gatelog-sqlite-process | 6400 | 3.584 (3.536-3.648) | 3.598 | 7426 B | 16673792 | 169.0 | 5 |
| after | nc-gatelog-sqlite-strict | 6400 | 3.668 (3.628-3.774) | 3.627 | 11075 B | 16673792 | 168.9 | 5 |
| before | nc-gatelog-sqlite-strict | 6400 | 5.792 (5.702-5.932) | 5.742 | 6851 B | 3329024 | 129.2 | 5 |
| ckpt | nc-gatelog-sqlite-strict | 6400 | 3.647 (3.542-3.653) | 3.642 | 11457 B | 16673792 | 169.6 | 5 |
| head | nc-gatelog-sqlite-strict | 6400 | 6.222 (6.175-6.337) | 6.183 | 11090 B | 16673792 | 168.3 | 5 |
| after | nc-mem | 6400 | 2.388 (2.336-2.435) | 2.394 | - | - | 102.6 | 5 |
| before | nc-mem | 6400 | 4.408 (4.366-4.434) | 4.412 | - | - | 98.9 | 5 |
| pi | pi-do | 6400 | 4.440 (4.392-4.464) | 4.592 | 572822 B | 37302272 | 416.8 | 5 |
| pi | pi-sqlite-process | 6400 | 4.258 (4.252-4.307) | 4.303 | 572390 B | 37294080 | 579.8 | 5 |

- head is slower than before at N=6400 (6.22 vs 5.79 ms) and writes more (11.1 vs 6.9 KB/turn at N=1000; disk after
  close 2.6 vs 0.53 MB). The extra disk is mostly the fold snapshot that 2137d1483 writes on Agent::shutdown, which the
  driver calls since 2be6e6b. These changes do not touch it.
- after vs head: N=6400 strict 6.22 -> 3.67 ms, N=1000 strict 1.50 -> 1.11 ms, nc-mem 4.41 -> 2.39 ms at N=6400.
- ckpt: strict at N=1000 1.113 -> 1.056 ms for +2.6% written bytes, so 41a128d0b lands it for FULL. NORMAL stays at
  wal_autocheckpoint 0 (855e14ab1): 1.030 -> 1.027 ms is noise, and it writes 5% more.

## What changed

- Request body: the Whole body copied the wire cache's message buffer into a fresh multi-MB string per request.
  It is now head + the cache's shared buffer + tail, streamed as three chunks. The buffer copies on write only when
  an earlier body still holds it. Gzip and root-region requests still join once. WireProfile::wire_body went from
  19.7% to 2.7% of the N=6400 profile.
- Scans: clearing and image eviction stop copying their cached entries each request. A per-session word summary
  keyed by wire id skips the server-turn, tool-discovery, search and notice scans when no message holds their
  words. HistoryMessage::mentions and word_at went from about 20% to under 1%.
- History copies: Vec::clone_from over HistoryMessage keeps shared Arcs, so the round loop's
  conversation.messages refresh and retain_pending stop touching every entry's reference count.

## Body serialization share

The competitor mocks receive requests as in-memory objects; nanocode's mock collects the streamed body bytes. In
the frame-pointer profiles of the final code, InProc::send (collecting the body) plus WireProfile::wire_body
(serializing new messages, head and tail) is 6.8% at N=1000 (about 0.07 ms/turn) and 6.3% at N=6400 (about 0.22
ms/turn). Without it nanocode strict would be about 0.95 ms at N=1000 and 3.2 ms at N=6400.

## What is left

- Full-history Vec<HistoryMessage> copies and drops are 25-30% of the run at both N: State::snapshot clones the
  Conversation for the held cursor and the round boundary, publish_side_view builds an Arc<[HistoryMessage]>, the
  Cursor keeps its own pending copy, and wire_messages rebuilds the wire list. Each is N reference-count updates on
  N different entries. Flat cost needs a shared persistent history (chunks behind Arc) instead of per-round copies.
- The fold snapshot written on shutdown (2137d1483) grows disk after close with N (16.7 MB at N=6400).
