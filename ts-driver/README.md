# ts-driver: nanocode-ts on Durable Objects (gate log) and on Vercel (durable-harness, world-local)

Workload W of [SPEC.md](../SPEC.md) through nanocode-ts, the TypeScript/wasm host of the nanocode SDK, on its two
durable backends. Every arm runs the real nanocode-ts `AgentRuntime` over the real wasm module; only the model and
the tool are mocked (in process, O(1), `common/claude-mock.mjs`: call #1 returns one `read` tool call, call #2 the
300 B answer, usage of the request's own input tokens at 4 bytes a token, and the API's 400 for a request past
claude-sonnet-4-6's 200,000-token window, so the agent auto-compacts as it does against the API; `common/workload.mjs` ports `filler()` byte for byte).

    ./build.sh                                     # clones + builds nanocode-ts (pins.env) and the SDK, bundles the DO
    ./run.sh --arm ts-do-gatelog --mode run --turns 1000 --work /pg/ndb/work/x
    python3 matrix.py --out ../results/lanes/ts.jsonl   # the full matrix (arms x modes x 1,100,1000,6400, 3 repeats)

## Arms

| arm | backend | layout | guarantee | what it is |
|---|---|---|---|---|
| ts-do-gatelog | do | gatelog | strict | A SQLite-backed Durable Object on local workerd (npm `workerd`, real DO SQLite on disk via `localDisk`). nanocode-ts `AgentRuntime` with `gate_log: true` (the Minimum Write Set gate log, one `mws_gate` row per turn), `gate_snapshots: true` (disposing via `/idle` so the gate log keeps a fold snapshot for the next cold open, matching nanocode-ts's App idle alarm), `HostOptions.resume: true` (single-read cold resume), `code_mode: false`, `nanocode_wasm_gates.wasm`. One HTTP request per turn reaches the object. Strict: the DO output gate holds every response until the writes before it are durable. |
| ts-do-mem | memory | gatelog | none | The same object and loop with its SQLite files on tmpfs (`/dev/shm`). workerd's `inMemory` storage has no SQL API, so this is the closest in-memory equivalent: no block device, fsync is a no-op. Overhead = ts-do-gatelog minus this. |
| ts-vercel-journal | vercel | journal | process | nanocode-ts's Vercel host (`nanocode-ts/vercel` `Harness.create`) as a durable-harness kernel `Harness`, driven in process by `durableAgent` on the Workflow SDK's local World (`@workflow/world-local`, the World durable-harness uses outside Vercel with no configuration; data dir on the NVMe). Every SQL write of the SDK's store and turn log is journaled as `nanocode.sql` step batches in the run's event log; `durability: "strict"` on both the harness and the kernel (a turn is acknowledged after its batch is committed to the World). world-local writes each event with writeFile + rename and no fsync (see the fsync counts), so the guarantee is process, not strict. |
| ts-vercel-mem | memory | journal | none | The same agent with world-local's data dir on tmpfs. Overhead = ts-vercel-journal minus this. |

Gate sessions on Vercel rotate to a new Workflow run every `Harness.defaultRotateEvents` (400) world events, as the
shipped Vercel App does (`src/vercel/App.ts`). Before 12-04 the arms ran unrotated and stopped at 1,000 turns: one
run holds at most 25,000 events (`@workflow/world` `DEFAULT_MAX_EVENTS_PER_RUN`) and W writes about 4 per turn
(25,606 at 6,400). `TS_VERCEL_ROTATE_EVENTS=0` (ts-vercel-gatelog) or `--rotate-events 0` (vercel-driver nc.ts)
measures the unrotated run.

Hangs: a request workerd has not answered in `TS_DO_CALL_TIMEOUT_MS` (120 s) fails with workerd's CPU over the next
second (spinning or blocked) and its log tail, and a run retries once from a new store and workerd (`hang_retried`,
`hang_report` in its row). workerd that does not report its http socket in `TS_DO_START_TIMEOUT_MS` (60 s) is a hang
too: it is killed and fails with each thread's wait channel. Retained heap: `HeapProfiler.collectGarbage` waits until the isolate next has work, so the
driver sends `/stats` every 100 ms until it answers (before 12-04 it never answered on the Worker arms or N<=5).

Vercel host policy used (both Vercel arms): `lingerMs: 2000` and a 1 GiB `Journal.replicas` pool, as the
nanocode-ts vercel lane measured them (DECISIONS.md, 2026-12-01); without `lingerMs` every turn is a new drive that
replays the session's whole SQL journal. `workspace: false`, `webSearch: false`, `subagents: false`, `codeMode: false`
so the model sees exactly one tool, `read` (a durable-harness `HostTool`, `replay: "safe"`).

## Modes and fields

All SPEC field names. Per-run counts are totals over the invocation (open included); `*_per_turn` fields divide the
loop's delta by N.

- run: `turn_ms_*` = driver wall per turn (the whole turn, mock model included). DO: `write_bytes` = `wchar` = workerd
  /proc wchar (SPEC), `block_write_bytes` = workerd /proc write_bytes; `rows_written`/`rows_read` = cursor
  rowsWritten/rowsRead (the DO billing units), `bound_bytes` = bytes bound into write statements (`do/meter.mjs`),
  `peak_rss_mb` = workerd VmHWM, `server_peak_mb` = that minus an idle workerd's RSS, `isolate_peak_mib` = max over turns
  of V8 used heap (inspector Runtime.getHeapUsage after each turn, outside the timed turn) + the wasm memory.
  Vercel: `write_bytes`/`wchar` from the node process's /proc/self/io (start of session to World close),
  `world_events`, `sql_batches`, `sql_transactions` from the run's log; `peak_rss_mb` = VmHWM.
- resume (one line): cold = new workerd / new node process after the orchestrator's drop_caches. DO: `resume_ms` = /open
  sent to the first model request of turn N+1; `main_to_ready_ms` = workerd exec to /open answered; `resume_from_exec_ms`
  = exec to first model request; warm = after `ctx.abort()` in the same workerd (`resume_warm_*`); `resume_read_bytes` =
  bytes of every value the cursors return in open + first turn (an extra untimed counted reopen), `resume_rchar` /
  `resume_block_read_bytes` = workerd /proc io across the cold open + first turn, `resume_rows_read` = cursor rowsRead.
  Vercel: `resume_ms` = `sessions.send` of turn N+1 to its first model request (the drive reads the run's log, replays
  the SQL journal, opens the runtime); `main_to_ready_ms` = process start to World + agent ready; warm = the next turn
  after the first drive ended, in the same process (replica pool kept).
- fsync: run under `strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync` on workerd (DO) or the node process (Vercel).
- idle: K = `BENCH_IDLE_K` (1000). DO: K Durable Objects in one workerd, each with an opened runtime (its own wasm
  instance), no turns. Vercel: K sessions in one process, each after one turn whose drive ended.
- start: DO: workerd exec to the first session's /open answered on a new store. Vercel: node start to a new session
  started. `exec_to_ready_ms` from `BENCH_T0_NS` when the orchestrator sets it.

## Fold snapshots on a Durable Object (ts-do-gatelog-snap, nanocode-ts 5d518b3, SDK 331f931d8)

ts-do-gatelog-snap is ts-do-gatelog with `gate_snapshots: true`, and after its turns the session goes idle: `/idle`
disposes the runtime, as nanocode-ts's Cloudflare App does on its idle alarm (`GATE_SNAPSHOT_IDLE_MS`, nanocode-ts
377287a), so the gate log keeps a fold snapshot. resume mode also goes idle after the cold and the warm reopen, so each
reopen finds a snapshot at the tip. Workload W, local workerd on the shared Linux VM (5 vCPU), median of 3 (cold resume of
every repeat in brackets); the page cache was not dropped.

| turns | arm | cold resume ms | warm resume ms | rows read on resume | rows written per turn | isolate peak MiB (run) | idle snapshot |
|---|---|---|---|---|---|---|---|
| 1,000 | ts-do-gatelog | 222.7 (212, 223, 227) | 109.9 | 1,033 | 1.016 | 19.6 | - |
| 1,000 | ts-do-gatelog-snap | 144.5 (148, 138, 145) | 40.0 | 36 | 1.016 | 20.0 | 1 row, 68.9 KB, 48.8 ms |
| 3,200 | ts-do-gatelog | 465.1 (467, 465, 430) | 320.3 | 3,233 | 1.005 | 30.4 | - |
| 3,200 | ts-do-gatelog-snap | 222.2 (244, 222, 213) | 98.6 | 36 | 1.005 | 31.7 | 1 row, 208.5 KB, 116.2 ms |
| 6,400 | ts-do-gatelog | 748.4 (742, 748, 765) | 563.6 | 6,433 | 1.003 | 52.7 | - |
| 6,400 | ts-do-gatelog-snap | 309.1 (315, 309, 295) | 152.9 | 36 | 1.003 | 56.6 | 1 row, 408.9 KB, 221.6 ms |

Before SDK 331f931d8 the cold resume of ts-do-gatelog-snap still read every gate (1,036 rows at 1K): its first request
is rendered through `SqlGates::reader`, which read no snapshot. Cold resume still grows with the session (145 to 309
ms): the snapshot holds every message, and restoring the fold and the live gates from it is linear in them. The run's
isolate peak is 2-3 MiB higher with snapshots on (wasm memory 31.3-31.9 vs 28.5-30.2 MiB at 6.4K), not explained yet.

## Durable Object write breakdown (nanocode-ts b56eeac, SDK c1b90d997)

ts-do-gatelog, workload W, local workerd 1.20261120.1 on the shared Linux VM. Per turn over the loop. The split comes
from `strace -f -y` on workerd: every pwrite64 to the object's SQLite files, with WAL frames decoded from their 24 B
headers (page number, commit marker).

| turns | rows written | write statements | bound B | stored B (disk after close) | wchar B | block write B |
|---|---|---|---|---|---|---|
| 1,000 | 1.016 | 1,004 | 431 | 504 | 5,941 | 9,589 |
| 6,400 | 1.003 | 6,404 | 433 | 464 | 5,926 | 9,564 |

Every warm turn is one `INSERT INTO mws_gate` (`id INTEGER PRIMARY KEY`, no secondary index), so a warm turn writes
exactly 1 row. The extra 4 statements and 16 rows are the open. The facts are 481 B a turn (raw payload). Where the
wchar goes, per turn:

| part | 1,000 turns | 6,400 turns |
|---|---|---|
| WAL frame of the turn's leaf page (1 frame of 24 + 4,096 B per commit) | 4,120 | 4,120 |
| B-tree growth: about every 9th turn starts a new leaf and also rewrites its parent interior page and page 1 (database size) | 977 | 930 |
| checkpoint copying WAL pages into the database file | 516 | 479 |
| not storage (eventfd and HTTP socket writes) | 328 | 397 |

Frames per commit: 1 in 888 of 1,002 commits and 3 in 110 at 1K, and 1 in 5,688 of 6,402 and 3 in 706 at 6.4K (a
handful of 4-7 frame commits are the open). Nothing else writes during the loop: no index rows, fold snapshots or
retire rewrites. block write B is about twice the WAL bytes because each 4,120 B frame straddles two 4 KiB file
blocks.

The floor is one 4,120 B frame per durable commit, 8.6x the facts. A Durable Object can't move it: `PRAGMA page_size`,
`journal_mode`, `wal_autocheckpoint` and `cache_size` all return SQLITE_AUTH (page_size stays 4,096), and VACUUM runs
only outside a transaction. The growth frames are the cost of allocating a page (a free list would rewrite page 1 and a
trunk page instead), and workerd runs the checkpoint, not the object. Cloudflare bills a SQLite-backed object by rows
written, rows read and stored GB-month, not by bytes written: here that is 1 row per warm turn and 464 B stored per turn
(0.96x the facts).

## Results (results/lanes/ts.jsonl)

Box: m4-metal-small (FRA), AMD EPYC 4245P 6-core, 12 vCPUs, 46 GB, Ubuntu 24.04, kernel 6.8.0-151, governor
powersave (f4-metal-small FRA2 was out of stock). nanocode-ts f2ed3e1 + nanocode SDK 86d51be9 (its pin; nanocode master
a731c4569 is one turnlog revert ahead, no gate-log change), workerd 1.20261120.1, durable-harness 0.0.1-beta.6,
world-local 5.1.2, Node 24.23.0 (results/lanes/ts-pins.json). `python3 matrix.py`, medians of 3 [min-max], counts
from repeat 1; overhead = arm minus its own mem arm. ts-vercel-* stop at 1,000 turns (DNF at 6,400: the turn grows
with the session, 122 ms at 1K, and a 6,400-turn run would take over an hour).

| arm | N | turn ms mean | overhead ms/turn | written/turn | rows w/turn | fsyncs | disk after close | peak RSS MB | isolate MiB | resume cold ms | resume warm ms | read on resume |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ts-do-mem | 1 | 66.61 [66.06-67.08] | - | 50015 B | 16.000 | - | 49152 | 135 [134-136] | 3.7 [3.7-3.8] | - | - | - |
| ts-do-mem | 100 | 4.39 [4.35-4.41] | - | 5965 B | 1.150 | - | 98304 | 165 [165-165] | 7.9 [7.8-8.0] | - | - | - |
| ts-do-mem | 1000 | 10.35 [10.35-10.40] | - | 6076 B | 1.015 | - | 557056 | 241 [236-246] | 25.5 [24.8-25.9] | - | - | - |
| ts-do-mem | 6400 | 63.61 [63.51-64.95] | - | 6159 B | 1.002 | - | 3334144 | 459 [453-461] | 133.8 [132.3-142.6] | - | - | - |
| ts-do-gatelog | 1 | 63.24 [62.80-64.15] | -3.36 | 50015 B | 16.000 | 20 | 49152 | 135 [135-136] | 3.7 [3.7-3.8] | 23.6 [23.4-23.9] | 3.9 [3.6-4.1] | 13174 |
| ts-do-gatelog | 100 | 4.52 [4.43-4.55] | 0.13 | 5965 B | 1.150 | 119 | 98304 | 165 [165-165] | 7.8 [7.8-8.0] | 28.1 [28.0-28.2] | 6.3 [6.3-6.4] | 56151 |
| ts-do-gatelog | 1000 | 10.53 [10.48-10.58] | 0.18 | 6076 B | 1.015 | 1022 | 557056 | 238 [236-240] | 25.5 [25.5-26.5] | 51.4 [50.2-53.3] | 25.5 [24.0-26.4] | 456600 |
| ts-do-gatelog | 6400 | 63.47 [63.29-63.48] | -0.14 | 6159 B | 1.002 | 6443 | 3334144 | 457 [446-461] | 142.2 [130.2-143.1] | 154.0 [153.7-156.2] | 125.2 [123.1-125.9] | 2896119 |
| ts-vercel-mem | 1 | 150.56 [148.10-152.16] | - | 0 B | - | - | 100990 | 194 [185-207] | - | - | - | - |
| ts-vercel-mem | 100 | 29.46 [29.09-30.07] | - | 0 B | - | - | 4931882 | 380 [329-386] | - | - | - | - |
| ts-vercel-mem | 1000 | 140.79 [140.66-141.10] | - | 0 B | - | - | 45155892 | 709 [708-709] | - | - | - | - |
| ts-vercel-journal | 1 | 151.27 [150.35-159.49] | 0.72 | 749568 B | - | 0 | 101103 | 201 [197-202] | - | 163.8 [162.2-167.2] | 8.6 [8.5-8.7] | 32399360 |
| ts-vercel-journal | 100 | 31.24 [30.77-31.27] | 1.78 | 503235 B | - | 0 | 4889439 | 343 [342-373] | - | 616.0 [611.5-625.7] | 19.7 [19.3-20.0] | 48025600 |
| ts-vercel-journal | 1000 | 121.46 [121.04-122.22] | -19.33 | 495948 B | - | 0 | 45639944 | 709 [683-765] | - | 16991.7 [16987.0-17077.7] | 116.8 [108.8-119.1] | 186347520 |

| arm | idle KiB/session (K=1000) | start main_to_ready ms | exec_to_ready ms |
|---|---|---|---|
| ts-do-mem | 1441 [1440-1444] | 54.4 [54.2-56.6] | 83.3 [82.3-83.3] |
| ts-do-gatelog | 1442 [1441-1443] | 57.8 [55.9-59.1] | 84.1 [81.7-87.1] |
| ts-vercel-mem | 7663 [7648-7669] | 222.5 [220.1-224.6] | 225.1 [221.7-226.1] |
| ts-vercel-journal | 7679 [7675-7684] | 224.9 [222.2-225.5] | 227.7 [224.3-228.2] |

Workload W never compacts, so the model request carries the whole history: the DO turn grows from 4.5 ms at 100 turns to
63 ms at 6,400 in both DO arms alike (the cost is the session, not the store). The gate log's durability costs
0.1-0.2 ms per turn: one row (1.002-1.015 rows/turn), ~6.1 KB of workerd writes and one fsync per turn.

## Published DO headline at head (reference DO harness)

Cross-check against a standalone Durable Object harness (same box; `results/lanes/ts-repro-scope-bench.jsonl`).

| metric (resume arm) | published (nanocode-ts 3b49030, f4-metal-small) | head f2ed3e1, this box |
|---|---|---|
| turn ms, 1K | 3.53 | 3.34 [3.34-3.37] |
| turn ms, 6.4K | 5.3 (headline) | 3.10 [3.08-3.11] |
| rows written / turn | 1.02 | 1.035 (1K), 1.022 (6.4K) |
| workerd wchar / turn | 8.1 KB | 8.3 KB (1K), 9.1 KB (6.4K) |
| disk at 1K | 1.45 MB | 1.45 MB (1,454,080 B) |
| cold open | 4.8 ms | 4.1 ms (1K), 5.3 ms (6.4K) |
| cold first request | 17.7 ms | 15.1 ms (1K), 17.0 ms (6.4K) |
| cold first turn | 96.8 ms | 82.7 ms (1K), 85.1 ms (6.4K) |
| warm first turn | 19.4 ms | 19.8 ms (1K), 20.8 ms (6.4K) |
| cold resume (W, no compaction, 6.4K, this matrix) | 149 ms | 154.0 ms [153.7-156.2] |

pi-durable 1.7.0 in the same runs: 5.47 ms/turn, 148.5 rows and 567 KB written per turn, 5.9 MB disk at 1K, cold first
request 26.4 ms. Head matches the published storage numbers exactly (rows, disk) and is faster on time; the box differs
(EPYC 4245P at up to 5.5 GHz against f4-metal-small) and f2ed3e1 skips the replay SQL read on a resumed cold open
(after 3b49030), which fits the lower cold first turn. The 149 ms cold resume matches W's 6,400-turn resume, not the
compacted shape. The published 8.1 KB/turn is ~3% under 1K here and 12% under 6.4K: wchar includes WAL checkpoints,
which grow with the database.

## Deviations from SPEC

- ts-do-mem / ts-vercel-mem keep the same store code in RAM (tmpfs) instead of "no store": the DO and the Vercel host
  have no store-less mode. The overhead they give is the cost of disk durability, not of the store's CPU.
- DO `write_bytes` is workerd's wchar (as SPEC says), measured until just before SIGTERM; bytes written during workerd's
  shutdown are not in it (a dead process has no /proc io). `disk_bytes_after_close` is after the exit.
- The Vercel arms are not a gate log: nanocode-ts's Vercel host has no `gate_log` option at f2ed3e1; it journals the
  SDK's RowStore/SessionLog SQL as World step batches. The arm is named ts-vercel-journal (layout journal) for that reason.
- Each resume invocation appends 3 turns (cold, warm, counted for DO; cold, warm for Vercel) to the copy it is given.
- Vercel `resume_read_bytes` is the process's block read_bytes (the run's world-local event files); DO's is the cursor value bytes (SPEC).
- matrix.py drops caches itself before each cold resume, without warm.txt's read-back (bench.sh does that), so the DO
  cold read bytes there also hold workerd's binary pages (resume_block_read_bytes); resume_read_bytes is the store's.
