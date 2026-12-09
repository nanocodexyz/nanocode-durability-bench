# allen-driver

Driver for [National-Compute/allen](https://github.com/National-Compute/allen) (Rust) on the SPEC interface.

- `build.sh`: clones Allen into `$BENCH_SRC/allen` at `ALLEN_SHA` (pins.env, default `main` head), links it at
  `../.src/allen` (outside this crate, so Allen's crates keep their own workspace), builds with the toolchain Allen's
  rust-toolchain.toml pins, also builds Allen's own `tools/allen-bench`, writes `pins-allen-driver.json`.
- `run.sh --arm A --mode run|resume|fsync|idle|start --turns N --work DIR`: one JSON line. fsync = run mode under
  `strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync`.
- `warm.txt`: the executable bench.sh reads back in after dropping caches for a cold resume.
- `extra.sh OUTDIR`: Allen's own `allen-bench --scenario all --json` as a side file (`<results>/allen-driver/allen-bench.json`).

## How it drives Allen

Workload W through `SessionRuntime::serve_session` (Allen's interactive production actor loop, one command channel):
each turn is a `Submit` of the SPEC prompt (200 B, `filler()` byte for byte) -> O(1) in-process mock model call #1
returning one `read` tool call -> the read tool returns the SPEC 1,200 B text after `StaticPolicyGate` verifies its
permit -> mock call #2 returns the SPEC 300 B answer. Usage reports `input_tokens = ceil(request_bytes / 4)` using the
incremental Anthropic Messages wire byte size of `CompletionRequest`, with `CompactionConfig` set to a 200,000-token
context window (auto-compacting at Allen's default 80% threshold via `DeterministicCompactionSummarizer`) and refusing
requests past 200,000 tokens with `ProviderErrorKind::ContextLengthExceeded` (HTTP 400). A turn ends when its command
settles and `RunCompleted` reports 2 model turns; the run checks no tool errors and expected model request count.

## Arms

| arm | store | guarantee |
|---|---|---|
| allen-mem | `InMemoryStore` | none |
| allen-sqlite-strict | `SqliteAgentStore::connect_and_migrate(SqliteStoreConfig::try_new(path))`, its defaults: WAL, synchronous=FULL, foreign_keys=ON, busy_timeout 5 s, bundled SQLite via sqlx, one actor connection, `BEGIN IMMEDIATE` per `commit_step` | strict |

Not built, because Allen at head (76b955c) has no way to do it without changing Allen:
- allen-sqlite-process: `SqliteStoreConfig` exposes only the path and journal mode; `connect_and_migrate` always sets
  `synchronous = FULL`.
- allen-pg-strict: Allen has no Postgres store (crates: allen-store, allen-store-sqlite only).

## Modes

- `run`: fresh store in `--work`, create session, lease, `OpenAndConfigure`, N turns, `Close` (finishes the run),
  drop the store and wait for the `-wal` file to go (checkpoint on last-connection close). `write_bytes`/`wchar` are
  /proc/self/io deltas over the whole run including store open, migrations and close; `disk_bytes_after_close` sums
  the db, -wal, -shm and -journal files.
- `resume`: cold = open store, lease (new run), start `serve_session` (loads the branch, run spend, crash recovery),
  submit turn N+1; `resume_ms` = store open start -> the mock's first model request; read bytes, rchar and rows read
  over open + that whole turn. Then `Close`, drop everything and do it again in the same process (warm, turn N+2).
- `idle`: one warm-up session, then K (`BENCH_IDLE_K`, 1000) sessions created, leased and opened on the arm's store,
  each with its own lease and serve_session actor on one shared SessionRuntime (gate, tools, model and sink built once); (VmRSS after - before) / K.
- `start`: fresh store, first session opened and ready for a prompt; `main_to_ready_ms` from `main`,
  `exec_to_ready_ms` from run.sh's `BENCH_T0_NS` just before exec.

- `read_only` (not a SPEC mode, run by hand: `run.sh --arm allen-sqlite-strict --mode read_only --turns N --work
  <a run's dir>`): a viewer's open through Allen's public API: `connect_and_migrate`, `acquire_session_lease`
  (`BENCH_NO_LEASE=1` skips it) and `load_branch`, no turn; reports read/write bytes, fsyncs and whether the store
  files stayed byte-identical (sha256 before and after, evicted from the page cache after hashing).

## Counters and deviations

- fsyncs: `fsync` mode reports strace's count (`fsyncs`); every run line also carries `fsyncs_inproc`, counted by
  `fsync`/`fdatasync` symbols defined in the executable (they take precedence over libc's for SQLite's VFS and std)
  before making the real syscall.

- `rows_written`, `statements`, `resume_rows_read`: an SQLite auto-extension (`sqlite3_auto_extension`) installs a
  `sqlite3_trace_v2` hook on every connection the process opens, Allen's own included, without changing Allen.
  rows_written = `sqlite3_total_changes64` summed over connections (INSERT/UPDATE/DELETE rows, migrations included);
  statements = top-level `SQLITE_TRACE_STMT` events; rows read = `SQLITE_TRACE_ROW` events. The hook costs an atomic
  add per event.
- `bound_bytes` and `server_peak_mb` are not measured (no server; SQLite gives no bound-size hook).
- `peak_rss_mb` is VmHWM of the driver process.
- The tokio runtime is multi-threaded (Allen's default deployment shape).
