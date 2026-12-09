## Vercel row, world-local SQLite: nanocode-ts 7b5dea3 (durable-harness 0.0.2 + world-local 5.6.2) against 2a99065 (0.0.1-beta.6 + 5.1.2)

`vercel-driver/competitors.sh` with `PRIO=1`, every timed process under the bench lock at nice -10, arms interleaved, `NC_ROTATE=400` for both nanocode arms (the App default). 100 turns: medians of 3 (min-max) and 3 fresh-process resumes, shared Linux VM at load 14 to 16 (three other lanes' Rust builds; compare CPU, bytes and RSS, not wall times, with round 2). 1,000 turns: 1 run and 3 resumes, nc arms at load 3 to 5, omp at load 11. `results/2026-12-03-vercel-world-sqlite-7b5dea3.jsonl`.

- nc 5.1.2 = nanocode-ts 2a99065 (master just before 7b5dea3): durable-harness 0.0.1-beta.6, world-local 5.1.2's file store.
- **nc SQLite** = nanocode-ts 7b5dea3: durable-harness 0.0.2, world-local 5.6.2 (one `world.db`, WAL, `synchronous = NORMAL`, vercel/workflow c11fc4001), and `Harness.create` keeping new runs on spec 8 (`WORKFLOW_SPEC_VERSION=8` when unset).
- Both: gates module built at 7b5dea3's source (SDK 6c80f5948, 7,394,124 B, sha256 7d8ff8b23e7720aa), `nc.ts --gates --rotate-events 400` from `dist/`. pi-durable 1.7.0, libfx 0.0.18, Oh My Pi 19.4.1 on Bun 1.4.4 + PostgreSQL 18.7 (own cluster, port 54349, fsync and synchronous_commit on), Node 24.22.3.

| 100 turns | pi-durable | nc 5.1.2 | **nc SQLite** | fx | omp (Bun + Postgres) |
| --- | --- | --- | --- | --- | --- |
| turn p50 | 99.1 ms | 58.0 ms (57.2-106) | ★ 14.5 ms (12.8-15.8) | 134 ms | 48.2 ms (34.4-54.4) |
| CPU per turn | 71.6 ms | 43.7 ms (41.6-50.1) | ★ 21.8 ms (21.4-23.7) | 106 ms | 33.3 ms (23.3 client + 10.0 Postgres) |
| store size | 2.22 MB | ★ 0.97 MB | 2.00 MB | 9.97 MB | 6.75 MB |
| bytes written per turn (wchar) | 37.0 KB | ★ 16.6 KB | 176 KB | 109 KB | 72.1 KB WAL |
| disk writes per turn (write_bytes) | 168 KB | ★ 65.8 KB | 176 KB | 183 KB | 72.1 KB WAL |
| peak RSS | 251 MB | ★ 202 MB | 230 MB | 290 MB | 301 MB |
| resumed turn | 836 ms | 430 ms | ★ 410 ms | 1,400 ms | 602 ms |
| resumed turn CPU | 629 ms | 408 ms | ★ 332 ms | 977 ms | 485 ms |
| process start to that turn done | 1,981 ms | ★ 1,477 ms | 1,479 ms | 2,122 ms | 2,847 ms |
| peak RSS on resume | 176 MB | ★ 154 MB | 155 MB | 166 MB | 278 MB |

| 1,000 turns | nc 5.1.2 | **nc SQLite** | omp (Bun + Postgres) |
| --- | --- | --- | --- |
| turn p50 | 20.2 ms | ★ 11.6 ms | 144 ms |
| CPU per turn | 36.4 ms | ★ 19.4 ms | 100.3 ms (25.2 client + 75.1 Postgres) |
| runs | 11 | 11 | - |
| store size | ★ 17.5 MB | 27.0 MB | 323 MB |
| bytes written per turn (wchar) | ★ 33.1 KB | 230 KB | 660 KB WAL |
| peak RSS | ★ 309 MB | 330 MB | 367 MB |
| resumed turn | 733 ms | ★ 604 ms | 861 ms |
| resumed turn CPU | 718 ms | 678 ms | ★ 622 ms |
| process start to that turn done | ★ 1,389 ms | 1,432 ms | 3,024 ms |
| peak RSS on resume | 198 MB | ★ 195 MB | 302 MB |

What changed:
- The CPU-per-turn loss to Oh My Pi is closed: 43.7 -> 21.8 ms at 100 turns (omp 33.3 with its Postgres, 23.3 client alone) and 36.4 -> 19.4 ms at 1,000 (omp 100.3). The file store's 4 files and 3 renames per event are one SQLite transaction now.
- Why the upgrade failed before (`superseded`, then "restarted too many times (restart: effect nanocode.session placed a withdrawn submission)"): world-local 5.4+ mints spec 10 runs, and from spec 9 a step created by its `step_started` is recorded on that `step_started` alone. durable-harness writes every intent born-running and its fold makes an effect record only from the `step_created` a spec 8 World commits ahead of it, so the fold never saw the intent and closed it as superseded. Spec 8 runs on world-local 5.6.2 work unchanged (in-band fence included). The upstream change (`patches/durable-harness-spec-8.patch`, against vercel-labs/durable-harness 24a8871): harness-world creates a session's run at `min(world.specVersion, 8)`, with a test; harness-world's 378 tests pass with it. Not opened upstream: this token cannot fork vercel-labs/durable-harness.
- Costs: SQLite's WAL writes whole 4 KiB pages (about 10 per event commit, then again at checkpoint), so bytes written per turn rise 10x at 100 turns (16.6 -> 176 KB, above omp's 72 KB WAL) and 7x at 1,000 (33 -> 230 KB, below omp's 660 KB); the store doubles at 100 turns (0.97 -> 2.00 MB) and grows 54% at 1,000 (17.5 -> 27.0 MB); peak RSS +28 MB at 100 turns and +21 MB at 1,000.
- `nanocode/kill.ts` reads rotation runs from `world.db` (#92). Crash drill on 7b5dea3 with this module (`kill.ts --turns 40 --kills 20`, seeds 1 to 3, without and with `--rotate-events 40`): all 6 pass (no turn charged twice, every turn answered, every acknowledged turn in the last request; 6 rotation kills and 15 to 17 runs per rotating seed).

## Vercel row, round 2: nanocode-ts 887a73d (rotation every 400 events by default) and 745e5f0 (`rotate.growth`)

`vercel-driver/competitors.sh` with `PRIO=1`, every timed process under the bench lock at nice -10, arms interleaved, 100 turns medians of 3 (min-max) and 3 fresh-process resumes, 1,000 and 6,400 turns 1 run and 3 resumes. shared Linux VM, 5 vCPU AMD EPYC 9554, load 2 at 100 turns and 5 to 8 at 1,000 and 6,400 (the 93ba571 row below ran at load 7 to 11, so its wall times are not comparable with these; compare CPU, bytes, rows and RSS). `results/2026-12-03-vercel-round2-887a73d.jsonl` (100, 1,000), `results/2026-12-03-vercel-round2-887a73d-6400.jsonl`, and the same plan at 9cb483b in `results/2026-12-03-vercel-round2-9cb483b.jsonl`.

- nc gates = nanocode-ts 887a73d, gates module built at a5113fd's source (SDK 6c80f5948, sha256 fd89822d8f3eba35), `nc.ts --gates --rotate-events 400` (the App default since 85f8239).
- nc +growth = the same build with 745e5f0's `--rotate-growth 4` and `patches/world-local-5.1.2-listing.patch` (`patch-world.sh`).
- pi-durable 1.7.0, libfx 0.0.18, Oh My Pi 19.4.1 on Bun 1.4.4 + PostgreSQL 18.7 as before. Allen: no durable Vercel arm (see below); its local allen-sqlite-strict numbers stay.

| 100 turns | pi-durable | **nc gates** | nc +growth | fx | omp (Bun + Postgres) | nc gates at 93ba571 |
| --- | --- | --- | --- | --- | --- | --- |
| turn p50 | 30.3 ms | 16.2 ms (16.0-17.0) | 18.8 ms | 59.8 ms | ★ 16.0 ms (15.7-17.1) | 40.1 ms (load 8) |
| CPU per turn | 37.0 ms | 27.2 ms | 29.8 ms | 84.7 ms | ★ 20.5 ms (13.4 client + 7.1 Postgres) | 34.1 ms |
| store events / statements per turn | 10.03 | 4.41 | 4.41 | 5.15 | 4.99 | 4.18 |
| rows per turn | - | ★ 1.07 | ★ 1.07 | - | 4.99 | 1.04 |
| store size | 2.22 MB | ★ 1.05 MB | ★ 1.05 MB | 9.96 MB | 6.55 MB | 0.89 MB |
| bytes written per turn | 37.1 KB | ★ 18.2 KB | ★ 18.2 KB | 108 KB | 69.9 KB WAL | 15.0 KB |
| peak RSS | 285 MB | ★ 223 MB | 228 MB | 293 MB | 330 MB | 199 MB |
| resumed turn | 557 ms | 335 ms | ★ 334 ms | 717 ms | 500 ms | 573 ms |
| resumed turn CPU | 502 ms | 349 ms | ★ 301 ms | 634 ms | 388 ms | 545 ms |
| process start to that turn done | 1,379 ms | ★ 964 ms | 1,009 ms | 1,104 ms | 2,337 ms | 1,402 ms |
| peak RSS on resume | 177 MB | 158 MB | ★ 157 MB | 184 MB | 279 MB | 155 MB |

| 1,000 turns | **nc gates** | nc +growth | omp (Bun + Postgres) | nc gates at 93ba571 | omp at 93ba571 |
| --- | --- | --- | --- | --- | --- |
| turn p50 | ★ 25.5 ms | 25.8 ms | 97.9 ms | 71.4 ms | 161 ms |
| CPU per turn | ★ 40.4 ms | 40.8 ms | 91.2 ms (22.4 + 68.8 Postgres) | 55.9 ms | 104.7 ms |
| runs / rows per turn | 11 / 1.03 | ★ 9 / 1.03 | - / 5.0 | 1 / 1.004 | - / 5.0 |
| store size | 14.85 MB | ★ 13.22 MB | 389 MB | 8.66 MB | 184 MB |
| bytes written per turn | 28.1 KB | ★ 24.9 KB | 649 KB WAL | 14.8 KB | 661 KB WAL |
| peak RSS | 355 MB | ★ 331 MB | 381 MB | 336 MB | 367 MB |
| resumed turn | 561 ms | ★ 429 ms | 553 ms | 4.49 s | 0.79 s |
| resumed turn CPU | 650 ms | 562 ms | ★ 548 ms | - | - |
| process start to that turn done | 1,099 ms | ★ 937 ms | 2,180 ms | 6.71 s | 2.81 s |
| peak RSS on resume | ★ 196 MB | 198 MB | 300 MB | 323 MB | 299 MB |

| 6,400 turns (1 run, 3 resumes) | nc gates | nc +growth |
| --- | --- | --- |
| turn p50 / CPU per turn | 38.9 / 98.0 ms | 44.8 / 93.8 ms |
| runs | 66 | 17 |
| store size | 261 MB | **84.9 MB** |
| bytes written per turn | 84.8 KB | **28.5 KB** (24.9 at 1,000: about flat) |
| peak RSS during the turns / at exit | 856 / 954 MB | **733 / 733 MB** |
| resumed turn / start to done | **1.80 / 2.54 s** | 2.27 / 2.99 s |
| peak RSS on resume | **350 MB** | 387 MB |

What changed, round 2:
- Rotation seeds (745e5f0, `gateLog.rotate.growth`): each rotation copies the whole replica (the gate log keeps every turn), so with a fixed interval bytes written per turn and store size grow with N. With growth 4 a rotation also waits until the run holds a quarter of all earlier events: O(log N) runs, O(N) bytes copied in total. 6,400 turns: store -67%, written per turn -66% (now about flat from 1,000 to 6,400), 66 -> 17 runs, peak RSS -23%. Cost: the newest run is longer, so the 6,400-turn resume is 26% slower (1.80 -> 2.27 s). Opt-in; the App default stays a fixed 400.
- world-local per-event I/O (`patches/world-local-5.1.2-listing.patch`, applied by `patch-world.sh`, bench-side only): a run listing checks the run directory once, not once per event file (one `lstat` per event file before), and every event file a listing reads fills the event cache, as a write does. Measured: resumed-turn CPU -14% at 100 turns (349 -> 301 ms) and resume rchar 2.4 -> 0.7 MB at 1,000 turns; per-turn CPU is unchanged within noise (27.2 vs 29.8 ms). A stronger variant that lists a slot-numbered run from the slot watermark plus one forward `stat` instead of a readdir cut per-turn CPU 30 -> 25 ms, but crashed the rotation drill (`RunExpiredError` after a probe raced a successor), so it is not in the patch.
- Upstream: vercel/workflow main replaced the file store with one SQLite database (`c11fc4001`, world-local 5.4.0), which removes the per-event file I/O entirely; the patch above is for the 5.1.x line durable-harness 0.0.1-beta.6 pins. durable-harness 0.0.2 with world-local 5.6.1 does not run nc.ts (every `nanocode.session` step fails with `superseded` and the run fails after 8 tries), so moving the Vercel adapter to the SQLite world needs a durable-harness release that works with it.
- Peak RSS at 6,400 turns: 954 MB at exit, 856 MB during the turns (PR 61 recorded 1.85 GB before 6daf805); about 100 MB of the exit peak is the bench's own `chain()` reading every run's state, so `peak_rss_loop_mb` is now reported beside `peak_rss_mb` in every arm. RSS steps up at each rotation (seed snapshot and the old run's replica); fewer rotations (growth) give 733 MB. At 1,000 turns nc is below omp (355 / 331 vs 381 MB).

Where nc still loses on this row: 100-turn turn p50 (16.2 vs 16.0 ms, a tie) and CPU per turn (27.2 vs 20.5 ms; about 12 ms of a turn is world-local's per-event file writes, about 4 files and 3 renames per event), 1,000-turn resume CPU against omp (562 vs 548 ms, a tie), and growth's longer newest run at 6,400 turns. Crash drill `kill.ts --rotate-events 40` with and without `--rotate-growth 4`: seeds 1 to 5 each passed at least once; some runs on both master and growth stop on the drill's ready watchdog after a kill during rotation (successor's hold left open), reported to the rotation lane; `nc.ts` and `kill.ts` now also retry a send refused with `RunExpiredError` (a run whose terminal marker landed), not only `HookNotFoundError`.

## Vercel row with every competitor (vercel-driver/competitors.sh)

Kept by hand in `vercel-driver/VERCEL-ROW.md` (scoreboard.py appends it); not a bench.sh run. Workload `vercel-driver/workload.ts` (2 mock model calls and 1 replay-safe `read` per turn, 200 / 1,200 / 300 B), every arm's own in-process O(1) mock of its model API, arms interleaved, 100 turns medians of 3 (min-max), resumes = 3 fresh processes on a copy of run 1. shared Linux VM, 5 vCPU AMD EPYC 9554, shared with three build-heavy lanes (load 7-11 on 5 vCPUs during this run): every timed process ran under the bench lock at nice -10 (`PRIO=1`, prio.sh). The CPU rows (user+sys of the process, plus the Postgres processes' CPU for omp) hold up under that load; wall times are about 2x a quiet machine's and their ranges overlap where they are close. `results/2026-12-03-vercel-competitors-93ba571.jsonl`.

Versions: nanocode-ts 93ba571 (master head, SDK ed02efa, nanocode_wasm_gates.wasm 7,337,774 B sha256 275a6b6b0ac717c2, built at cc119da: 93ba571's only Rust-side change is the full module's feature), pi-durable 1.7.0 on durable-harness 0.0.1-beta.6 + @workflow/world-local 5.1.2, libfx 0.0.18 (durable-local, its bundled world-local), Oh My Pi 19.4.1 on Bun 1.4.4 with SqlSessionStorage on PostgreSQL 18.7 (fsync on, synchronous_commit on, loopback TCP), Node 24.22.3.

| 100 turns | pi-durable (world-local) | **nc gates** (world-local) | fx (world-local) | omp (Bun + Postgres) | Allen |
| --- | --- | --- | --- | --- | --- |
| turn p50 | 73.1 ms (46.6-87.3) | 40.1 ms (21.5-46.3) | 105 ms (68.0-121) | ★ 36.9 ms (35.9-44.2) | no Vercel arm (below); local allen-sqlite-strict 1.05 ms mean |
| CPU per turn | 52.4 ms | 34.1 ms | 94.9 ms | ★ 27.6 ms (18.8 client + 8.8 Postgres) | - |
| store events per turn | 10.03 world events | ★ 4.18 world events | 5.19 event files | 4.98 SQL statements | - |
| rows per turn | - | ★ 1.04 SQL transactions | - | 4.99 rows | local: 16.1 |
| store size after 100 turns | 2.22 MB | ★ 0.89 MB | 9.97 MB | 6.71 MB (table + TOAST) | local: 713 KB |
| bytes written per turn | 37.1 KB wchar | ★ 15.0 KB wchar | 109 KB wchar | 71.7 KB Postgres WAL | local: 201 KB |
| peak RSS | 259 MB | ★ 199 MB | 279 MB | 303 MB (client only) | local: 9.7 MB |
| resumed turn, new process | 554 ms (427-873) | 573 ms (532-705) | 796 ms (787-912) | ★ 490 ms (378-514) | local resume cold 13 ms |
| resumed turn CPU | 519 ms | 545 ms | 627 ms | ★ 397 ms (client) | - |
| process start to that turn done | 1,402 ms | 1,402 ms (1,344-1,754) | ★ 1,299 ms | 2,128 ms (Bun loads omp's TypeScript) | - |
| peak RSS on resume | 164 MB | ★ 155 MB | 177 MB | 280 MB | - |

| 1,000 turns (1 run, 3 resumes) | pi-durable | **nc gates** | fx | omp (Bun + Postgres) | Allen (local) |
| --- | --- | --- | --- | --- | --- |
| turn p50 / mean | not rerun: did not finish in 25 min (2.3 GB), vercel-driver/README.md | ★ 71.4 / 72.9 ms | cannot: libfx refuses turn 1,025 and fx-durable reached turn 500 after 485 s (fx-driver/README.md); scoreboard N=1000 DNF | 161 / 179 ms | 1.5 ms mean |
| CPU per turn | | ★ 55.9 ms | | 104.7 ms (27.2 client + 77.5 Postgres) | - |
| rows per turn | | ★ 1.004 | | 5.0 | 16 |
| store size | | ★ 8.66 MB | | 184 MB | 6.21 MB |
| bytes written per turn | | ★ 14.8 KB | | 661 KB WAL | 229 KB |
| peak RSS | | ★ 336 MB | | 367 MB | 19.8 MB |
| resumed turn | | 4.49 s (3.55-5.11) | | ★ 0.79 s (0.75-0.84) | resume cold 113 ms |
| process start to that turn done | | 6.71 s | | ★ 2.81 s | - |
| peak RSS on resume | | 323 MB | | ★ 299 MB | - |

★ = best Vercel arm in the row (Allen's local numbers are shown, never starred). Where nc gates loses: turn p50 and CPU at 100 turns (omp, Postgres-backed, strict), resumed turn and resume CPU (omp), process start to resumed turn done (fx's lazy engine load), and at 1,000 turns everything about resume (omp 5.7x faster). nc gates' resume at 1,000 turns is not GateLog replay (`replay_ms` 34-86 ms): at cc119da a CPU profile put ~15 of 19 s in @workflow/world-local's fs reads, with `events.list` called 28 times returning 23,068 events for a 7,025-event run (the run's whole event log read about 3 times, about once of it by nc.ts's own settle check).

Who runs on Vercel, and how:
- **fx: yes.** libfx ships `libfx/durable-vercel` (`vercel()`: sessions in Vercel's World, the store and queue behind Vercel Workflow, bundled) and `libfx/durable-local` (`local()`: the Workflow local World), and its N-API addon is linux-x64-gnu, which Vercel's Node runtime loads. The arm runs `local({ dir })`, the same engine as the other world-local arms.
- **Oh My Pi: yes, on Vercel's Bun runtime with a database.** omp needs Bun >= 1.4.4 (it ships TypeScript source); Vercel's `bunVersion: "1.4.x"` runs it. Its default FileSessionStorage writes JSONL to the session dir, which on Vercel is the per-instance /tmp and dies with the instance, so the arm uses omp's own `SqlSessionStorage` over `bun:sql` on Postgres (what a Vercel Marketplace Postgres gives). Postgres commits are fsynced: guarantee strict, unlike the world-local arms (process). Each append rewrites the session's one row (`content = content || $2`), so WAL and table size grow with the session. Not measured: `RedisSessionStorage` (no Redis server here). omp 19.4.1 with this storage fails the second entry of a session with SessionWriteConflictError when the model answers before the first write lands (IndexedSessionStorage has no readTextSync to recover); the in-process mock therefore waits for the storage's queued writes (`drain()`) before answering, as a network model outlasts a commit, and that wait is inside the measured turn.
- **Allen: no durable Vercel arm.** Vercel's Rust runtime (beta) can run Allen's binary, but Allen (76b955c, main head) has two stores, `InMemoryStore` and `SqliteAgentStore` on a file path (crates/allen-store-sqlite), and no network store; a Vercel function's filesystem is read-only except a per-instance /tmp that other instances cannot read and that is gone when the instance stops, so the SQLite session does not survive the function instance. A durable Vercel Allen needs a new `AgentStore` backend (Lease/Command/Session/SpendStore, allen-store/src/lib.rs:892; the SQLite one is 2,305 lines). The Allen column shows allen-sqlite-strict from the local scoreboard (SCOREBOARD.md, same SHA) instead.

Earlier passes on the same machine: `results/2026-12-03-vercel-competitors-cc119da.jsonl` (nanocode-ts cc119da, nice -10: nc gates 7.18 events, 1.14 MB, 20.4 KB/turn, 41.2 ms CPU/turn, resumed turn 783 ms, 1,000-turn resume 9.3 s) and `-cc119da-nice0.jsonl` (nice 0, no CPU fields).
