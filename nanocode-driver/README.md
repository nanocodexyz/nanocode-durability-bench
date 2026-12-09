# nanocode driver

Workload W (SPEC.md) over nanocode's real Claude agent loop, one arm per store. Built against nanocode master head
(build.sh, NC_SHA in the top-level pins.env; the lane results were measured at a731c4569, master head on 2026-12-03, one commit after
86d51be91: a turnlog revert that does not touch the gate log).

    ./build.sh                                   # clones nanocode at NC_SHA under $BENCH_SRC, builds with --profile dist, writes $BENCH_OUT/pins-nanocode.json
    ./run.sh --arm A --mode M --turns N --work DIR   # one JSON line (SPEC.md fields)
    ./run.sh --mode gc                           # drop the ndb_nc_* Postgres databases runs left for resume
    python3 matrix.py --out ../results/lanes/nc.jsonl   # this lane's own matrix (bench.sh runs every driver)
    python3 summarize.py ../results/lanes/nc.jsonl      # the tables below

## How it works

- The driver allocates through nanocode_sys::alloc::Heap, the global allocator nanocode's own binaries ship with
  (bin/nanocode/src/main.rs), when the checkout has it, so its peak RSS is the shipped allocator's. Every JSON line names
  it in "allocator" ("nanocode-heap", or "system" for glibc on older checkouts), and pins-nanocode.json records it.
  Numbers measured before this change used glibc: at 6,400 turns on nc-gatelog-sqlite-strict, nanocode 18a9bd82a's run
  peak is 50.4 MB on glibc and 59.0 MB on the Heap, and its resume peak is 80.1 MB and 80.5 MB.
- One loop for every arm: Claude::builder (model claude-sonnet-4-6, 200,000-token window) with an in-process
  HttpTransport mock (canned SSE, a read tool_use then the 300 B answer, usage of the request's own bytes / 4, and the
  API's 400 past the window), the read tool returning the fixed 1,200 B output, the 200 B prompt from filler(). Every
  turn checks the final message, and run mode checks 2 model requests and 1 tool call per turn plus nanocode's own
  auto-compactions (3 in 1,000 W turns, at turns 319, 637 and 955), which the mock answers with the 600 B summary.
- Gate log arms run the facts-only Claude session nanocode ships for its gate log: GateFacts over SqlGates
  (zstd level LEVEL_MIN, seen window 64 turns, thinking kept for the session; the nc-gatelog-sqlite arms use the
  shipped GATELOG_V1 dictionary, as the CLI writes gates.sqlite from nanocode 55e490baf on, and so do the Postgres
  arms), DurableSession over
  GateStateStore, and nanocode_agent::GateLog as the turn intake (submit, start, finish per turn), exactly as
  the reference Postgres head-to-head harness drives the published Postgres arm.
- The in-memory arm nc-mem runs the same facts-only session (GateFacts, DurableSession, GateLog intake, same policy and
  dictionary) over nanocode_gatelog::MemoryGates, so it writes nothing outside the process: overhead = arm minus
  nc-mem. Until this change nc-mem was Claude::builder().build() with no session store, a different loop that keeps the
  whole wire in memory; it went from 0.356 ms/turn at N = 1,000 to 0.845 at N = 6,400, slower than every durable arm, so
  the N = 6,400 overhead had no floor. The session nc-mem runs 0.499 and 0.512 (EPYC 4484PX,
  results/2026-12-07-nanocode-6cfe6add9-bisect-ts-wasm-swap-floor).
- The gate log SQLite arms run on nanocode_store_sqlite::Sqlite (the native host the CLI and nc-lite
  open as their only session store since nanocode 449d403ec: one connection on its own worker thread, WAL, its own pragmas, binary rows,
  so SqlGates' RAW statements), wrapped in the same counter as Postgres. build.sh copies nanocode's .cargo/config.toml
  [env] into the driver's build, so bundled SQLite gets the flags nanocode builds it with (LIBSQLITE3_FLAGS).
  The driver builds against nanocode from f017f2199 on (nanocode-store-sqlite); measure an older nanocode with the
  driver at c484736. The local gate file (nc-gatelog-file-strict) and JSONL journal (nc-jsonl) arms are gone: nanocode
  deleted their writers (449d403ec, 49f16044d); measure them with the driver at 243c09e and an older nanocode.
  The block-aligned gate file arms (nc-gatelog-block-strict, -strict-nosnap, -process) are gone too: nanocode
  deleted nanocode-store-block (f720f3a50) and native stays on SQLite; measure them with the driver at bdad283 and
  nanocode 18a9bd82a.
- The Postgres host is nanocode_store_sql::PgSql (binary bytea path, pool of 2) wrapped in a counter, as h2h.

## Arms

| arm | store | layout | guarantee |
|---|---|---|---|
| nc-mem | GateFacts over MemoryGates, in process | memory | none |
| nc-gatelog-sqlite-strict | SqlGates::sole on native SQLite, synchronous FULL | gatelog | strict |
| nc-gatelog-sqlite-process | SqlGates::sole on native SQLite, synchronous NORMAL | gatelog | process |
| nc-gatelog-pg-strict | SqlGates::log on Postgres 18 (127.0.0.1:5544), synchronous_commit on | gatelog_log | strict |
| nc-gatelog-pg-process | SqlGates::log on Postgres 18, synchronous_commit off | gatelog_log | process |

Layout choice: SqlGates::log (the append-only gatelog_log layout) runs only on Postgres. On SQLite the arm uses
SqlGates::sole, the layout nanocode-ts's Durable Object host opens (src/wasm/gates.rs, sole_writer: one owner per
store, plain INSERT per gate); SqlGates::open (fenced, multi-writer) is the other SQLite layout and is not measured.
The plain-file gate logs the driver once measured (nc-gatelog-file-strict, then the nc-gatelog-block arms) were
writers nanocode has since deleted. The A/B arms (-nosnap, -nodict, -plain) and nc-rowstore-legacy are gone: every
backend runs one arm, the store as nanocode ships it; measure them with the driver at edf0861.

## What each field is

- run: turn_ms_mean/p50/p99 over the loop; write_bytes = /proc/self/io write_bytes from before the store opens to after
  it closes (SQLite: the connection is closed, which checkpoints the WAL); rows_written = SQLite total_changes() from
  after the session opens to after it flushes (gate log arms read it through the host with SELECT total_changes()); statements and bound_bytes = statements and bound parameter bytes in write calls;
  disk_bytes_after_close = store files; peak_rss_mb = VmHWM.
  Postgres (run.py, bench.py's method): fresh database per run, CHECKPOINT and 1.2 s settle before, write_bytes =
  pg_current_wal_lsn delta (cluster-wide WAL; the client's own write_bytes is client_write_bytes), rows_written =
  n_tup_ins+upd+del from pg_stat_user_tables, fsyncs = pg_stat_io fsyncs delta (wal_fsyncs: object wal),
  server_peak_mb = peak summed RssAnon of the database's backends (50 ms samples), disk = pg_total_relation_size.
- resume: one line with cold and warm. Cold = a new process on a cp -a copy of the run's directory after
  drop_caches: resume_ms is from before the store opens (SQLite/JSONL: opening the file is inside the clock;
  Postgres: the client connects before the clock, as h2h resume.py) to the first model request of turn N+1;
  main_to_ready_ms from main(), exec_to_ready_ms from BENCH_T0_NS. resume_read_bytes / resume_rchar are /proc/self/io
  across open + first request (block reads include paging in the driver binary itself, about 11 MB after drop_caches,
  the same for every arm; rchar is the store's own reads); resume_rows_read = SQL rows returned. Warm = a second open
  in the same process (resume_warm_ms, resume_warm_read_bytes, resume_warm_rchar). Each resume runs and checks the
  resumed turns N and N+1. Postgres: run.py clones the run's database (CREATE DATABASE ... TEMPLATE ... STRATEGY
  FILE_COPY), drops the OS caches again, resumes the clone and drops it; resume_read_bytes = column bytes returned to
  the client (client process io in client_resume_read_bytes).
- fsync: the run mode under strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync (Postgres: server pg_stat_io).
- idle: K = BENCH_IDLE_K (1,000) fresh sessions held open over one store in one process, each with its own Agent and
  (gate log arms) GateLog; idle_kib_per_session = (VmRSS after K - VmRSS after the first) / K.
- Shared per process (run, idle and start modes), as production hosts do (agent-host gate_sessions, Runtime::gates,
  ClaudeHarness) and as the Allen driver shares one SessionRuntime (#24): one ClaudeClient (cloned per session), the
  read tool's ToolDefinition (built once, its schema an Arc), and on gate log arms one SqlGates, one
  GateFacts and one SharedStore over its GateStateStore (the first session opens it, the rest use
  DurableSession::open_shared). resume mode keeps a fresh stack per open, so its cold and warm reopens are unchanged.
  Before this (before this change), idle built a SqlGates, GateFacts, GateStateStore, SharedStore, client and json! schema per
  session: on nanocode 9caacd503 (EPYC 9555 Hand, medians of 7) that driver change alone moves nc-gatelog-sqlite-process
  idle from 24.8 to 17.8 KiB/session and nc-mem from 14.7 to 11.8, with no nanocode change: compare idle
  rows across the change only with that in mind (Allen 76b955c on the same Hand: allen-sqlite-strict 14.4, allen-mem 15.7).
- start: process exec (BENCH_T0_NS, set by run.py immediately before it spawns the driver) to the first session ready
  (exec_to_ready_ms), and main() to ready (main_to_ready_ms), on a new store.

## Deviations from SPEC.md

- layout "memory" for nc-mem (SPEC lists no layout for the in-memory arm).
- jsonl reports no rows_written / statements (no SQL); Postgres reports no SQLite-style rows_written from the client,
  only the server's.
- resume_read_bytes on Postgres is client column bytes (as SPEC says), so it is not comparable with the block reads of
  the file arms; both are in each line.
- Repeats: see Results.
- No nc-gatelog-file arm: nanocode has no gate log on plain files at this head.
- Gate log arms resume through GateLog::open (the replay read), as h2h does; the single-read path (GateLog::open_resumed
  with GateFactLog::task_resumed and claude spliced_session, 62515c173 / 86d51be91) is wired only in nanocode-ts's
  Durable Object host, and no native host API uses it at this head, so it is not measured here.

## Native SQLite write amplification (nanocode 18a9bd82a)

nc-gatelog-sqlite-strict, workload W, one driver binary, median of 3. Device B/turn is /proc/self/io write_bytes.
WAL pages/fdatasync is the number of distinct 4 KiB file pages each fdatasync of the WAL flushes, and synced
pages/turn counts every synced page including checkpoints, both from strace -y pwrite64 offsets.

| turns | host | device B/turn | WAL pages/fdatasync | synced pages/turn | fdatasyncs/turn | resume ms | run / resume peak MB |
|---|---|---|---|---|---|---|---|
| 1,000 | shared Linux VM (fdatasync ~2 µs: no media flush) | 6,582 | 1.458 | 1.607 | 1.004 | 18.9 | 19.1 / 24.6 |
| 3,200 | shared Linux VM | 6,580 | 1.457 | 1.607 | 1.002 | 65.7 | 29.3 / 44.2 |
| 6,400 | shared Linux VM | 6,585 | 1.457 | 1.608 | 1.002 | 140.3 | 42.6 / 70.8 |
| 1,000 | bare metal (m4-metal-small, Samsung NVMe, write-through cache) | 6,582 | - | - | 1.002 | 14.5 | 20.1 / 24.7 |
| 3,200 | bare metal | 6,580 | - | - | 1.002 | 43.6 | 30.3 / 45.2 |
| 6,400 | bare metal | 6,585 | - | - | 1.002 | 91.6 | 43.4 / 77.8 |

On bare metal an append plus fdatasync takes 65.9 µs for 1,608 B and 59.8 µs for 4,096 B, and strict turns take
0.537-0.583 ms against 0.487-0.496 ms for nc-gatelog-sqlite-process: the fdatasync costs 0.04-0.1 ms a turn, and the
extra half page is device wear and bandwidth, not latency.

Why 1.46 pages: each turn commits one gate row in one transaction, and a steady-state commit writes 3 WAL frames
(536 B each at page_size 512): the new leaf (a 350-450 B gate fills a 512 B page), its parent interior page, and page 1,
whose database-size field changes on every commit that grows the file. The fdatasync flushes the WAL's 4 KiB tail page
plus what spills past it. Measured and rejected: page_size 1024/2048/4096 (+6%, +20%, +48% device bytes);
checkpointing every 1,000 or 16,000 frames or only at close (within 1%: a checkpoint writes the database's own pages,
about 600 B a turn); preallocating free pages (page 1's freelist count and a trunk page change instead: 3.27 to 4.26
frames per commit); psow=0 sector alignment (SQLite then rewrites every page sharing a sector: 14.5 KB a turn).

## Results (results/lanes/nc.jsonl)

nanocode a731c4569 (master head 2026-12-03; build.sh with NC_SHA=master), rustc 1.97.1, rusqlite 0.38 (bundled SQLite),
PostgreSQL 18.7 (durability WAL settings: data checksums, wal_level logical, lz4 WAL compression,
1 GB shared_buffers, xfs on its own NVMe). One f4-metal-small (FRA2, baremetal-epyc-24): AMD EPYC 4484PX
12-core, 24 vCPUs, 93 GB, Ubuntu 24.04, kernel 6.8.0-151, governor powersave (default power settings).

Repeats: N = 1, 100 and 1,000 have 3 timed repeats (medians, [min-max]); N = 6,400 has 1. A box lives 2 hours and the
member's box quota was full, so no second box could take repeats 2-3 at 6,400 turns (about 25 minutes per repeat
without compaction). Counts (bytes, rows, fsyncs, disk) are from repeat 1. Cold resumes here include paging in the
11 MB driver binary after drop_caches (about 25-30 ms, the same for every arm: see N = 1); bench.sh reads warm.txt back
before each cold resume, so its numbers will not include it. server peak MB reads 0.0 at N = 1 because the run ends
before the 50 ms sampler finds the backend.

### N = 1 turns

| arm | guarantee | ms/turn | overhead ms/turn | written B/turn | rows/turn | fsyncs/turn | disk after close | peak RSS MB | server peak MB | resume cold ms | resume warm ms | read on resume |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nc-mem | none | 0.54 [0.53-0.75] | - | 0 | - | 0.00 | 0.00 MB | 13.6 [13.4-13.7] | - | - | - | - |
| nc-gatelog-sqlite-strict | strict | 1.52 [1.44-1.57] | 0.99 [0.90-1.04] | 163,840 | 2.00 | 13.00 | 0.03 MB | 17.0 [16.9-17.0] | - | 32.2 [31.9-33.5] | 0.7 [0.6-0.8] | 11,600 KB (rchar 37 KB) |
| nc-gatelog-sqlite-process | process | 1.24 [1.04-2.06] | 0.70 [0.50-1.53] | 147,456 | 2.00 | 8.00 | 0.03 MB | 17.0 [17.0-17.3] | - | 31.9 [31.4-32.3] | 0.7 [0.7-0.7] | 11,600 KB (rchar 37 KB) |
| nc-gatelog-pg-strict | strict | 2.25 [2.00-2.35] | 1.72 [1.47-1.81] | 210,584 | 4.00 | 3.00 | 0.17 MB | 15.9 [15.7-15.9] | 0.0 [0.0-0.0] | 41.7 [41.5-42.2] | 1.2 [1.0-1.2] | 6 KB (rchar 0 KB) |
| nc-gatelog-pg-process | process | 2.09 [1.74-2.28] | 1.56 [1.20-1.74] | 209,928 | 4.00 | 3.00 | 0.17 MB | 15.8 [15.7-15.8] | 0.0 [0.0-0.0] | 42.1 [41.8-42.3] | 1.1 [1.1-1.5] | 6 KB (rchar 0 KB) |
| nc-rowstore-legacy | process | 1.29 [1.26-1.47] | 0.76 [0.72-0.93] | 237,568 | 6.00 | 8.00 | 0.04 MB | 16.3 [16.3-16.7] | - | 30.6 [30.4-30.7] | 0.8 [0.7-0.9] | 11,014 KB (rchar 70 KB) |

### N = 100 turns

| arm | guarantee | ms/turn | overhead ms/turn | written B/turn | rows/turn | fsyncs/turn | disk after close | peak RSS MB | server peak MB | resume cold ms | resume warm ms | read on resume |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nc-mem | none | 0.44 [0.42-0.45] | - | 0 | - | 0.00 | 0.00 MB | 14.7 [14.7-14.8] | - | - | - | - |
| nc-gatelog-sqlite-strict | strict | 1.41 [1.36-1.42] | 0.97 [0.92-0.98] | 11,305 | 1.01 | 1.12 | 0.09 MB | 19.5 [19.5-19.6] | - | 37.3 [35.8-38.2] | 4.1 [4.1-4.6] | 11,653 KB (rchar 91 KB) |
| nc-gatelog-sqlite-process | process | 1.31 [1.24-1.34] | 0.87 [0.80-0.90] | 7,086 | 1.01 | 0.08 | 0.09 MB | 19.6 [19.3-19.7] | - | 37.8 [36.5-37.8] | 4.1 [4.1-4.2] | 11,653 KB (rchar 91 KB) |
| nc-gatelog-pg-strict | strict | 1.48 [1.47-1.50] | 1.03 [1.03-1.06] | 2,753 | 1.03 | 1.03 | 0.25 MB | 18.3 [18.1-18.4] | 5.4 [5.4-5.4] | 47.0 [46.9-47.7] | 5.1 [4.5-6.2] | 52 KB (rchar 0 KB) |
| nc-gatelog-pg-process | process | 1.42 [1.41-1.43] | 0.98 [0.96-0.99] | 2,762 | 1.03 | 0.04 | 0.25 MB | 18.2 [18.2-18.4] | 5.4 [5.4-5.4] | 47.2 [46.0-47.3] | 4.5 [4.5-4.6] | 52 KB (rchar 0 KB) |
| nc-rowstore-legacy | process | 1.17 [1.13-1.19] | 0.73 [0.69-0.75] | 101,458 | 4.31 | 0.14 | 0.66 MB | 18.5 [18.3-18.9] | - | 38.6 [38.4-38.9] | 5.5 [4.7-5.7] | 11,629 KB (rchar 1,764 KB) |

### N = 1,000 turns

| arm | guarantee | ms/turn | overhead ms/turn | written B/turn | rows/turn | fsyncs/turn | disk after close | peak RSS MB | server peak MB | resume cold ms | resume warm ms | read on resume |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nc-mem | none | 2.24 [2.19-2.27] | - | 0 | - | 0.00 | 0.00 MB | 25.0 [24.7-25.6] | - | - | - | - |
| nc-gatelog-sqlite-strict | strict | 6.79 [6.79-6.82] | 4.55 [4.55-4.58] | 9,912 | 1.00 | 1.01 | 0.54 MB | 37.6 [37.6-38.5] | - | 75.9 [75.4-79.1] | 38.5 [35.8-43.2] | 12,112 KB (rchar 549 KB) |
| nc-gatelog-sqlite-process | process | 6.67 [6.65-6.74] | 4.43 [4.41-4.50] | 5,816 | 1.00 | 0.01 | 0.54 MB | 37.8 [37.6-38.3] | - | 81.4 [74.0-81.5] | 39.1 [34.7-39.3] | 12,112 KB (rchar 549 KB) |
| nc-gatelog-pg-strict | strict | 6.90 [6.87-6.91] | 4.67 [4.63-4.67] | 947 | 1.00 | 1.00 | 0.77 MB | 36.2 [36.1-36.3] | 5.4 [5.4-5.4] | 85.1 [85.0-85.3] | 36.4 [35.5-36.5] | 489 KB (rchar 0 KB) |
| nc-gatelog-pg-process | process | 6.82 [6.79-6.83] | 4.58 [4.55-4.59] | 938 | 1.00 | 0.04 | 0.77 MB | 36.7 [36.3-36.7] | 5.4 [5.4-5.4] | 84.3 [84.1-89.8] | 36.5 [36.2-41.5] | 488 KB (rchar 0 KB) |
| nc-rowstore-legacy | process | 4.30 [4.30-4.30] | 2.06 [2.06-2.06] | 115,126 | 4.36 | 0.08 | 7.60 MB | 28.4 [28.0-28.9] | - | 128.4 [127.0-130.9] | 49.5 [46.2-52.9] | 18,571 KB (rchar 12,848 KB) |

### N = 6,400 turns

| arm | guarantee | ms/turn | overhead ms/turn | written B/turn | rows/turn | fsyncs/turn | disk after close | peak RSS MB | server peak MB | resume cold ms | resume warm ms | read on resume |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nc-mem | none | 18.68 | - | 0 | - | 0.00 | 0.00 MB | 94.0 | - | - | - | - |
| nc-gatelog-sqlite-strict | strict | 52.88 | 34.20 | 9,981 | 1.00 | 1.01 | 3.32 MB | 157.4 | - | 342.6 | 283.6 | 14,889 KB (rchar 3,335 KB) |
| nc-gatelog-sqlite-process | process | 52.57 | 33.89 | 5,956 | 1.00 | 0.01 | 3.32 MB | 159.5 | - | 344.1 | 288.2 | 14,905 KB (rchar 3,335 KB) |
| nc-gatelog-pg-strict | strict | 53.35 | 34.67 | 768 | 1.00 | 1.00 | 3.90 MB | 156.3 | 5.4 | 346.0 | 286.8 | 3,137 KB (rchar 0 KB) |
| nc-gatelog-pg-process | process | 53.43 | 34.75 | 782 | 1.00 | 0.27 | 3.90 MB | 157.3 | 5.4 | 344.7 | 291.5 | 3,140 KB (rchar 0 KB) |
| nc-rowstore-legacy | process | 25.28 | 6.60 | 165,471 | 4.39 | 0.11 | 52.30 MB | 84.6 | - | 904.3 | 650.2 | 63,283 KB (rchar 106,981 KB) |

### Idle and start (N-independent)

| arm | idle KiB/session (K=1000) | main_to_ready ms | exec_to_ready ms |
|---|---|---|---|
| nc-mem | 22.5 [22.5-22.5] | 0.50 [0.38-0.68] | 1.45 [1.36-1.85] |
| nc-gatelog-sqlite-strict | 52.3 [52.3-52.3] | 2.65 [2.50-3.36] | 3.67 [3.36-4.48] |
| nc-gatelog-sqlite-process | 52.3 [52.3-52.3] | 2.25 [2.02-2.58] | 3.42 [3.15-3.69] |
| nc-gatelog-pg-strict | 52.0 [52.0-52.0] | 10.45 [10.40-10.86] | 11.61 [11.55-12.06] |
| nc-gatelog-pg-process | 52.0 [52.0-52.0] | 10.62 [10.45-11.11] | 11.73 [11.38-12.38] |
| nc-rowstore-legacy | 37.7 [37.7-37.7] | 2.26 [2.16-2.38] | 3.29 [3.23-3.50] |

### What it says

- Writes: the gate log writes one row and (strict) one fsync per turn on both backends: 1.00 rows/turn at 1,000 and
  6,400 turns, 0.77-0.95 KB WAL/turn on Postgres and 6-10 KB/turn on SQLite (whole 4 KB WAL pages), against 49-96 KB
  for JSONL (4 fsyncs/turn) and 115-165 KB and 4.4 rows/turn for the legacy RowStore. Disk after 6,400 turns: 3.3 MB
  (SQLite), 3.9 MB (Postgres) vs 507 MB (JSONL) and 52 MB (RowStore). Resume reads 0.5 MB at 1,000 turns and 3.1-3.3 MB
  at 6,400, vs 34 / 515 MB for JSONL and 13 / 107 MB for RowStore.
- CPU and memory: on W, which never compacts, the gate log arms cost more per turn than JSONL and RowStore, and the
  gap grows with the session: overhead 1.0 ms/turn at 100 turns, 4.4-4.7 at 1,000 and 34 at 6,400 (JSONL / RowStore
  2.1-2.2 and 6.5-6.6); warm resume 36-39 ms at 1,000 and 284-292 ms at 6,400; peak RSS 157 MB at 6,400 vs 85-94 MB.
  Backends do not matter (SQLite FULL, NORMAL and Postgres on/off are within 1%), so the cost is in the gate writer /
  facts-only session over a long live context, not in the store. the standalone h2h client shows the same without
  compaction (results/lanes/nc-h2h-compact-crosscheck.txt: 5.7 ms/turn overhead and a 54 ms warm resume at 1,000
  turns, against 1.1 ms and 4.0 ms with compaction every 100). Not profiled here.
- Idle: 52 KiB per idle gate log session (1,000 sessions each with its own GateFacts and GateLog) vs 22.5 for a
  session without a store, 37.7 RowStore, 74.6 JSONL. Start: 3.4-3.7 ms exec to ready on SQLite, 11.6 ms on Postgres
  (connect, pool warm-up and migration probe on a fresh database), 1.5 ms in memory.

## Published Postgres headline at head (reference h2h harness)

Reference h2h Postgres harness (built against nanocode a731c4569), bench.py --points 1000,6400
--guarantees process,strict --arms nc-mem,log and resume.py --points 1000,6400 --repeats 3 --arms log, compaction
every 100 turns (h2h's own workload, not W), same box. Raw lines: results/lanes/nc-h2h-pg-bench.jsonl and
nc-h2h-pg-resume.jsonl. bench.py finished run 1 and part of run 2: in run 2 the 6,400-turn process-guarantee client hung
for 13 minutes (client asleep, its backend idle in ClientRead after a COMMIT) and was killed, so 1,000 turns have 2 runs
and 6,400 turns 2 (strict) and 1 (process).

| | published (f86121b29, m4-metal-large) | head a731c4569, f4-metal-small, strict | process |
|---|---|---|---|
| rows / turn (1,000 turns) | 1.02 | 1.023 | 1.023 |
| WAL / turn (1,000) | 1.77 KB | 1.77-1.78 KB | 1.77 KB |
| WAL / turn (6,400) | 1.61 KB (1427105db) | 1.64-1.65 KB | 1.65 KB |
| overhead / turn (1,000) | 5.4 ms default power, 1.36 ms C2 idle off | 1.06-1.07 ms | 1.00-1.04 ms |
| overhead / turn (6,400) | | 0.84 ms | 0.79 ms |
| fsyncs / turn (1,000) | | 1.012 | 0.011 |
| resume cold (1,000), open to first request | 9.9 ms | 7.4 ms (warm 4.2) | 7.4 ms (warm 4.4) |
| resume bytes read (1,000) | 89 KB | 82 KB | 85 KB |
| resume cold (6,400) | | 7.8 ms, 91 KB | 7.7 ms, 94 KB |
| disk at rest (1,000 / 6,400) | 1.70 / 10.31 MB (1427105db) | 1.70 / 10.31 MB | |

The counts match (rows, WAL, disk). The time gap is the machine: the published 5.4 ms was measured at default power
settings on m4-metal-large, where its own note says idle-state wakeups dominate (1.36 ms with C2 idle off); on this
EPYC 4484PX at its default powersave governor the same harness measures 1.0-1.1 ms. Cold resume is 7.4 ms against
9.9 ms on the faster CPU; bytes read differ by under 10% (82-94 KB against 89 KB). The lane's own W numbers are far
from this headline because W never compacts (see What it says).
