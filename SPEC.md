# Durability bench spec (single source of truth)

One workload, one machine class, one command. Every driver implements exactly this; `bench.sh` runs every driver's
arms and `scoreboard.py` writes SCOREBOARD.md from the JSON lines.

## Fairness, Compaction Parity, Transport & Billing Disclosure

To prevent cross-regime comparison artifacts or unattributed harness overhead:

1. **Mandatory 200K-token auto-compaction parity (Workload W):** Every driver's mock model reports `ceil(request_bytes / 4)` input tokens against a `200,000`-token context window, returns the provider's native HTTP 400 overflow error past 200K tokens, and answers compaction requests with the canonical 600 B summary. Never compare uncompacted runs (`compactions == 0` at `N >= 1,000`) against compacted runs (`compactions > 0`); both `scoreboard.py` and `scripts/check_regressions.py` reject mixed compaction regimes by default. Every driver emits `compactions`, `model_requests`, `overflows`, and `max_input_tokens`.
2. **Transport disclosure:** Stock CLI drivers (`claude-code-driver`, `codex-driver`) communicate over real `127.0.0.1` loopback HTTP sockets. In-process SDK drivers (`nanocode-driver`, `ts-driver`, `pi-driver`, `allen-driver`) invoke their mock provider in-process (`pi-driver` also runs `JSON.stringify({ model, messages })` when `PI_SERIALIZE_BODY=1`, reported separately as `serialize_ms_mean`). `nanocode-driver` supports `BENCH_TRANSPORT=loopback` (real `127.0.0.1` HTTP/1.1 mock server using Nanocode's default HTTP client) alongside `BENCH_TRANSPORT=inproc` and records `transport` in every JSONL row.
3. **Tool execution parity & paired persistence overhead:** In Workload W, in-process drivers (`nanocode-driver`, `ts-driver`, `pi-driver`, `allen-driver`) execute an in-memory `read` tool stub, `claude-code-driver` executes Claude Code's built-in `Read` tool (`fs.readFileSync`), and `codex-driver` executes Codex's built-in `exec_command` (`cat docs/settlement-notes.txt`, spawning a subprocess per turn). Always inspect paired persistence overhead (`durable - mem`) alongside raw `turn_ms_mean` to isolate storage overhead from tool-dispatch differences.
4. **Cloud billing disclosure (`$/1M turns`):** Cloudflare Durable Object rows (`ᵃ`) model hibernated DO billing during the 10 s LLM wait (active wall-clock during `turn_ms + resume_ms` + per-request + per-row writes/reads + storage). Native, Postgres, and Vercel rows model resident container RAM across `10 s LLM wait + turn_ms + resume_ms` plus active CPU, disk storage, and write/WAL I/O.

## Workload W (matched, all harnesses)

One session, N turns, N in {1, 10, 100, 1000, 6400}. Each turn: user prompt (200 B) -> mock model call #1 returns one
`read` tool call -> read tool returns a fixed 1,200 B output -> mock model call #2 returns a 300 B answer.
~1.7 KB of uncompressed content per turn (200 + 1,200 + 300 = 1,700 B). Text comes from the `filler(seed, bytes)` word
generator in nanocode-driver/src/main.rs (words ledger, settlement, ... ; prompt seed "Turn {t}: please read the
settlement notes for batch {t} and summarize", tool seed "Settlement notes v1.", answer seed "Summary: the batch
settled on time."); JS drivers port it byte for byte.
Mocks are O(1) per new message and in-process (no network) unless the backend itself is remote (Postgres on localhost,
local workerd). Every driver's mock follows one usage rule: it reports the request's own input tokens, the request
body's bytes / 4 rounded up (an in-process mock counts the bytes of the request its provider would send, cached per
message), and it refuses a request past the model's 200,000-token window (claude-sonnet-4-6) with the provider's
context-overflow 400 (Anthropic `invalid_request_error` "prompt is too long", OpenAI `context_length_exceeded`, or the
same error from an in-process provider). Each harness is configured with that 200,000-token window and its own
auto-compaction left on, so Workloads W and T compact wherever the harness compacts against the API, the mock answers a
compaction request with the 600 B summary below, `compactions` counts them, and `output_retention_ratio` counts only the
tool outputs compaction keeps. A harness without auto-compaction fails at the window, as it would against the API.

### Compacting variant: Workload W-compact (`--workload compact`)

In production, long sessions compact periodically, bounding live context. `--workload compact` (with optional
`--compact-every K`, default `K = 200`) runs the exact same per-turn workload as W, plus triggers a real session
compaction (`Agent::compact()` / `AgentRuntime.compact()`) after every `K` completed turns strictly before the final
turn: i.e. after turn `k = K, 2K, ...` for `k < N` (0 compactions for N <= 200; 4 compactions at N = 1,000; 31
compactions at N = 6,400). At every multiple of `K` turns (200 -> 1,000 -> 6,400), the live uncompacted suffix on
cold resume is bounded to exactly `K = 200` turns, proving O(1) steady-state resume latency, resume read bytes, RSS,
and turn latency across session lifetime.

Compaction mock responses are O(1) and deterministic: when the mock sees a server-side compaction request
(`"compaction":`), it replies with a `ContentBlock::Compaction` block (`stop_reason: "compaction"`) carrying the fixed
600 B summary from `filler("Compaction summary: prior settlement batches reconciled.", 600)`; when it sees a
prompt-based compaction fallback (no `"tools":`), it replies with an `end_turn` text block carrying the same 600 B
summary. Compaction calls do not disturb normal turn round parity.

### True in-memory baselines

Each harness runs an in-memory arm (`backend: memory`, `guarantee: none`, same agent loop and layout, ZERO durable
persistence writes: `write_bytes = 0`, `rows_written = 0`, `disk_bytes_after_close = 0`):
- `nc-mem`: nanocode's facts-only gate log session over the in-process `MemoryGates` store.
- `ts-do-mem`: nanocode-ts WASM GateLog loop in workerd with a pure in-memory `GateShard` (no `ctx.storage.sql`, no
  disk/tmpfs SQLite writes).
- `ts-vercel-mem`: nanocode-ts WASM GateLog loop in Node with a pure in-memory `GateShard` (no `world-local`, no
  `Journal` serialization, no disk/tmpfs writes).
- `allen-sqlite-tmpfs`: Allen's SqliteAgentStore on tmpfs (/dev/shm). Allen's InMemoryStore costs O(N) per turn and is
  slower than its SQLite store from N = 1,000, so it is no floor there; this arm keeps SQLite's CPU cost and drops only
  the device, so Allen's overhead against it is a lower bound.
Overhead = durable `turn_ms_mean` minus an in-memory floor's, paired by repeat within one results file (repeat r of both
arms runs in the same round of one matrix; a cell from a `--base` file never pairs with one from a rerun): the median of
the paired differences, min-max over them. A floor is an in-memory arm of the same driver, harness and runtime (workerd
DO arms only against workerd floors), or the line's `overhead_baseline`, that is faster than the durable arm in every shared repeat; of
those, the one with the lowest median turn time. With no floor, overhead is left unmeasured, so it never goes negative.

## Write Amplification (`write_amp`)

Target: ~1x write amplification ("basically no write amplification, writing raw data to the extent we can").

- `semantic_payload_bytes(N, C) = 1,700 * N + 600 * C` (raw uncompressed prompt + tool output + answer + compaction
  summary bytes for `N` turns and `C` compactions).
- `raw_payload_bytes(N, C) = 4,750 + 480 * N + 350 * C` (the canonical net deduplicated + zstd-compressed gate-fact
  payload bytes for Workload W at `N` turns and `C` compactions: 4,750 B one-time session header/template + 480 B net
  per-turn gate facts + 350 B per compaction boundary).
- `write_amp = log_bytes / raw_payload_bytes`. Using a single workload-defined `raw_payload_bytes` denominator across
  all arms ensures both serialization bloat (e.g. full-state snapshots) and storage-engine amplification (e.g. 4 KB
  page/WAL/checkpoint writes) are measured honestly on the same scale. Drivers emit `raw_payload_bytes`,
  `semantic_payload_bytes`, and `write_amp`; `scoreboard.py` falls back to the formula above for historical JSONL rows.
- `written÷raw = log_bytes / (1,700 * N + 600 * C)`: durable log bytes the store wrote over the raw content of the turns (200 B prompt + 1,200 B tool output + 300 B answer per turn, 600 B summary per compaction). This is the cost lane's write-amplification column (target ~1x); `write_amp` (shown as written÷facts) keeps the compressed gate-fact denominator.

## CPU, scaling and bars

- bench.sh adds `cell_cpu_s` to every line: user+sys CPU of the cell's reaped process tree (driver, node, workerd; not the Postgres server, which is a separate daemon). scoreboard.py's CPU ms/turn = (run cell_cpu_s - median start cell_cpu_s) * 1000 / N.
- Scaling exponent k = ln(v(6400) / v(1000)) / ln(6.4) per column (0 = flat, 1 = linear).
- Bars at the largest N pass only on cap AND flatness: written÷raw <= 1.2x with written/turn k <= 0.1; resume cold <= 10 ms with k <= 0.1; memory: DO isolate peak <= 128 MiB with retained isolate memory (`isolate_retained_mib`) k <= 0.1, else peak RSS minus the driver's in-memory arm <= 20 MB growing at most max(10%, 2 MB) from 1K to 6.4K; turn: CPU ms/turn minus the in-memory arm's <= 1 ms growing at most max(10%, 0.1 ms).

## Cost per 1M turns (`$/1M turns`)

`scoreboard.py` computes a transparent cloud billing estimate per 1,000,000 turns at depth `N` from measured metrics
plus realistic production I/O timing: **10.0 s model I/O wait per turn** (2 streaming model calls) and **cold resume
every turn after a user pause** (`resume_s = resume_cold_ms / 1000`), with 1-month storage amortized per turn
(`disk_gb_1m = (disk_bytes_after_close / N) * 1e6 / 1e9`) and write volume `write_gb_1m = durable_log_bytes_per_turn * 1e6 / 1e9`:

- **Cloudflare DO hibernated / asleep-DO estimate (`backend: do`, marked `ᵃ`)**:
  - Duration: `$12.50 / 1M GB-s` wall-clock (128 MB = 0.128 GB minimum, or `max(0.128, peak_mb / 1024)`) across
    `turn_s + resume_s` only — the DO hibernates (or offloads the outbound LLM fetch to a stateless Worker, as in
    production `nanocode-ts`) during the 10.0 s model I/O wait, matching the `$1.55 / 1M turns` asleep DO cost floor
    below. (A monolithic DO staying awake across a 10.0 s outbound fetch would add `0.128 * 10.0 * $12.50 = $16.00 / 1M turns`.)
  - Requests: `$0.15 / 1M` requests (1/turn).
  - SQLite rows: `$1.00 / 1M` rows written + `$0.001 / 1M` rows read.
  - SQLite storage: `$0.20 / GB-mo` * `disk_gb_1m`.
- **Native (`sqlite`, `file`, `jsonl`, `files`)**:
  - Active compute: `$11.20 / 1M` vCPU-s across `turn_s + resume_s` (~$40/vCPU-mo).
  - RAM: `$1.25 / 1M` GB-s at `peak_rss_mb / 1024` across `10.0 + turn_s + resume_s` (~$4/GB-mo container rate).
  - Storage & I/O: `$0.10 / GB-mo` * `disk_gb_1m` + `$0.02 / GB` * `write_gb_1m`.
- **Postgres (`postgres`, `vercel-postgres`)**:
  - Active compute: `$11.20 / 1M` vCPU-s across `turn_s + resume_s`.
  - RAM: `$1.25 / 1M` GB-s at `(peak_rss_mb + server_peak_mb) / 1024` across `10.0 + turn_s + resume_s`.
  - Storage & WAL I/O: `$0.15 / GB-mo` * `disk_gb_1m` + `$0.05 / GB` * `write_gb_1m` + `$0.05 / 1M` rows written.
- **Vercel Fluid Compute + Workflow (`vercel`)**:
  - Invocations: `$0.60 / 1M`.
  - Fluid active CPU: `$35.56 / 1M` vCPU-s ($0.128/vCPU-hr) across `turn_s + resume_s`.
  - Fluid provisioned memory: `$2.944 / 1M` GB-s ($0.0106/GB-hr) at `max(0.128, peak_rss_mb / 1024)` across
    `10.0 + turn_s + resume_s`.
  - Storage & event I/O: `$0.15 / GB-mo` * `disk_gb_1m` + `$0.05 / GB` * `write_gb_1m`.

## Cloudflare 128 MB Isolate Memory Limit

Real Cloudflare Workers / Durable Objects enforce a hard **128 MiB** per-isolate memory limit (V8 heap + WebAssembly
linear memory). `ts-driver/do` measures both `isolate_peak_mib` (V8 `usedSize` + WASM linear memory) and
`isolate_total_peak_mib` (V8 `totalSize` + WASM linear memory) against `isolate_limit_mib = 128`. After the last
turn it forces a full collection through the inspector and records `heap_retained_mib` (V8 `usedSize` after it) and
`isolate_retained_mib` (that + WASM linear memory): V8 doubles its young generation as a run goes on, so the peak grows
with N even when the live heap is flat, and the memory bar's flatness reads the retained value. It also emits
`isolate_headroom_mib` and `isolate_limit_exceeded`. By default (`TS_DO_ENFORCE_128MB=1`), durable DO arms fail clearly
(`dnf: true`) when `isolate_peak_mib > 128` (pass `--allow-over-128mb` or `TS_DO_ENFORCE_128MB=0` to measure past
the limit with `isolate_limit_exceeded: true`). `scoreboard.py` flags any DO arm exceeding 128 MB with `⚠ >128M` (or
`OOM >128M` on enforced failure).

## Distance to physical floor (`vs floor`)

`scoreboard.py` renders a **Distance to physical floor** table per `N` scoring every durable arm against the
information-theoretic and OS/hardware physical floors of Workload W (1,700 B/turn raw content, 480 B/turn net zstd
gate facts):

- **Storage floor (`disk vs floor`)**: `480 B/turn` (`disk_bytes_after_close / N / 480`).
- **Write floor (`write vs floor`)**: `580 B/turn` of durable log bytes (~500-650 B/turn: 480 B zstd gate facts + ~100 B
  WAL/record framing) on every backend.
- **Rows floor (`rows vs floor`)**: `1.0 row/turn`.
- **Memory floor (`mem vs floor`)**: native/Postgres/Vercel `8.0 + 0.0017 * N` MB uncompacted (~10 MB at N=1K, ~19 MB
  at N=6.4K) and `min(8.0 + 0.0017 * N, 12.0)` MB compacted (~12 MB at N=6.4K); Cloudflare DO `8.0 + (1700 / 1048576) * N`
  MiB uncompacted (`8 MiB` reopen/first-turn base target, ~9.6 MiB at N=1K, ~18.4 MiB at N=6.4K) and
  `min(..., 12.0)` MiB compacted, with a hard `<= 128 MiB` isolate cap. Measured ratios under `1.0x` are tagged `≤1x`
  (at or under the nominal base target).
- **Cost floor (`cost vs floor`)**: Cloudflare DO `$1.55 / 1M turns` (~$1.46-$1.65 / 1M turns with DO
  asleep during the 10 s model wait); native/Postgres/Vercel computed from the billing model at the physical floors above
  with 0 ms turn/resume overhead.

## Guarantees

Every arm declares one:
- `strict`: a turn is acknowledged only after its writes are durable on power loss (fsync / synchronous_commit=on /
  SQLite FULL / DO output gate).
- `process`: survives kill -9 of the process, may lose the newest acknowledged turns on power loss (SQLite NORMAL in WAL,
  synchronous_commit=off, no fsync).
The scoreboard shows the guarantee next to every number; a column's winner is reported overall and per guarantee.

## Modes (one JSON line per invocation)

- `run`: fresh store, N turns, close. Keep the store for resume.
- `resume`: `resume_cold` = new process after `sync; echo 3 > /proc/sys/vm/drop_caches` (orchestrator drops caches;
  Postgres: new client process, server stays up; DO: new workerd), time from process start of open to the first model
  request of turn N+1 (`resume_ms`), plus `main_to_ready_ms`. `resume_warm` = second open in the same process (DO:
  after ctx.abort()). Bytes read: block-device read_bytes and rchar from /proc/self/io across open + first turn; Postgres:
  column bytes returned to the client; DO: bytes of every value cursors return.
- `fsync`: the run mode under `strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync` (Postgres: server-side
  pg_stat_io fsyncs + pg_stat_wal wal_sync for the run; workerd: strace on workerd).
- `idle`: K=1000 idle sessions held open in one process, `idle_kib_per_session` = (RSS with K - RSS with 0) / K.
- `start`: cold start, process exec to first session ready to accept a prompt (`main_to_ready_ms`), new store.

## JSON line fields (omit what an arm cannot measure; never fake a zero)

Identity: `harness` (nanocode|allen|pi-durable|fx|omp), `version` (commit SHA or npm version), `arm` (unique label,
e.g. nc-gatelog-sqlite-strict), `backend` (sqlite|file|jsonl|postgres|do|vercel|memory), `layout`
(gatelog|gatelog_log|gatelog_file|rowstore|journal|harness default name), `guarantee`
(strict|process|none), `mode`, `turns`, `workload` (`W`|`compact`), `compact_every` (when compact), `host` (filled
by bench.sh).
Durable log bytes (`log_bytes`, the scoreboard's "durable log/turn", one quantity on every arm): bench.sh traces every
run cell with lib/logbytes.bt (bpftrace on the kernel's rw_verify_area, which every write, pwrite, writev, pwritev,
io_uring and splice write passes) and records `log_write_bytes`, the bytes the cell's processes wrote to regular files
under the arm's work directory: SQLite WAL frames plus checkpoint pages, JSONL appends, gate file writes, workerd DO
storage and Vercel world-local files. Kernel page write-back is not counted (it re-counts a 4 KiB WAL tail page on every
fsync), nor are mmap stores (SQLite's -shm), nor the Durable Object code and config the DO drivers copy into bundle/
and idle-workerd/ before workerd starts. Harness side files under the work directory (logs, settings, model caches)
count: the harness writes them every run. Postgres arms add the WAL the run generated (`wal_bytes`, the
pg_current_wal_lsn delta), since the server writes outside the work directory. Client temp bytes (`tmp_write_bytes`,
"client temp/turn") are bytes written to files under the temp directory, such as deleted spill files, traced the same
way on every arm and shown, not scored. The /proc `write_bytes` the drivers report stay in results.jsonl and are no
longer a scoreboard column.

Per run: `turn_ms_mean`, `turn_ms_p50`, `turn_ms_p99`, `loop_s`, `log_write_bytes`, `log_writes`, `tmp_write_bytes`, `tmp_writes` (bench.sh tracer, run cells), `write_bytes` (block-device bytes the store caused,
/proc io write_bytes incl. close; Postgres: WAL bytes from pg_current_wal_lsn delta; DO: workerd wchar), `wchar`,
`raw_payload_bytes`, `semantic_payload_bytes`, `write_amp`, `compactions`, `compaction_ms_total`, `bound_bytes`
(bytes bound into write statements where measurable), `rows_written`, `statements`, `fsyncs`,
`disk_bytes_after_close` (store files / pg_total_relation_size), `peak_rss_mb` (client VmHWM), `server_peak_mb`
(Postgres backend private memory / workerd RSS minus idle workerd / isolate heap+wasm for DO in `isolate_peak_mib`),
`isolate_limit_mib`, `isolate_total_peak_mib`, `isolate_headroom_mib`, `isolate_limit_exceeded`,
`do_wall_ms_per_turn`, `do_rpcs_per_turn`, `worker_cpu_ms_per_turn`.
Resume: `resume_ms`, `main_to_ready_ms`, `resume_read_bytes`, `resume_rchar`, `resume_rows_read`. Idle:
`idle_kib_per_session`. Start: `main_to_ready_ms`.

## Driver interface

Each driver lives in its own directory (`nanocode-driver/`, `ts-driver/` (nanocode-ts DO + Vercel),
`allen-driver/`, `pi-driver/`, `fx-driver/`, `omp-driver/`) with:
- `build.sh`: builds against the version in `pins.env` (or an override env var such as NC_SHA), clones public sources
  under `$BENCH_SRC` (default /var/tmp/ndb/src), writes `$BENCH_OUT/pins-<driver>.json` (every SHA, version, toolchain).
  The nanocode driver uses `--profile dist` (the shipped profile: opt-level z, fat LTO, codegen-units 1, panic abort)
  so the binary matches what nanocode ships; Allen uses `--release` with its own rust-toolchain.toml.
- `arms.txt`: one line per arm: `arm harness backend layout guarantee modes(comma list) max_turns` (`max_turns` caps an
  arm that cannot finish 6,400 turns inside the cell timeout; the scoreboard shows DNF above it).
- `run.sh --arm A --mode M --turns N --work DIR [--workload W|compact] [--compact-every K]`: prints exactly one JSON
  line (fields above) to stdout, logs to stderr, exits non-zero on failure. `--work` is a fresh directory for
  run/fsync/start; for resume it is the directory a previous run left.

## Machine

Reference: one bare-metal AMD EPYC 4484PX (12-core / 24 vCPUs) box, Ubuntu 24.04, provisioned by `setup.sh` (Postgres 18 on
a free NVMe at /pg, port 5544, Node 24, Rust, strace). bench.sh records lscpu, kernel, cpufreq governor and the box
name in every line's `host`. No two timed runs overlap; arm order rotates per repeat; timings are medians of 3
(min-max kept); counts are deterministic and taken from repeat 1.

## Workload T — Heavy / Massive Parallel Tool-Calling Durability (--workload T)

Workload W (1 read tool call/turn, repeated 1,200 B output) measures baseline persistence overhead, but real coding
agents issue parallel tool bursts with large, unique, mixed-entropy outputs and side-effecting tool boundaries.

### Topology (deterministic, zero real API calls)

- **3 sequential tool rounds x 8 parallel tool calls = 24 tool calls / turn** (4 model requests / turn):
  - **Round 0** (all read-only, EffectClass::None / replay: safe):
    - 6 x 8 KiB (8,192 B) read/grep (structured_code)
    - 1 x 32 KiB (32,768 B) read (mutated_shared)
    - 1 x 128 KiB (131,072 B) grep (mixed_entropy)
  - **Round 1** (7 read-only + 1 side-effecting edit with EffectClass::External / replay: unsafe):
    - 6 x 8 KiB read/grep (structured_code)
    - 1 x 32 KiB edit (EffectClass::External, mutated_shared)
    - 1 x 128 KiB grep (mixed_entropy)
  - **Round 2** (7 read-only + 1 side-effecting bash with EffectClass::External / replay: unsafe):
    - 6 x 8 KiB read/grep (structured_code)
    - 1 x 32 KiB read (mutated_shared)
    - 1 x bash (EffectClass::External, mixed_entropy):
      - Normal turns: **128 KiB** (131,072 B)
      - Every 5th non-10th turn ((turn + 1) % 10 == 5): **512 KiB** (524,288 B) burst
      - Every 10th turn ((turn + 1) % 10 == 0): **2.4 MiB** (2,516,582 B) spike (explicitly testing Cloudflare DO SQLite 2 MiB single-value limit)
- Prompt: 200 B unique deterministic prompt; Answer: 300 B unique deterministic summary.
- Raw payload per normal turn: 639,476 B (~624.5 KiB); N = 10 = 9.17 MB (240 tool calls); N = 250 = 229.3 MB (6,000 tool calls, incl. 25 x 512 KiB bursts + 25 x 2.4 MiB spikes).

### Anti-Cheat SplitMix64 Generator (workload-t/workload_t.mjs, workload-t/wt_emit.c)

- Every output is deterministic and **unique per (turn, round, call_idx)** (zero identical repeated tool outputs; defeats whole-output hash dedup).
- **structured_code**: 256-token realistic code/diff/log vocabulary (~2.8x zstd).
- **mutated_shared**: 64 KiB shared base buffer + 4 KiB rolling per-turn edit patch (defeats whole-file dedup, tests FastCDC 16 KiB chunk dedup).
- **mixed_entropy**: 70% structured log lines + 30% incompressible SplitMix64 hex/base64 digests (~2.8x zstd).
- Each output carries explicit [wt:t=T:r=R:c=C:kind=K:bytes=B] start and [wt:end:T:R:C:TAG] end sentinels for black-box post-resume retention verification.

### Compliance, Retention & Mid-Turn Crash Recovery

- **Sweep**: N in {1, 10, 50, 100, 250} heavy turns.
- **Cloudflare DO 2 MiB SQLite limit**: DO meters enforce both `max_single_value_bytes <= 2,097,152` and whole-row `max_row_bound_bytes <= 2,097,152` (splitting multi-row `VALUES (...), (...)` inserts per row), reporting `SQLITE_TOOBIG` DNF if any single bound value or written row exceeds 2 MiB.
- **Lossless post-resume retention (`output_retention_ratio`)**: measured on the first resumed model request body after cold resume, over the tool outputs that request carries: the share of their bytes that is intact (null when it carries none), exposing harnesses that silently truncate the outputs they keep (`TruncationPolicy`). Workload T compacts every turn, so outputs of earlier turns are summarized away by design; the request's missing outputs are reported as `compacted_outputs` and `held_tool_bytes` is the bytes the carried outputs should hold. The check can't tell an output compaction summarized from one a harness spilled (`tool-results/*.txt`) or dropped, so `context_output_share` keeps the share of every output the run produced that the request carries intact, and a harness that spills shows there and in `compacted_outputs`.
- **Cold resume (`--mode resume`)**: drops OS page caches (`sync && echo 3 > /proc/sys/vm/drop_caches`) and re-reads the driver's runtime binaries listed in `<driver>/warm.txt` back into page cache before starting the resumed process, matching `nanocode-driver/run.py` so cold resume measures store replay rather than paging a 400+ MB CLI binary from disk. Every resume row records `caches_dropped` and `warm_files_read`.
- **Tool execution vs. harness overhead (`tool_exec_ms_per_turn`, `harness_ms_per_turn`)**: Claude Code (`Bash`) and Codex (`exec_command`) cannot run in-process tool callbacks and must spawn `wt_emit` via a shell (24 subprocesses/turn), whereas in-process/DO harnesses (`nanocode`, `pi-durable`, `workerd`) run deterministic callbacks in-process. Every Workload T run reports `tool_exec_mode` (`in_process` | `shell_spawn` | `wt_emit`), and non-`workerd` runs report per-turn `tool_exec_ms_per_turn` computed as the sum of **merged interval unions** of `[start, end]` tool spans per `(turn, round)` (so overlapping parallel calls count once and inter-call harness persistence gaps are never attributed to tool execution) plus `harness_ms_per_turn = max(0, turn_ms_mean - tool_exec_ms_per_turn)`. All spawned arms (`claude-code-jsonl`, `codex-jsonl`, and the `run_matched_spawn` controls on `nc-gatelog-sqlite-strict` and `pi-sqlite-strict` at N=10, 100, 250) measure `tool_exec_ms_per_turn` and `tool_parallelism_max` from the exact same `WT_TIMING_LOG` boundary inside `wt_emit` (`nanocode` and `pi` matched controls also report outer `bash -c` `tool_spawn_wall_ms_per_turn`), and `claude-code-driver` excludes CLI startup before `system/init` from Turn 0 so `turn_ms_mean` matches Codex post-ready turn timing. Cloudflare `workerd` arms (`ts-do-*`, `pi-do`) omit `tool_exec_ms_per_turn` / `harness_ms_per_turn` because `workerd` freezes `performance.now()` during synchronous JS execution and only advances it at I/O boundaries.
- **Mid-tool-batch crash/resume (`--mode crash`)**: hard kill/evict (`SIGKILL` / `ctx.abort`) after Round 1 of 3 completes on turn 2 (post-`edit` `EffectClass::External` call), cold resume, inspect pending turns (`pending_turns_on_reopen`), complete turn 2 from durable pending state ONLY (never resubmitting turn 2 if pending == 0), then run turn 3. Every driver uses the same `evaluateCrashParity` definition (`state_parity = turn2_completed && turn3_completed && missing_tool_calls == 0 && duplicate_external_executions == 0`) and measures `output_retention_ratio` on the first resumed request against the 2 completed pre-crash turns.

## Workload F — Failure, Crash-Recovery & Parallel Tool-Call Tradeoffs (`--workload failure`)

Workload F measures real failure modes and durability-vs-cost tradeoffs across all four harnesses (`nanocode`, `Pi 1.8.0`, `Claude Code`, and `Codex`) using real OS `SIGKILL` injection (`kill -9` / process-group `SIGKILL`) and matched non-crashing cost baselines on the exact same composite tool topology.

### Scenarios (`--scenario f1|f2|f3|f4a|f4b`)

Every scenario starts with Turn 0 completing cleanly (1 fast read tool + verified answer) before injecting `SIGKILL` during Turn 1 (or Turn 2 for F4b), reopening in a fresh process (with OS page cache dropped where permitted), and verifying recovery + a follow-up turn:

1. **F1 — Mid-Parallel-Read-Batch `SIGKILL`**: Turn 1 issues 8 parallel read-only tools (`EffectClass::None` / `replay: "safe"`, 4 KiB each). Tools `0..4` finish in 15..75 ms; tools `5..7` block. After 5/8 completions + 200 ms persistence grace, the orchestrator sends real `SIGKILL`. Measures `auto_resumed_inflight_turn`, completed tool calls re-executed on resume (`0/5` vs `5/5`), wasted work %, recovery latency, and final turn consistency.
2. **F2 — Long Multi-Round Read Chain `SIGKILL`**: Turn 1 runs 6 consecutive read-only rounds (2 read tools/round, 4 KiB each). Real `SIGKILL` is sent right after round 5 completes (before round 6 starts). Measures surviving pre-crash rounds (`Pi 1.8.0` per-round persistence vs `nanocode` `AtRisk::STANDARD` 4-round checkpoint vs `Claude Code` / `Codex`), re-executed rounds/tools, and recovery latency.
3. **F3 — Mid-External-Side-Effect `SIGKILL`**: Turn 1 executes an irreversible external payment/mutation tool (`ledger_transfer`, `EffectClass::External` / `replay: "unsafe"`) that appends & `fsync`s a record to `external-ledger.jsonl`. Real `SIGKILL` hits immediately after the ledger write `fsync`s and **before** the tool returns / reply commits. Measures duplicate side effects on reopen and on caller retry with the same request ID (must be `0` for strict idempotency), orphaned/unreconciled records, receipt reconciliation (`nanocode` deterministic `blake3` `EffectKey` + `Tools::recover` vs `Pi 1.8.0` `replay: "unsafe"` refusal vs `Claude Code` / `Codex` orphan + duplicate on retry), and recovery latency.
4. **F4 — Mid-Stream Partial-Token `SIGKILL` (F4a) & Truncated Tail Frame Corruption (F4b)**:
   - **F4a**: Turn 1 streams 40 deterministic token chunks (`[tok:00]..[tok:39]`) spaced 50 ms apart (2,000 ms total); real `SIGKILL` hits after chunk 26 + equalized 50 ms grace on every harness (1,350 ms total, crossing `Pi 1.8.0`'s 1,000 ms `persistWithinMs` deferred `PartialChanges` flush boundary). Measures surviving partial tokens, prior turn integrity, clean reopen, and zero corrupt sessions.
   - **F4b**: After Turn 0 and Turn 1 commit and Turn 2 opens, real `SIGKILL` leaves live storage files on disk. The orchestrator appends a genuine torn half-frame (512 bytes of `0xA5` to live `*-wal` on SQLite arms; a truncated JSON line to active `.jsonl` on Claude Code / Codex) and reopens in a fresh process **without manual repair**. Measures clean reopen, prior turns survived (`2/2`), post-recovery turn completion, and zero corrupt sessions.

### Matched Recovery Timing & Cost Attribution

- **`recovery_ms` vs `post_recovery_turn_ms`**: Every driver measures `recovery_ms` strictly from process reopen until store load and in-flight Turn 1 settlement (auto-resumed Turn 1 on `nanocode`/`Pi`, resubmitted Turn 1 on `Claude Code`/`Codex` for F1/F2, or session-resume ready before Turn 2 on F3/F4a/F4b), excluding F3 caller retries and Turn 2. Follow-up Turn 2 is timed separately in `post_recovery_turn_ms`.
- **Matched Cost-of-Durability Baselines (`--scenario cost-fast|cost-stream`)**: Runs the exact composite Workload F turn shape (Round 0: 8 parallel reads, Rounds 1..5: 2 reads/round, Round 6: 1 external `ledger_transfer` call = 19 tool calls/turn across 7 tool rounds + final answer) without crashes in both `run` and `fsync` (`strace -f -c`) modes. Shell-spawning harnesses (`Claude Code`, `Codex`) record merged per-round `wf_tool` execution intervals via `WF_TIMING_LOG` (`tool_exec_mode: "shell_spawn"`) and subtract `tool_exec_ms_total` from `harness_ms_per_turn` alongside `stream_sleep_ms`, while in-process harnesses report `tool_exec_mode: "in_process"` and `tool_exec_ms_per_turn: 0`.
  - **`cost-fast`** (`N=10` turns, 0 ms stream delay): isolates raw persistence overhead (`turn_ms_mean`, `tool_exec_ms_per_turn`, `harness_ms_per_turn`, `write_bytes/turn`, `fsyncs/turn`, `rows_written/turn`, `disk_bytes_after_close`, `peak_rss_mb`).
  - **`cost-stream`** (`N=5` turns, 25 x 50 ms = 1,250 ms streamed answer): measures persistence cost including streaming partial-flush overhead (`harness_ms_per_turn`, `write_bytes/turn`, `fsyncs/turn`).

### Running Workload F

```bash
python3 workload-f/run_workload_f.py --out results/workload-f
python3 workload-f/summarize_workload_f.py results/workload-f/results.jsonl
```
