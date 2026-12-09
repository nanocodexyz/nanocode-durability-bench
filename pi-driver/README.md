# pi-driver: pi-durable on workload W

Drives [@earendil-works/pi-durable](https://www.npmjs.com/package/@earendil-works/pi-durable) (with pi-ai, chord and
pi-schema of the same version, 1.7.0 in `package.json`) through workload W of [../SPEC.md](../SPEC.md): one session, turns
`t = 0..N-1`, each a 200 B prompt (`prompt(t)`, request id `turn-t`) -> mock model call #1 returns one `read` tool call
-> the real pi-durable tool returns 1,200 B -> mock model call #2 returns the 300 B answer. Text comes from `w.mjs`, a
byte-for-byte port of `filler()` in nanocode-driver/src/main.rs.

The mock is a pi-ai provider registered with `createProvider` (`pi-common.mjs`): in-process with a per-message byte
cache. It emits start / one delta / end / done events, reports request-sized input tokens (`ceil(request_bytes / 4)`),
and refuses requests past the model's 200,000-token context window with a pi-ai overflow error (`stopReason: "error"`,
`"prompt is too long: ..."`). pi-durable's default auto-compaction runs against that 200,000-token window, and the mock
answers compaction summarization requests with the 600 B summary. Each turn is `root.submit(...)` then
`submission.wait()`; the driver checks the turn settled `done` with 2 normal model requests (compaction calls are
counted separately).

## Arms

| arm | store | guarantee | evidence |
|---|---|---|---|
| pi-mem | `MemoryStorage` in Node | none | baseline for the Node arms |
| pi-sqlite-process | `SqliteStorage` over `openNodeSqliteDatabase` (node:sqlite): its defaults, WAL + `synchronous=NORMAL`, autocheckpoint 1,000 pages | process | WAL NORMAL fsyncs only at checkpoints (strace: ~0.7 fsync/turn at N=20) |
| pi-sqlite-strict | same + `PRAGMA synchronous = FULL` | strict | every commit fsyncs the WAL (strace: 12.8 fsyncs/turn: pi commits ~12 transactions per turn) |
| pi-jsonl-process | `openNodeJsonlStorage` (pi-durable's JSONL directory store), default `fsync: false` | process | strace: 0 fsyncs |
| pi-jsonl-strict | same with `fsync: true` (flush sidecars, then the main marker) | strict | strace: fsync per commit |
| pi-do-mem | `MemoryStorage` inside a Durable Object on local workerd | none | baseline for pi-do (same HTTP request per turn) |
| pi-do | `openDurableObjectSqliteStorage(ctx.storage)` on local workerd with on-disk Durable Object SQLite (`durableObjectStorage = localDisk`) | strict | the Durable Object output gate holds each turn's response until its writes are durable |

pi-durable 1.7.0 and chord have no Postgres storage (chord's stores: sqlite, jsonl, indexeddb, memory, Durable Object),
so there is no pi-pg arm.

## Files

- `drive.mjs`: Node arms. `do-run.mjs`: Durable Object arms (bundles `do-object.mjs` with rolldown, writes a workerd
  config, spawns workerd, one HTTP request per turn), using a local workerd Durable Object harness. `do-meter.mjs`
  is a SQLite cursor meter (rows read/written are the cursors' `rowsRead`/`rowsWritten`, the Durable Object billing
  units). `pi-common.mjs`: mock provider, read tool and harness options shared by both. `w.mjs`: workload text and
  /proc helpers. `fsync.mjs`: merges a run line with `strace -c` counts. `matrix.py`: runs the js lane's whole matrix
  (pi-driver, fx-driver, omp-driver) on one box into results/lanes/js.jsonl.
- `build.sh`, `arms.txt`, `run.sh` as SPEC.md's driver interface.

## Measurement

- run: `write_bytes`/`wchar` are this process's /proc/self/io deltas from before the store opens to after
  `harness.close()` (which closes the SQLite connection and checkpoints the WAL into the database). `rows_written` =
  SQLite `total_changes()` on the connection; `statements`, `write_statements`, `bound_bytes` (bytes bound into
  INSERT/UPDATE/DELETE) and `transactions` count calls through chord's node:sqlite executor. `disk_bytes_after_close`
  = the store directory. `peak_rss_mb` = VmHWM.
- resume: cold = this fresh process opens the store, `harness.resume()`, submits turn N; `resume_ms` = store open to the
  mock's first model request of turn N; read bytes over that window; `resume_rows_read` counts rows the executor's
  get/all returned. Warm = a second `Harness.open` on a new connection in the same process, turn N+1.
- idle: one harness on a fresh store, K conversations created with `harness.createConversation` and held;
  (RSS after - RSS before) / K after GC.
- start: process start to the root conversation ready (`main_to_ready_ms`, module loading included) and
  `exec_to_ready_ms` from run.sh's `BENCH_T0_NS`.
- fsync: run mode under `strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync`; for pi-do `-f` follows workerd.

## Deviations (Durable Object arms)

- `write_bytes` = workerd's wchar over the run (SPEC); `block_write_bytes` = workerd's /proc write_bytes before
  shutdown. `peak_rss_mb` = workerd VmHWM (the process that runs pi), `server_peak_mb` = that minus an idle workerd's
  VmHWM, `client_peak_rss_mb` = the Node driver.
- resume: workerd is spawned fresh; `resume_ms` = the `/open` request to the object's first model request (signalled to
  the driver by an HTTP probe the output gate releases), `main_to_ready_ms` from driver start, and
  `workerd_spawn_to_first_request_ms`. Warm = after `ctx.abort()` evicts the object. `resume_read_bytes` = bytes of
  every value the cursors return (SPEC), counted in a third, untimed reopen (counting costs CPU), so cold and warm report
  the same value; `resume_rchar`/`resume_block_read_bytes` are workerd's /proc deltas over the cold window.
- idle: one Durable Object per session (K objects, each with its harness and root conversation open) in one workerd;
  idle_kib_per_session from workerd RSS.
- Turn time is wall time at the driver (inside workerd, `Date.now()` does not advance during CPU work), so it includes
  one local HTTP round trip per turn; pi-do-mem carries the same round trip, so overhead = pi-do - pi-do-mem.
