# nanocode durability bench

One workload, one machine class, one command: [SPEC.md](SPEC.md) is the source of truth (workload W, guarantees,
modes, JSON-line fields, driver interface). [SCOREBOARD.md](SCOREBOARD.md) is the latest scoreboard.

## Run it

On a fresh bare-metal Ubuntu 24.04 machine (reference: AMD EPYC 4484PX, 12-core / 24 vCPUs, NVMe) with this repo checked out:

```
./bench.sh                       # setup.sh, every driver's build.sh, full matrix, results/<date>-<shas>/, SCOREBOARD.md
./bench.sh --drivers nanocode-driver,allen-driver --turns 1,100 --repeats 1 \
           --base results/<last full run>/results.jsonl    # partial rerun laid over a full run on the same box
```

Options: `--drivers a,b`, `--turns 1,100,1000,6400`, `--repeats 3`, `--modes run,resume,fsync,idle,start`,
`--timeout 900` (seconds per cell), `--repeat-offset K` (label repeats K+1.., for an extra repeat in a later
invocation), `--no-setup`, `--no-build`, `--out DIR`, `--base FILE` (repeatable).

## Pieces

- `setup.sh`: idempotent box provisioning (build tools, strace, python3, Node 24 + pnpm, Rust stable + wasm32,
  Postgres 18 on a free NVMe at /pg, 127.0.0.1:5544, role h2h, trust, standard durability WAL settings: logical, full-page writes, wal_log_hints, lz4).
  Public downloads only.
- `pins.env`: default version of every harness (`ALLEN_SHA`, `NC_SHA`, ...); `build.sh` scripts read it.
- `bench.sh`: runs setup.sh, builds every `*-driver/` that has build.sh, run.sh and arms.txt (in parallel; missing
  or failed drivers are skipped with a warning), then the matrix serially:
  - per N: `run` x repeats (arm order rotates per repeat), `resume` x repeats (each from a fresh `cp -a` of the
    repeat-1 run's work dir, after `sync; echo 3 > /proc/sys/vm/drop_caches`), `fsync` once;
  - then `idle` once and `start` x repeats per arm (N-independent; run with the smallest N);
  - per-cell timeout (default 900 s) and arms.txt `max_turns` give DNF lines; a failed cell gives a DNF line with
    its stderr tail;
  - fills `host` (lscpu model, vCPUs, kernel, governor, box, memory), `driver`, `repeat`, `wall_s`, `bench_sha`;
  - writes `results/<UTC date>-<harness-sha7...>/`: `results.jsonl`, `pins.json` (every driver's pins, toolchain,
    host, command), `logs/` (build and per-cell stderr), `<driver>/` side files from an optional `extra.sh OUTDIR`;
  - runs `scoreboard.py` into `SCOREBOARD.md` (and a copy in the results dir).
- `scoreboard.py`: a one-line headline (columns won/lost per N, strict and process), then one table per N (rows =
  arms with harness, backend, layout, guarantee; columns = overhead ms/turn, turn ms, durable log/turn, client temp/turn, rows/turn,
  DO rows written/read per turn and object requests per turn (DO/Worker arms: workerd cursor rowsWritten/rowsRead over
  the turn loop, open excluded; Worker-to-DO RPCs on the Worker arms, the one /turn fetch on the DO arms),
  fsyncs/turn, disk after close, resume cold/warm ms, read on resume, peak client RSS, peak server/isolate memory, idle
  KiB/session, cold start ms), ★ column winner among durable arms, † best within its guarantee, and per N a strict and
  a process head-to-head: nanocode's best gate-log arm (layout gatelog, gatelog_log or gatelog_file, any backend) vs the best
  competitor arm of the same guarantee. nanocode's other durable arms (JSONL journal, RowStore, Vercel journal) are
  marked *legacy* and never count as its best. "Columns nanocode loses" lists each loss per guarantee class with an
  owner: gatelog core (writer / facts-only session) when every gate-log backend loses by about the same amount or the
  column is CPU, memory or time; the Postgres or Durable Objects lane when that backend's store-side column loses;
  SQLite (native) otherwise. `FILE#allen` keeps one harness from a file; later files override earlier ones per (arm,
  mode, N); `--json` also writes the head-to-heads and losses.

- `scripts/check_regressions.py`: multi-dimensional regression gate comparing a candidate `results.jsonl` or wave
  directory against a matched-silicon baseline across `turn_ms_p50`, `turn_ms_mean`, `disk_bytes_after_close`,
  `durable_log_bytes_per_turn`, `rows_written_per_turn`, `resume_ms`, `resume_warm_ms`, `resume_read_bytes`,
  `peak_mem` (`isolate_peak_mib` / `peak_rss_mb`), and hard failures (`dnf` = 0 allowed). Exits non-zero on >10%
  regression unless explicitly waived with justification; also wired into `scoreboard.py --check-baseline`. See
  [REGRESSIONS-2026-12-05-06.md](REGRESSIONS-2026-12-05-06.md) for the Dec 5-6 regression ledger and [AGENTS.md](AGENTS.md)
  for mandatory pre-push gates.

## Conventions bench.sh relies on (in addition to SPEC.md)

- `build.sh` runs with cwd = its driver dir and env from pins.env plus `BENCH_SRC` (public clones, default
  /var/tmp/ndb/src) and `BENCH_OUT`; it writes `$BENCH_OUT/pins-<driver>.json` with at least `harness` and
  `version`.
- `run.sh` runs with cwd = its driver dir and `PGHOST=127.0.0.1 PGPORT=5544 PGUSER=h2h BENCH_IDLE_K=1000`; the last
  stdout line is the JSON object.
- `resume` prints one line: cold `resume_ms`, `main_to_ready_ms`, `resume_read_bytes`, `resume_rchar`,
  `resume_rows_read`; warm (second open in the same process) `resume_warm_ms`, `resume_warm_read_bytes`,
  `resume_warm_rchar`.
- cold resume: bench.sh drops the page cache, then reads back every file `<driver>/warm.txt` lists (globs, relative
  to the driver dir or absolute: the driver's executables, node and its node_modules), so a cold resume's read bytes
  count the store, not the program. A driver without warm.txt gets the SPEC-literal cold (program pages included).
- `fsync`: the driver counts (strace or Postgres server stats) and reports `fsyncs` for the whole run incl. close.
- `start`: `main_to_ready_ms`, plus `exec_to_ready_ms` = CLOCK_REALTIME at ready minus `BENCH_T0_NS` that run.sh
  exports right before exec; the scoreboard prefers `exec_to_ready_ms` so runtime boot (node, V8) counts.
- overhead = durable arm's `turn_ms_mean` minus that of the same driver and runtime's fastest `backend: memory` arm that is faster
  in every repeat, paired by repeat (SPEC.md), so every driver carries its own in-memory arm; a line can name its one
  baseline as `overhead_baseline`.
- Cleanup after a run (such as dropping Postgres databases kept for resume) goes in the driver's `extra.sh OUTDIR`,
  which bench.sh runs once after the matrix.

## Drivers

- `allen-driver/`: National-Compute/allen (Rust), arms allen-mem and allen-sqlite-strict.
- `nanocode-driver/`: nanocode (Rust) at NC_SHA: nc-mem, the gate-log arms on native SQLite (opened via
  `nanocode_store_sqlite::open`, matching the shipped CLI store: sole writer with fold snapshots enabled),
  Postgres, plus legacy RowStore.
- `ts-driver/`: nanocode-ts (Durable Object and Vercel arms) at NANOCODE_TS_SHA with the nanocode SDK it pins.
- `vercel-driver/`: nanocode-ts/vercel gate log and durable-harness Pi on Vercel's world-local, through SPEC wrappers
  around its own scripts (needs ts-driver in the same run).
- `pi-driver/`, `fx-driver/`, `omp-driver/`: pi-durable, libfx and Oh My Pi.

## Findings

- Device writes per turn, native strict (Synchronous FULL, fold snapshots on, 6.4K turns on loop ext4, nanocode
  18a9bd82a): the block-aligned gate file (nc-gatelog-block-strict) wrote 1.18 device blocks per turn against 2.35
  for SQLite (nc-gatelog-sqlite-strict), with resume cold about equal (137-172 ms against 129-146 ms). At 1K turns it
  was 1.216 against 5.958, at 3.2K 1.177 against 3.079. The gate file was removed so native keeps one store; 1.18
  blocks per turn is the target for cutting SQLite's per-commit WAL writes (packing a commit's WAL frames into fewer
  blocks and not rewriting page 1 each commit).

## Results

- `results/<UTC date>-<harness-sha7...>/`: one bench.sh run (see above).
- `results/lanes/<lane>.jsonl`: each lane's full matrix from its own box.
- Latest: `results/2026-12-03-allen-76b955c-nanocode-86d51be/` (full matrix, Allen + nanocode via the core lane's
  box-local adapter in its `nc-adapter/`, = `results/lanes/core.jsonl`) and `...-86d51be-2/` (run + resume at
  N <= 1000 rerun with warm.txt cold resumes); SCOREBOARD.md lays the second over the first.
- `results/2026-12-02-baseline/`, `results/2026-12-03-baseline/`: the hand-run baselines from before bench.sh (old
  run.sh and summarize.py kept beside the 2026-12-03 data), kept for history.
