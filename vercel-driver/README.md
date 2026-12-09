# vercel-driver

The matched durability workload of the Rust drivers (2 mock model calls and 1 replay-safe `read` per turn, 200 / 1,200 / 300 bytes) on Vercel's Workflow world-local, for nanocode-ts/vercel and durable-harness's Pi harness.

Every mock reports `ceil(request_bytes / 4)` input tokens against a 200,000-token context window (`claude-sonnet-4-6`), refuses requests past 200,000 tokens with the provider's overflow error, and answers auto-compaction requests with a fixed 600 B summary. Workload W auto-compacts once context crosses the harness's threshold (`vercel-nc-gatelog`, `vercel-omp-pg`, and `vercel-fx` compact; `vercel-pi` via `durable-harness/pi` has no auto-compaction and fails once context exceeds 200,000 tokens).

Which World: every number here is from world-local, the local World on one machine (@workflow/world-local 5.1.2 until nanocode-ts 7b5dea3, a file per record; 5.6.2 since, one SQLite file `world.db`). Production on Vercel runs @workflow/world-vercel, which sends one HTTP request (or one WebSocket frame on an open events channel) per World call, so world-local's bytes written are not what Vercel pays: `nanocode/world-calls.ts` counts the calls and the request bodies world-vercel would send (below). nc.ts prints the World it ran on (`world`) and the durable-harness version (`durable_harness`) in every result line.

- `pi/pi.ts`: `durableAgent({ harness: piHarness(...) })` from durable-harness 0.0.1-beta.6 with @earendil-works/pi-durable 1.7.0 and a faux pi-ai model. `npm ci` in `pi/`.
- `nanocode/nc.ts`: `nanocode-ts/vercel`'s `Harness` with an in-process mock of the Messages API. `--gates` opens the session on the gate log (`gateLog: { retainedTurns: 8 }`; with `--rotate-events N`, `--rotate-carry` turns on nanocode-ts `gateLog.rotate.carry` from f3a7bcb, which carries a rotated log into its new run as a stream delta); without it, today's default journal (`durability: 'on'`, 500 ms batches, `lingerMs` 2,000, 1 GiB replicas). `--wasm` picks nanocode_wasm.wasm or nanocode_wasm_gates.wasm. It loads `$NANOCODE_TS/dist` (`npm run build:ts` there and put the wasm modules in `dist/`), or `$NANOCODE_TS/src` with `NANOCODE_SOURCE=1`.
- `nanocode/nc.ts --no-live` sets nanocode-ts `Harness.create({ live: false })` (2c08bd2): no drive writes `<runId>_live` stream chunks; the result line carries `live`.
- `nanocode/world-calls.ts`: a World for `WORKFLOW_TARGET_WORLD` (with `NANOCODE_TS`) that wraps world-local and writes `<dir>/world-calls.json` at exit: per World method (events by type, streams by name suffix) the calls, the request body bytes world-vercel would send (events framed with world-vercel's own `splitEventDataForV4` and `encodeFrame`, stream chunks as written), and the WAL frames world-local 5.6 committed during the call (read from `world.db-shm`; overlapping calls blur this one). `nanocode/world-calls-diff.ts <short.json> <long.json> <extra turns>` prints the per-turn difference of two runs (for example 100 and 200 turns), which leaves out the session's start.
- `nanocode/kill.ts`: crash drill. 40 turns of a `replay: 'never'` charge plus a `read`, 20 SIGKILLs (half 0 to 200 ms after a restarted child is ready, half 0 to 35 ms after a charge wrote its ledger line); fails on a charge run twice, an unanswered turn, an acknowledged turn missing from the next request, or a child that never settles. A child counts as settled when no effect started in the current epoch is still running (a step a SIGKILL tore stays running forever in an earlier epoch). `--torn <step>` makes the first child that reaches the `step_completed` event write of a step whose name contains `<step>` SIGKILL itself after world-local 5.1 wrote the step's record and before the event file, the torn completion that left the rotation drill's run open before nanocode-ts 5cd89a7; the report then carries `torn_write`. `--harness-log` writes durable-harness's log to `harness.log` in the drill directory. `--rotate-carry` (with `--rotate-events`) sets nanocode-ts `gateLog.rotate.carry`. `--no-live` sets nanocode-ts `live: false`. A child reports ready only once world-local's `version.txt` is written, so no kill lands inside the World's first start.
- `fx/fx.ts`: libfx 0.0.18 (`npm ci` in `fx/`) with `durability: local({ dir })` from `libfx/durable-local`, the local World behind libfx's `libfx/durable-vercel`; mock = libfx's OpenAI-compatible custom provider with `fetch` answered in-process. World events = event files.
- `omp/omp.ts`: Oh My Pi 19.4.1 on Bun (`bun install` in `omp/`) with its `SqlSessionStorage` on Postgres (`--pg` / `OMP_PG_URL`; one table per run); a turn is done when `prompt()` resolved and `sessionManager.flush()` drained. Written = Postgres WAL bytes, rows = `pg_stat_user_tables`, disk = the table's size, `server_cpu_ms_per_turn` = CPU of the Postgres processes.
- `competitors.sh`: the interleaved Vercel row (pi, nc gates, fx, omp; `ARMS`, `POINTS`, `REPS`), every timed process under `flock $LOCK` and with `PRIO=1` at nice -10 (`prio.sh`). Every script now also reports `cpu_ms_per_turn` and, on resume, `resumed_turn_cpu_ms` (user+sys from `process.cpuUsage()`). Results: [VERCEL-ROW.md](VERCEL-ROW.md).
- `matrix.sh` (was run.sh): the interleaved matrix (3 runs at 100 turns, 1 at 1,000, 3 fresh-process resumes of a copied data directory per arm). A turn ends when its last world event is written: the harness's settled report for nanocode, the turn's third `step_completed` for Pi (an earlier Pi run that polled `inspect` every 1 ms is not used: `inspect` rereads the whole log and inflated Pi's turns 3x).

Run: `NANOCODE_TS=~/cmp/nanocode-ts OUT=results/<name>.jsonl ./matrix.sh` (`POINTS="100"` for the short set).

## 2026-12-04, rotation after the World deletes finished runs' data, nanocode-ts 6e18e21

nanocode-ts 6e18e21 makes a rotated session resolve its newest run from each run's `nanocode.successor` attribute (which the World keeps after it deletes a finished run's data) and seeds each new run from a chunk the rotating run wrote to the new run's own `<run>_sqlcarry` stream, so `Harness.head` and adoption read no finished run's data. `--no-rotate-carry` (kill.ts and nc.ts) sets `gateLog.rotate.carry: false`; without `--rotate-carry` carry is nanocode-ts's default, on since 9ccaf61.

Crash drill `nanocode/kill.ts --rotate-events 40 --wasm dist/nanocode_wasm_gates.wasm` (NANOCODE_SOURCE=1), seeds 1 to 3, one drill per seed and setting, 3 at a time, nanocode-ts e1ed113 (before) against e1ed113 plus the change (after), gates wasm built at SDK 33a47a989, Node 24.22.3, shared Linux VM at load 10 to 20. Every drill: 20 kills (6 at rotations), no charge twice, every turn answered, every acknowledged turn in the last request.

| seed | default carry, before / after | `--rotate-carry`, before / after | `--no-rotate-carry`, before / after |
| --- | --- | --- | --- |
| 1 | pass / pass | pass / pass | pass / pass |
| 2 | pass / pass | pass / pass | pass / pass |
| 3 | pass / pass | pass / pass | pass / pass |

Cost, `nanocode/nc.ts run --turns 1000 --gates --rotate-events 400` and one `resume`, 1 run each, interleaved, same builds: default carry: written 178.4 / 173.9 KB per turn (wchar), store 14.33 / 14.29 MB; `--no-rotate-carry`: written 182.5 / 186.5 KB per turn, store 16.55 / 17.67 MB (the rotating run now writes its snapshot chunk to each new run's stream with carry off too), resume rchar 3.23 / 6.77 MB. Turn and resume times followed the Hand's load and are not compared.

## 2026-12-04, what Vercel pays per turn (world-vercel requests) and `--no-live`

nanocode-ts 7b5dea3 (durable-harness 0.0.1-beta.6 -> 0.0.2, world-local 5.1.2 -> 5.6.2) raised the bytes nc.ts writes per turn about 14x. That is world-local's storage, not production's: durable-harness makes the same World calls with the same payloads on both, and both resolve @workflow/world-vercel 5.2.3. `nanocode/world-calls.ts`, `nc.ts run --gates` at 100 and 200 turns (per turn = the difference / 100), nanocode-ts e1ed113's source, gates module built at its SDK pin (nanocode 33a47a98), shared Linux VM, Node 24.22.3. Request body bytes in parentheses.

| world-vercel request | before: 0.0.1-beta.6 | after: 0.0.2 | after, `--no-live` |
| --- | --- | --- | --- |
| POST `/v4/runs/:id/events/hook_received` | 1.00 (428 B) | 1.00 (428 B) | 1.00 (428 B) |
| POST `.../events/step_started` | 1.00 (1,076 B) | 1.00 (1,075 B) | 1.00 (1,075 B) |
| POST `.../events/step_completed` | 1.00 (172 B) | 1.00 (172 B) | 1.00 (172 B) |
| PUT `/v2/runs/:id/streams/<run>_live` | 2.22 (617 B) | 0.93 (539 B) | 0 |
| PUT `.../streams/<run>_hints` | 0.99 (103 B) | 1.00 (105 B) | 1.00 (105 B) |
| queue send | 1.00 (148 B) | 1.00 (148 B) | 1.00 (148 B) |
| **writes per turn** | **7.21 (2,544 B)** | **5.93 (2,466 B)** | **5.00 (1,928 B)** |
| GET `/v4/runs/:id/events` (reads) | 5.01 | 5.00 | 5.00 |

The same runs on world-local: 10.8 KB written per turn (wchar) on 5.1.2, 155 KB on 5.6.2. On 5.6.2, strace puts 146 KB per turn into `world.db-wal` and 17.9 KB into `world.db` (checkpoints), about 35 WAL frames of 4 KiB per turn; per call, step_started commits about 15 frames, step_completed 7.9, hook_received 3.6, a stream chunk or queue message 3.5 to 4.3. Patching world-local's `open()` (100 turns, KB written per turn): stock 152.6, `secure_delete` off 152.3, `auto_vacuum` NONE 143.0, `page_size` 1024 65.3 (store 1.39 -> 1.03 MB), 512 48.0 (0.89 MB). So nanocode-ts keeps world-local 5.6.2; the page cost is world-local's to change.

`--no-live` (nanocode-ts 2c08bd2, `live: false`), `nc.ts run --gates`, world-local 5.6.2, durable-harness 0.0.2, nanocode-ts e1ed113 plus that change, same module; 100 turns interleaved 3 + 3, 1,000 turns 1 + 1:

| | default | `--no-live` |
| --- | --- | --- |
| written per turn, 100 turns | 161.6 / 162.8 / 159.9 KB | 129.7 / 129.7 / 129.7 KB |
| store, 100 turns | 1.42 MB | 1.31 MB |
| written per turn, 1,000 turns | 173.8 KB | 139.5 KB |
| store, 1,000 turns | 12.90 MB | 11.90 MB |
| world events per turn | 4.06 (100) / 4.01 (1,000) | same |

Turn times and CPU are not compared: the Hand ran at load 15 to 21 with other lanes' builds. Crash drill `nanocode/kill.ts --no-live` (20 SIGKILLs over 40 turns, same build) seeds 1, 2 and 3: no charge run twice, every turn answered, every acknowledged turn in the last request (8, 13 and 3 cut charges reported as unknown outcomes).

## 2026-12-04, rotation carry crash drill, nanocode-ts daef971 (durable-harness 0.0.2, world-local 5.6.2)

`nanocode/kill.ts --rotate-events 40 --harness-log` with and without `--rotate-carry` (nanocode-ts `gateLog.rotate.carry`), seeds 1 to 3, 10 drills per seed and setting, 3 at a time, on one build: nanocode-ts 1ec3ec3 plus daef971's change (a rotated run carries its snapshot in its own `<runId>_sqlcarry` stream), gates wasm from release wasm-66ce0ec5, Node 24.22.3, shared Linux VM at load 9 to 15.

| seed | carry on | carry off |
| --- | --- | --- |
| 1 | 9 pass, 1 watchdog | 10 pass |
| 2 | 10 pass | 10 pass |
| 3 | 10 pass | 10 pass |

Every passing drill charged no turn twice, answered every turn and kept every acknowledged turn in the last request. The one watchdog stop is not the session's: the first child was SIGKILLed while world-local 5.6.2 wrote `world/version.txt` (`initDataDir` writes it in place with `writeFile`), which left it empty, so every later `world.start()` threw `Invalid version file content: ""`, durable-harness logged `the World did not start` and re-enqueued no session, and turn 1 was never driven (no rotation had happened). A child now waits for a non-empty `version.txt` before it reports ready, so the drill's kills start after the World's first start; seeds 1 (both settings) and 2 (carry on) pass with it.

The stops nanocode-ts f3a7bcb recorded (seed 1 once and seed 2 twice with `--rotate-carry`, on world-local 5.1.2 with the kill.ts before #96) are the torn step completion #96 handles. Rerun on that stack (nanocode-ts e60586f, durable-harness 0.0.1-beta.6, world-local 5.1.2, the pre-#96 kill.ts): 3 watchdog stops in 13 drills, 2 with `--rotate-carry` (seeds 2 and 3) and 1 without (seed 2). In each, the newest run's `tool.charge` step held world-local's terminal lock (`.locks/steps/<run>-<step>.terminal`) with its record still `running` and no `step_completed` event: the SIGKILL landed after the lock and before the record write. durable-harness's recovery listed the step and wrote `step_failed`, which world-local refused (`Cannot modify step in terminal state`) and durable-harness swallowed, so the effect stayed `running` and the old drill never counted the child settled. The turn itself was answered (the model got the charge's unknown outcome), and each of the 3 sessions, resumed with a child that ignores such a step, answered all 40 turns with no charge twice and every acknowledged turn in the last request.

## 2026-12-03, run rotation: nanocode-ts 6daf805 (gates wasm from cc119da) vs pi-durable 1.7.0 and Oh My Pi 19.4.1

nanocode-ts 7498287 adds `gateLog.rotate` (a gate session moves to a new Workflow run once its run holds N world events; nc.ts `--rotate-events N`, competitors.sh `NC_ROTATE=N`) and 6daf805 stops each drive from keeping its runtime alive. Here N = 400 (about 95 turns per run). nc.ts's model mock now decides tool_use or answer from the request's last 64 KB instead of parsing the whole body (`CHECK_MOCK=1` checks it against a full parse: equal on 300 turns and a resume). `competitors.sh` with `PRIO=1`, every timed process under the bench lock, shared Linux VM at load 7 to 11 from other lanes (wall times run about 2x a quiet machine's), PostgreSQL 18.7 at `~/pg18` (fsync on). fx not rerun. `results/2026-12-03-vercel-rotation-6daf805.jsonl` (`_set` fin100, fin1000, fin6400; rot100 and rot1000 are the same build with and without rotation, before 6daf805).

| 100 turns, medians of 3, 3 resumes | pi-durable | **nc gates, rotate 400** | omp (Bun + Postgres) |
| --- | --- | --- | --- |
| turn p50 | 59.6 ms | **25.0 ms** | 29.1 ms |
| CPU per turn | 45.4 ms | 33.4 ms | **25.4 ms** (16.6 client + 8.8 Postgres) |
| store events per turn | 10.03 | **4.41** (2 runs) | 4.98 SQL statements |
| rows per turn | - | **1.07** | 4.99 |
| store after 100 turns | 2.22 MB | **1.04 MB** | 6.64 MB |
| bytes written per turn | 37.0 KB | **18.1 KB** | 70.9 KB WAL |
| peak RSS | 280 MB | **230 MB** | 302 MB |
| resumed turn | 477 ms | 487 ms | **402 ms** |
| resumed turn CPU | 416 ms | **364 ms** | 376 ms |
| process start to that turn done | **1,224 ms** | 1,228 ms | 2,182 ms |
| peak RSS on resume | 176 MB | **158 MB** | 279 MB |

| 1,000 turns, 1 run, 3 resumes | **nc gates, rotate 400** | omp | nc gates without rotation (93ba571, VERCEL-ROW.md) |
| --- | --- | --- | --- |
| turn p50 | **21.8 ms** | 117 ms | 71.4 ms |
| CPU per turn | **28.5 ms** | 100.7 ms (24.5 + 76.2) | 55.9 ms |
| rows per turn | **1.03** | 5.0 | 1.004 |
| store | **14.8 MB** (11 runs) | 417 MB | 8.66 MB |
| bytes written per turn | **27.1 KB** | 932 KB WAL | 14.8 KB |
| peak RSS | 375 MB | **360 MB** | 336 MB |
| resumed turn | 760 ms | **641 ms** | 4.49 s |
| resumed turn CPU | 812 ms | **511 ms** | - |
| process start to that turn done | **1,516 ms** | 2,341 ms | 6.71 s |
| peak RSS on resume | **201 MB** | 303 MB | 323 MB |

6,400 turns, nc gates rotating every 400 events (1 run, 3 resumes; 27,113 world events in 66 runs, past world-local's 25,000-event cap per run, so the unrotated session cannot get here): turn p50 43.5 ms, CPU per turn 64.0 ms, 1.03 rows per turn, 263 MB store, 81.4 KB written per turn, 1,847 MB peak RSS; resumed turn 2.15 s (2.46 s CPU), process start to that turn done 2.87 s, resume peak RSS 390 MB. pi-durable did not finish 1,000 turns before; omp at 6,400 not run.

What rotation fixed: the resume reads only the newest run (104 events at 1,000 turns), so resumed turn 10.8 -> 1.43 s and start-to-done 18.6 -> 2.90 s in the interleaved rot1000 pair. What it did not fix: a rotation copies the whole gate log into the new run (the log keeps every turn, 545 KB at 1,000 turns), so store size and bytes written per turn grow with the session (14.8 MB at 1,000 against 8.7 MB unrotated, 263 MB at 6,400); and the resumed turn still grows with history (0.49 / 0.76 / 2.15 s at 100 / 1,000 / 6,400 turns), now in the SDK's render of the whole history (about 800 ms of WebAssembly in a 1,000-turn resume profile), not in reading the log. Crash drill: `nanocode/kill.ts --rotate-events 40` (every third SIGKILL 0 to 30 ms after a new run's file appears) seeds 1, 2 and 3 and `nanocode/kill.ts` seeds 1, 2 and 3 answered every turn, charged no turn twice and kept every acknowledged turn in the last request.

## 2026-12-03, nanocode-ts 285858e (gates wasm from cc119da, SDK nanocode ed02efa) vs pi-durable 1.7.0

shared Linux VM, x86_64, 5 shared vCPUs, Node 24.22.3, world-local 5.1.2, `nc.ts --gates --wasm dist/nanocode_wasm_gates.wasm`, every process under one `flock` so no two measured processes overlapped, but other lanes' cargo builds and unlocked runs kept the load at 5 to 11, so the times below are slower than an idle box and only the interleaved pairs compare (`results/2026-12-03-vercel-lane-mem-285858e.jsonl`, `_set` names each set). Before = nanocode-ts bce3756 (release dist, SDK 61e11f9dc) in the same Hand's first set, load 2 to 3. Changes: 2215a08 (the Vercel Harness loads the workspace shell and undici only when used), 7a03334 (a gate session's turn hold rides its first SQL batch as one `nanocode.sql.held` step: 3 fewer world events per turn), 285858e (a cold gate-log resume opens the module while its early request waits for the model), and cc119da's smaller gates module (7,337,774 against 9,394,414 bytes, built by another lane).

| | Pi | nc gates before (bce3756) | nc gates now |
| --- | --- | --- | --- |
| world events per turn | 10.03 | 7.21 | **4.18** |
| `mws_gate` rows per turn | n/a | 1.05 | **1.04** |
| data directory, 100 turns | 2.22 MB | 1.145 MB | **0.889 MB** |
| bytes written per turn (wchar) | 37.2 KB | 20.3 KB | **14.9 KB** |
| peak RSS, 100 turns | 278 MB | 254 MB (Pi 281 in that set) | **205 MB** |
| turn p50, 100 turns, load 5.5 set | 46.8 ms | 50.2 ms (Pi 60.4, load 2) | **24.9 ms** |
| resume peak RSS, 7 interleaved fresh-process resumes, load 9 | 173.6 MB | 190.8 MB (Pi 175.4) | **154.3 / 156.2 MB** (two arms of the same build) |
| resume peak RSS, 3 + 3 resumes, load 5.5 and 8 sets | 160.8 / 154.2 MB | | 164.4 / 147.3 MB |
| resumed turn, load 5.5 set | **542 ms** | 852 ms (Pi 1,210) | 581 ms |
| new process to that turn done, load 5.5 set | 1,403 ms | 1,899 ms (Pi 2,923) | **1,357 ms** |
| resumed turn with a 400 ms model first byte (nct variant) | | 1,353 ms at 7a03334 | **1,192 ms** |

1,000 turns, gates now (1 run, 3 resumes, load 10 to 12): 4.02 events and 1.0 rows per turn, 8.66 MB (11.3 before), 14.5 KB written per turn, 372 MB peak (402 before), turn p50 114 ms and resumed turn 7.2 to 9.1 s at this load (74.6 ms and 4.0 to 4.6 s before on an idle Hand, so not comparable), resume peak 317 to 327 MB. Pi still does not finish 1,000 turns.

Crash drill (`nanocode/kill.ts`, gates module) after each behavior change: seeds 1, 2 and 3 at 7a03334 and again at 285858e answered every turn, charged no turn twice and kept every acknowledged turn in the last request; nanocode-ts `scripts/drill.ts` passed 7 of 7 at 285858e.

## 2026-12-03, nanocode-ts d1c2321 (SDK nanocode 961ef420f) vs pi-durable 1.7.0

shared Linux VM, x86_64, 5 shared vCPUs, Node 24.22.3, world-local 5.1.2, load 1.0 to 1.4, medians of 3 (`results/2026-12-03-vercel-head-961ef420f.jsonl`; 1,000 turns from `results/2026-12-03-vercel-86d51be91.jsonl`, SDK 86d51be91, same TypeScript).

| | Pi | nc journal (default today) | nc gates |
| --- | --- | --- | --- |
| turn p50, 100 turns | 27.1 ms | 39.7 ms | **20.4 ms** |
| turn p50, 1,000 turns | did not finish in 25 min (2.3 GB) | 147 ms | **74.6 ms** |
| world events per turn | 10.03 | 10.06 | **7.18** |
| journal rows (`mws_gate` / SQL transactions) per turn | n/a | 7.0 | **1.0** |
| data directory, 100 / 1,000 turns | 2.22 MB / – | 3.33 / 29.0 MB | **1.15 / 11.3 MB** |
| bytes written by the process per turn (wchar) | 37.1 KB | 61.3 KB | **20.5 KB** |
| fsyncs per turn (world-local renames, never fsyncs) | 0 | 0 | 0 |
| peak RSS, 100 / 1,000 turns | 278 MB / – | 285 / 513 MB | **256 / 402 MB** |
| resumed turn, new process, 100 turns | 473 ms | 611 ms | **398 ms** |
| new process to that turn done, 100 turns | 973 ms | 1,220 ms | **972 ms** |
| resumed turn, 1,000 turns | – | 6.1–9.9 s | 4.0–4.6 s |
| peak RSS on resume, 100 turns | **173 MB** | 247 MB | 195 MB |

Crash drill on the gate layout (seeds 1, 4, 5 at 86d51be91, seed 3 at 961ef420f) and the journal (seed 2): every turn answered, no charge run twice, every acknowledged turn in the next request.

## SPEC wrappers (bench.sh)

`build.sh`, `arms.txt`, `run.sh` and `warm.txt` let bench.sh run this driver without changing nc.ts, pi.ts or
workload.ts: `vercel-nc-gatelog` (nanocode-ts/vercel gate log, nc.ts --gates with nanocode_wasm_gates.wasm, up to 1,000
turns) and `vercel-pi` (durable-harness Pi on world-local, up to 100 turns: 1,000 did not finish in 25 min). build.sh
reuses the nanocode-ts checkout ts-driver/build.sh builds (same NANOCODE_TS_SHA / NANOCODE_SDK), so run ts-driver in the
same bench.sh. Guarantee process (world-local renames, never fsyncs). run.sh renames the scripts' fields to SPEC's;
resume_ms = harness ready -> resumed turn done (the whole turn), resume_warm_* = a second process; no idle, start or
in-memory arms.

`vercel-fx` (fx on world-local, up to 100 turns) and `vercel-omp-pg` (omp on Bun + Postgres at `OMP_PG_URL`, default
bench.sh's `$PGUSER@$PGHOST:$PGPORT`) are SPEC arms too; build.sh installs `fx/` and `omp/`.

## 2026-12-03, every competitor on the Vercel row (nanocode-ts 93ba571)

See [VERCEL-ROW.md](VERCEL-ROW.md) (also appended to SCOREBOARD.md): fx and Oh My Pi run on Vercel and are measured;
Allen has no store that outlives a function instance, so its column shows its local allen-sqlite-strict numbers.
`results/2026-12-03-vercel-competitors-93ba571.jsonl` (nice -10, CPU fields); earlier passes at cc119da:
`-cc119da.jsonl` (nice -10) and `-cc119da-nice0.jsonl` (nice 0, no CPU fields, wall times spread 1.5-5x by other lanes' builds).

## Migration drill (vercel-driver/migrate/)

Checks the one-time migration of journal-layout sessions to the gate log in nanocode-ts/vercel (nanocode-ts 4656a0a) and the default branch `vercel-gatelog-default` (e9b51a7).

- Sessions: `nanocode/nc.ts run` on build-bce3756 at the journal layout with 1, 100 and 1,000 turns, and `migrate/cut.ts <dir> <root> <turn> <ms>` runs `nanocode/kill.ts child --journal` and SIGKILLs it `<ms>` after the charge of `<turn>` wrote its ledger line, so the session holds a turn cut mid-way.
- `migrate/cont.ts --root <nanocode-ts> --dir <session dir> --turns N [--gates] [--charges] [--wasm <module>] [--fast --prompts N] [--linger-ms N] [--provider codex] [--hand] [--gateway]` continues a session and logs each model request with tool ids normalized (`requests.<label>.jsonl`), each drive report (`reports.<label>.jsonl`, with `migration`), and prints the migration time, the first turn, peak RSS and the base batch count. `migrate/compare.ts a b` compares two request logs message for message.
- `migrate/killmig.ts --src <session> --ref <reference dir> --root <nanocode-ts> --wasm <module> --trials N --max-ms N --prompts N [--charges] [--provider codex] [--hand] [--gateway]`: per trial, 1 to 3 SIGKILLs at random times after the child is ready (the migrating drive and the turns after it), then a clean run to 3 new turns; checks one base batch, every prompt once in the last request, every new turn answered, no charge twice, and equality with the reference; `unknown_outcomes` counts the tool results in the last request that read "outcome unknown" (a kill that lands while a tool call of a new turn runs).
- `--provider codex`, `--hand` and `--gateway` select the session kind as in `nanocode/nc.ts` (#63); `migrate/cut.ts <dir> <root> <turn> <ms> [kind flags]` passes them to `kill.ts child --journal`. With `--hand`, the requests log the hand's `exec` cells, with wall times normalized.
- `migrate/batches.ts <dir>` (with `NANOCODE_TS`) prints a session's batches, base batch and effects.

## 2026-12-04, Claude+hand clearing after the migration, nanocode-ts a9bca64

The 100-turn Claude+hand session cleared 4 fewer old tool results after the migration (60 against 64 at turn 101, below). Cause: the journal layout records its clearing as a `splice` decision whose messages read `[Old tool result content cleared]` in place of 60 results (messages 2 to 304 at turn 77), and the migration replayed it as a harness input. The gate log clears on the wire from the token counts of the results in its history, and a result that already reads the cleared text counts no tokens, so the migrated fold counted 40 of 100 results. The same splice also admits the turn 77 prompt (303 messages for 302), which is why dropping the whole splice did not make the session equal (it then lost that message). nanocode-ts a9bca64 narrows such a splice to the messages after its last cleared result.

| session (migrate, 3 turns, compare) | ee12500 | ee12500 + fix | b99cfcb (SDK f01abba33) | a9bca64 |
| --- | --- | --- | --- | --- |
| Claude+hand 100 | 0 / 6 equal (60 cleared) | 6 / 6 (64 cleared) | 0 / 6 | 6 / 6 |
| Claude+hand 1, cut1, cut2 | equal | equal | not run | equal |
| Claude 1/100/cut1/cut2, AI Gateway 1/100/cut1/cut2, Codex and Codex+hand 1/100/cut1/cut2 | equal | equal (Claude 1,000 also 6 / 6) | Codex 100: one more message (the date, below) | Claude 100/cut1/cut2 and Gateway 100/cut1 equal; Codex 100, Codex+hand 100 and cut1: one more message (the date) |

- b99cfcb and a9bca64 ran with durable-harness 0.0.1-beta.6 and world-local 5.1.2, the world the sessions were written with: world-local 5.6.2 (nanocode-ts's dev dependency since 2026-12-03) does not read runs that 5.1.2 recorded (`harness-world: ... has no inbox`).
- On 2026-12-04 the Codex and Codex+hand sessions send one more message than their references, with and without the fix: a Codex `<environment_context>` message with `current_date` 2026-12-04, as the references were recorded on 2026-12-03.
- killmig with the fix (`--keep`, then each kept trial compared message by message): 0 turns lost, 0 duplicated, 0 charges run twice and one base batch in every trial. A trial that is not equal differs only in tool results that report an uncertain outcome after a kill and were not run again: `outcome unknown`, or the hand's `dispatched operations have unknown outcomes and were not retried; the operation was not dispatched` (hand.cut1 trial 6, whose turn 8 charge has no ledger line).

| killmig (fix) | build | trials | kills that landed | equal | unequal only by uncertain outcomes | lost / dup / charged twice |
| --- | --- | --- | --- | --- | --- | --- |
| Claude+hand 100, seed 23 | ee12500 + fix | 10 | 19 | 3 | 7 (by `unknown_outcomes`) | 0 / 0 / 0 |
| Claude+hand cut1, seed 15 | ee12500 + fix | 10 | 14 | 7 | 3 (by `unknown_outcomes`) | 0 / 0 / 0 |
| Claude+hand cut2, seed 9 | ee12500 + fix | 10 | 14 | 7 | 3 (by `unknown_outcomes`) | 0 / 0 / 0 |
| Claude+hand 100, seed 23 (9 trials ran before a Hand restart) | a9bca64 | 9 | not recorded | 9 | 0 | 0 / 0 / 0 |
| Claude+hand cut1, seed 15 | a9bca64 | 10 | 13 | 5 | 5 (checked message by message) | 0 / 0 / 0 |
| Claude+hand 100, seed 31, max 4,000 ms | a9bca64 | 10 | 22 | 4 | 6 (checked message by message) | 0 / 0 / 0 |

## 2026-12-03, migration of Codex, hand, AI Gateway and cut sessions, nanocode-ts 9cb483b (SDK nanocode 6c80f5948)

Sessions written by build-bce3756 at the journal layout (`nc.ts run` and `migrate/cut.ts` with the kind flags), migrated by the drive with `gateLog` on 9cb483b, continued 3 turns, and compared with the same session continued on build-bce3756's journal layout. Module: nanocode_wasm.wasm built at 9cb483b, sha256 eba06aa5.

- Equal requests, message for message: Codex 1/100 turns and two SIGKILL-cut sessions; Codex+hand 1/100 and two cut; Claude+hand 1 and two cut; AI Gateway 1/100 and two cut; the Claude sessions of the 4656a0a drill (1/100/1,000 and two cut), whose cut ones now migrate at once. On `vercel-gatelog-default` (5f80dab, no `gateLog` option) every cut session of each kind and the 100-turn Codex and Codex+hand sessions migrate and send the same requests.
- Not equal: the 100-turn Claude+hand session clears 4 fewer old tool results after the migration than on the journal layout (60 against 64 at turn 101). Nothing else differs and no turn is lost or rerun; a native 100-turn gate hand session continued cold is equal, so the gap is the migration's.
- SIGKILL during the migrating drive and the turns after it (killmig, 1 to 3 kills per trial): 0 turns lost, 0 duplicated, 0 charges run twice, one base batch in every trial.

| killmig | trials run | kills that landed | equal | lost / dup / charged twice |
| --- | --- | --- | --- | --- |
| Codex 100 | 10 | 21 | 10 | 0 / 0 / 0 |
| Codex+hand 100 | 10 | 21 | 10 | 0 / 0 / 0 |
| AI Gateway 100 | 10 | 21 | 10 | 0 / 0 / 0 |
| Claude+hand 100 | 10 | 19 | 0 (the clearing gap above) | 0 / 0 / 0 |
| cut sessions, every kind (Codex, Codex+hand, Claude+hand, Gateway; cut1 and cut2) | 136 | 98 | 105 | 0 / 0 / 0 |

Every unequal cut trial that records `unknown_outcomes` reads one more "outcome unknown" tool result than the reference (2 or 3 against 1): a kill landed while a new turn's charge or hand cell ran, and the gate log reports the outcome as unknown instead of running it again.

Migration time and memory, medians of 3 under the bench lock. "Journal" continues the session on 9cb483b without `gateLog` (master 887a73d no longer opens the journal layout); "migrating" is the drive that migrates and runs a turn; "after" is the next process on the migrated session. The Claude, Gateway and Codex 100-turn rows ran on 9cb483b while other lanes loaded the Hand (load 15 to 20); the hand rows and the 1,000-turn row ran on master 887a73d (same migration code) with less load, so compare within a row.

| session | migration | resumed turn: journal / migrating / after | process start to turn done: journal / migrating / after | peak RSS: journal / migrating / after |
| --- | --- | --- | --- | --- |
| Claude 100 | 819 ms (756 to 1,180) | 2,486 / 3,140 / 1,778 ms | 5,230 / 6,247 / 4,431 ms | 224 / 222 / 213 MB |
| AI Gateway 100 | 845 ms (641 to 1,015) | 2,333 / 2,386 / 1,522 ms | 5,080 / 5,838 / 3,988 ms | 226 / 228 / 228 MB |
| Codex 100 | 106 ms (96 to 192) | 1,822 / 2,225 / 1,606 ms | 3,987 / 4,584 / 5,183 ms | 232 / 236 / 225 MB |
| Claude+hand 100 | 33 ms (32 to 34) | 827 / 900 / 540 ms | 1,938 / 1,760 / 1,400 ms | 290 / 309 / 300 MB |
| Codex+hand 100 | 29 ms (26 to 30) | 799 / 865 / 509 ms | 1,701 / 1,735 / 1,387 ms | 297 / 317 / 296 MB |
| Claude 1,000 | 1,660 ms (1,412 to 1,743) | 11.8 / 11.0 / 11.6 s | 22.8 / 21.9 / 26.2 s | 502 / 529 / 486 MB |

1,000-turn Codex and hand sessions: not measured. Writing them at the journal layout on build-bce3756 did not finish: the hand session ran out of a 4 GB heap after 21 minutes, and two attempts at the Codex ones were stopped by Hand restarts.

## 2026-12-03, journal-layout migration, nanocode-ts 4656a0a (SDK nanocode ed02efa)

shared Linux VM shared with three other lanes (load 5 to 9), Node 24.22.3, world-local 5.1.2. History: 3 turns continued after the migration send the same requests as on build-bce3756's journal layout for the 1-, 100- and 1,000-turn sessions and both cut sessions (6/6, 6/6, 6/6, 11/11, 11/11; each charge once). SIGKILL drill: 100 turns 60 trials (93 kills), 1,000 turns 5 trials (10 kills), cut session 10 trials (6 kills): 0 lost or duplicated turns, 0 charges twice, 1 base batch each. Before the `places` fix in 4656a0a, 2 of 30 trials lost the first turn after the migration. A native 100-turn gate session of build-bce3756 lost no turn in 30 trials (42 kills).

| medians of 3, under the bench lock | journal resume (build-bce3756) | migrating resume | resume after migration |
| --- | --- | --- | --- |
| 100 turns: migration | – | 267 ms | – |
| 100 turns: resumed turn | 944 ms | 771 ms | 649 ms |
| 100 turns: SQL batches replayed | 100 | 100 | 4 |
| 100 turns: peak RSS | 231 MB | 231 MB | 304 MB (10 turns) |
| 1,000 turns: migration | – | 1.67 s (1.4 to 2.8 s) | – |
| 1,000 turns: resumed turn | 12.6 s | 21.2 s | 11.1 s |
| 1,000 turns: SQL replay | 1,000 batches, 460 ms | 1,000, 428 ms | 4, 33 ms |
| 1,000 turns: peak RSS | 511 MB | 495 MB | 584 MB (10 turns) |

World-local still reads every event of the run after the migration (10,019 at 1,000 turns), which sets the resumed turn at 1,000 turns; a native 1,000-turn gate session (7,028 events) resumed in 7.9 s in the same runs.


## 2026-12-03, round 2: rotation growth, world-local listing patch, 6,400 turns (nanocode-ts 887a73d / 745e5f0)

See [VERCEL-ROW.md](VERCEL-ROW.md). `nc.ts` and `kill.ts` take `--rotate-growth G` (nanocode-ts 745e5f0's `gateLog.rotate.growth`) and retry a send refused with `RunExpiredError` as well as `HookNotFoundError`; every arm reports `peak_rss_loop_mb` (VmHWM after the last turn, before the script's own state reads) beside `peak_rss_mb`. `patch-world.sh DIR` applies `patches/world-local-5.1.2-listing.patch` to `DIR/node_modules/@workflow/world-local` (5.1.2 only, idempotent). `competitors.sh` adds arms `nc2` (`NC2_TS`, `NC2_ARGS`), `nc3` (`NC3_TS`, `NC3_ARGS`) and `pi2` (`PI2`, a copy of `pi/` with the patched world-local). Results: `results/2026-12-03-vercel-round2-887a73d.jsonl`, `-887a73d-6400.jsonl`, `-9cb483b.jsonl`.
