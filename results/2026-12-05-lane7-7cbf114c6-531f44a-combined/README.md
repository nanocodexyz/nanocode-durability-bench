# Round 4: native nanocode master 7cbf114c6 and b8ca5c2d5, TS build-531f44a

Workload W, N = 1 / 100 / 1K / 3.2K / 6.4K, 3 repeats, shared Linux VM (AMD EPYC 9554, 5 vCPU, 30 GB, ext4, Postgres 18), bench 4f12e4d (native) and 7b6399d (TS). Scoreboard regenerated with `scoreboard.py`.

## Pins

| side | pin |
|---|---|
| native (headline) | nanocode master **7cbf114c690086f2c8d160be924a265cf6c0e3cd** (includes b730d268f, the load_floor_stored walk bound, and ea2c45f3d) |
| native (previous) | nanocode b8ca5c2d596fa43c4bbc38120fb87035efff6a53 (results in `2026-12-05-lane7-b8ca5c2d5-*`, combos scoreboard in `2026-12-05-lane7-b8ca5c2d5-combos`) |
| TS | release build-531f44a: nanocodexyz/nanocode-ts 531f44a823194a91ab3ddbb7bf3fd63d7c80b6e8, SDK 482c2d7a2ec1bd14cbc6d168f840e037baa851ed, tarball sha256 d3707c106540895d0d55d5fa44fd367b01d0c2a415a8eb19179a8ead0499a18a; version string nanocode-ts@531f44a82319+sdk@482c2d7a2ec1 |

## Tool-result clearing per arm

| arms | clearing |
|---|---|
| every native arm, both b8ca5c2d5 and master | **off**: since b8ca5c2d5 a Claude session clears only when `tool_result_clearing` is set, and nanocode-driver never sets it |
| every TS arm (SDK 482c2d7a2, which predates and does not contain b8ca5c2d5) | **on**, the old default: `clears = message_thread.is_none()`, and the TS driver sets no message thread |
| round 3 native (a861da2f4) for comparison | on (old default) |

## Writer combos

Columns: off = nanocode default; sec = NC_SECTIONS=1 (v7 sectioned snapshots); v8 = NC_SECTIONS=1 NC_SNAPSHOT_WRITE=8; v8t = v8 + NC_TURNS=1; t = NC_TURNS=1 alone. Each combo is its own arm (suffix) with its own nc-mem baseline.

### Native writer combos, N=6400: cold ms (warm ms), $/1M turns

| arm | off | sec | v8 | v8t | t |
|---|---|---|---|---|---|
| sqlite-strict | 135.2 (137.1), 2.24 | 69.6 (56.2), 1.52 | 82.4 (57.8), 1.67 | 44.1 (35.7), 1.24 | 104.7 (102.3), 1.90 |
| sqlite-process | 131.8 (122.1), 2.08 | 76.4 (59.7), 1.48 | 64.9 (60.2), 1.36 | 58.0 (35.7), 1.28 | 106.3 (101.2), 1.80 |
| pg-strict | 151.7 (116.8), 2.92 | 90.8 (58.0), 2.26 | 74.9 (52.6), 2.07 | 60.3 (34.7), 1.91 | 126.1 (95.6), 2.63 |
| pg-process | 156.4 (115.9), 2.56 | 82.5 (51.7), 1.74 | 76.4 (52.8), 1.68 | 60.9 (30.3), 1.51 | 151.9 (95.4), 2.51 |

### Native turn mean ms / bytes per turn, N=6400

| arm | off | sec | v8 | v8t | t |
|---|---|---|---|---|---|
| sqlite-strict | 1.26 / 6,511 | 1.28 / 6,535 | 1.22 / 6,538 | 1.25 / 6,535 | 1.26 / 6,511 |
| sqlite-process | 0.85 / 1,048 | 0.83 / 1,071 | 0.85 / 1,071 | 0.87 / 1,076 | 0.84 / 1,048 |
| pg-strict | 1.36 / 9,802 | 1.37 / 9,830 | 1.35 / 9,800 | 1.36 / 9,802 | 1.38 / 9,804 |
| pg-process | 1.00 / 1,594 | 0.98 / 1,615 | 0.98 / 1,614 | 0.98 / 1,642 | 1.00 / 1,591 |

### Storage per session and $/1M sessions/mo, N=6400

| arm | MB/session | $/1M sess/mo storage | $/1M sess/mo storage + rows |
|---|---|---|---|
| nc-gatelog-block-process | 3.99 | 399 | 399 |
| nc-gatelog-block-strict | 3.99 | 399 | 399 |
| nc-gatelog-pg-process | 4.60 | 691 | 1,011 |
| nc-gatelog-pg-process-sec | 4.67 | 700 | 1,021 |
| nc-gatelog-pg-process-t | 4.60 | 689 | 1,010 |
| nc-gatelog-pg-process-v8 | 4.67 | 700 | 1,021 |
| nc-gatelog-pg-process-v8t | 4.67 | 700 | 1,021 |
| nc-gatelog-pg-strict | 4.60 | 689 | 1,010 |
| nc-gatelog-pg-strict-sec | 4.68 | 702 | 1,022 |
| nc-gatelog-pg-strict-t | 4.60 | 689 | 1,010 |
| nc-gatelog-pg-strict-v8 | 4.68 | 702 | 1,022 |
| nc-gatelog-pg-strict-v8t | 4.67 | 700 | 1,021 |
| nc-gatelog-sqlite-process | 4.09 | 409 | 409 |
| nc-gatelog-sqlite-process-sec | 4.16 | 416 | 416 |
| nc-gatelog-sqlite-process-t | 4.09 | 409 | 409 |
| nc-gatelog-sqlite-process-v8 | 4.16 | 416 | 416 |
| nc-gatelog-sqlite-process-v8t | 4.17 | 417 | 417 |
| nc-gatelog-sqlite-strict | 4.09 | 409 | 409 |
| nc-gatelog-sqlite-strict-nosnap | 3.66 | 366 | 366 |
| nc-gatelog-sqlite-strict-sec | 4.16 | 416 | 416 |
| nc-gatelog-sqlite-strict-t | 4.09 | 409 | 409 |
| nc-gatelog-sqlite-strict-v6w | 4.18 | 418 | 418 |
| nc-gatelog-sqlite-strict-v8 | 4.17 | 417 | 417 |
| nc-gatelog-sqlite-strict-v8t | 4.16 | 416 | 416 |
| ts-cf-worker-cold | 4.76 | 953 | 67,615 |
| ts-cf-worker-shards | 3.84 | 768 | 13,632 |
| ts-cf-worker-warm | 3.84 | 768 | 13,644 |
| ts-do-gatelog | 3.38 | 677 | 7,103 |
| ts-do-gatelog-snap | 3.38 | 677 | 7,103 |
| ts-do-gatelog-v6w | 3.51 | 701 | 7,128 |

### Close (idle step after the loop) and DO rows, N=6400

| arm | rows w/turn | rows r/turn | obj req/turn | close rows w | close rows r | close obj req |
|---|---|---|---|---|---|---|
| ts-cf-worker-cold | 4.00 | 6,414.00 | 5.00 | 0 | 0 | 0 |
| ts-cf-worker-shards | 2.00 | 9.00 | 3.00 | 0 | 0 | 0 |
| ts-cf-worker-warm | 2.00 | 9.00 | 3.00 | 0 | 0 | 0 |
| ts-do-gatelog | 1.00 | 1.00 | 1.00 | 1 | 3 | 1 |
| ts-do-gatelog-snap | 1.00 | 1.00 | 1.00 | 1 | 3 | 1 |
| ts-do-gatelog-v6w | 1.00 | 1.00 | 1.00 | 1 | 3 | 1 |


## master 7cbf114c6 vs b8ca5c2d5 (N=6400)

- Turn time is about 30% lower on master on every native arm and combo: sqlite-strict 1.80 -> 1.26 ms, sqlite-process 1.35 -> 0.85, pg-strict 1.89 -> 1.36, pg-process 1.47 -> 1.00. The range is 16 commits; lane 5 measured no speedup from b730d268f alone, so this is not attributed to it. Not bisected.
- Storage per session grows on master: SQLite 3.78 -> 4.09 MB (+8%, $378 -> $409 per 1M sessions/mo), Postgres 3.90 -> 4.60 MB (+18%, $585 -> $691). sqlite-process writes 1,048 B/turn vs 942. Not bisected.
- Cold resume, default writers: SQLite 122/125 -> 135/132 ms (strict/process), Postgres 154/163 -> 152/156. With v8t: sqlite-strict 69.6 -> 44.1 ms cold, 35.7 warm; $/1M turns 1.24, the lowest of any durable arm.
- What each flip buys on master (sqlite-strict, cold ms / $ per 1M turns): off 135 / 2.24, sec 70 / 1.52, v8 82 / 1.67, v8t 44 / 1.24, t 105 / 1.90. Sections carry most of the cold-resume win; NC_TURNS alone cuts cold resume 135 -> 105 ms, and combined with sections brings warm resume to ≈36 ms (≈57 with sections alone). Each writer adds 1-2% storage.

## $/1M sessions per month

`sess_cost_1m` = storage only (size after close × store's $/GB-mo). New `sess_full_1m` = storage plus the store's per-row charges for one session of N turns written, closed and cold-resumed once: DO/Worker rows written at $1.00/1M and read (turn loop + close + one cold resume) at $0.001/1M; Postgres row writes at $0.05/1M; local SQLite bills no rows. The DO arms' row writes dominate: ts-do-gatelog stores 3.38 MB ($677) but writes ≈6,420 rows per 6.4K-turn session ($6,420 per 1M sessions), so $7,103 in total. worker-cold rereads the whole log every turn (6,414 rows/turn at 6.4K), so its reads alone cost ≈$41K per 1M sessions.

## TS build-531f44a vs v7 (build-23c1133)

At N=6400 (v7 -> now):
- ts-do-gatelog cold resume 984 -> 332 ms, warm 728 -> 139, $/1M turns 25.25 -> 17.82; storage 2.97 -> 3.38 MB, the same as -snap, so the default arm now writes the snapshot.
- -snap cold 372 -> 294 ms, -v6w 352 -> 283; $/1M turns 17.9 -> 17.8.
- worker-cold cold 458 -> 389 ms, turn 125.9 -> 107.5 ms. worker-warm / -shards turn 11.1 -> 10.5 / 11.3 -> 10.7 ms.
- Close metrics (new in #182): DO arms write 1 row, read 3 and make 1 request when closing; Worker arms 0/0/0.
- worker-shards peak RSS reads 858 MB (v7 621), but its repeats are 521 / 858 / 1,160 MB with JS heap (10.1-10.9 MiB) and WASM (26.9-27.7 MiB) flat, which is the GC-timing effect explained below, not retained memory.
- At N=1000: ts-do-gatelog cold resume 311 -> 208 ms and -v6w turn 6.3 -> 7.3 ms; every other TS cell is within 10% of v7.

## Worker RSS +10% (bench edbf9e7, Workload T)

- First bad bench commit for ts-cf-worker-warm peak RSS: **edbf9e770738b3258738fbb11ee33b9958f20881** (feat(workload-t)), bisected c19b480 (good, 299.7 MB) .. 169aa60 (bad, 333.0 MB) with nanocode-ts held at e34a59f, Worker-warm N=1000 × 3 per step (`2026-12-05-lane7-rss-bisect/bis`).
- **Cause: dead buffers waiting for GC, not memory the driver keeps.** With a full V8 collection forced after every turn (inspector HeapProfiler.collectGarbage), the parent 41269ef and edbf9e7 peak at the same RSS: 158.8-160.8 MB (3 runs) vs 157.4-159.1 MB (2 runs). Without it, edbf9e7 peaks at 330-332 MB in 5 of 5 interleaved runs and 41269ef at 299-305 MB in 4 of 5 (one 357).
- The extra memory is anonymous (file-backed is 60.4-61.1 MB in every run), it tracks the isolate's total heap size (13.3-13.8 MiB at ~300 MB RSS, 15.1-15.8 at ~330, 16.8-17.0 at ~410), and WASM is 7.69 MiB throughout. Each model request body (the whole history, read into a new ArrayBuffer by the mock) lives outside the JS heap until a major GC; Workload T's extra per-request JS (the T branches in the Worker runner, the 2 MiB meter's per-binding size array) lets the heap grow larger before V8 collects, so more dead bodies pile up. Swapping single files back shows the same sensitivity: the old worker-runner gives 308-319 MB (one 410), the new meter alone on the parent gives 314 MB or 407-412 MB.
- Implication: Worker peak RSS ranks GC timing. Compare Worker arms by heap_retained / isolate_retained (after a forced GC) or with a forced-GC run, not by peak RSS.
- Cold resume is not a bench-side regression: on the bare-metal box c19b480 resumes in 310.5 ms and 169aa60 in 269.6 ms (worker-cold, N=6400, 2 repeats each; c19b480's resumes overlapped light experiments). nanocode-ts e34a59f vs 23c1133 at the same bench: 274.6 vs 254.6 ms.
