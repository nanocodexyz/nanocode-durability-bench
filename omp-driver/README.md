# omp-driver: Oh My Pi (@oh-my-pi/pi-coding-agent) on workload W

Drives [Oh My Pi](https://github.com/can1357/oh-my-pi) 19.4.1 (npm `@oh-my-pi/pi-coding-agent`, TypeScript source run by
Bun >= 1.4.4) through its SDK, following SPEC.md. Run with Bun (`run.sh` execs `bun drive.ts`).

## API path (what an SDK user gets)

- Session: `createAgentSession({ sessionManager, model, customTools: [read], ... })` from `@oh-my-pi/pi-coding-agent`,
  driven with `session.prompt(text)` (resolves once the whole turn, both model calls and the tool call, has settled),
  closed with `session.dispose()`.
- Store, `omp-jsonl`: the SDK default, `SessionManager.create(cwd, sessionDir)` with its default `FileSessionStorage`:
  one JSONL file per session (header + title slot + one line per entry). Every completed entry is appended with a
  synchronous `write(2)` before the append returns; nothing is ever fsync'd (the class doc says so too:
  "software-crash safe but not power-loss safe ... never `fsync`'d").
- Store, `omp-mem`: `SessionManager.inMemory(cwd)` (`MemorySessionStorage`), same loop, nothing persisted.
- Resume: `SessionManager.open(file, sessionDir)` in a fresh process, then `createAgentSession` with it, then prompt
  turn N. Warm = a second `open` + `createAgentSession` on the same file in the same process (after disposing the
  first session), prompting turn N+1.
- Mock model: pi-ai's own test provider, `createMockModel({ handler })` + `registerMockApi()` from
  `@oh-my-pi/pi-ai/providers/mock`. In-process, no network, with a per-message byte cache and `contextWindow: 200_000`.
  It looks at the last message of the
  request (a `toolResult` for `toolu_<t>` -> text ANSWER, otherwise one `read` tool call `toolu_<t>` with
  TOOL_INPUT), reports request-sized input tokens (`ceil(request_bytes / 4)`), refuses requests past 200,000 tokens
  with a context-overflow error, and answers compaction/handoff requests with the 600 B summary. The API key it needs
  is a runtime key (`authStorage.keys.setRuntime`).
  MockModel records every call's context in `model.calls`; the handler clears it, or the driver itself would hold
  O(N^2) memory (3.9 GB at 5,500 turns before the fix).
- read tool: a custom `ToolDefinition` named `read` passed in `customTools`, with `toolNames: ["read"]`,
  `restrictToolNames: true`, `allowRestrictedCustomTools: true`; it replaces the built-in read (verified: the custom
  execute runs, the built-in never touches the filesystem) and returns TOOL_OUTPUT. No other built-in tool is active.
- Experimental durable sessions: none in 19.4.1. The package has file, in-memory, Redis (`RedisSessionStorage`) and
  SQL (`SqlSessionStorage` over `bun:sql`, which mirrors whole session files into one row each) storages, but
  nothing that fsyncs the session or calls itself a durable mode, so there is no `omp-durable` arm.

## Settings and isolation

- `Settings.isolated({...})` (in-memory, reads no config.yml): default window-triggered auto-compaction
  (`compaction.enabled` and `compaction.midTurnEnabled` at their defaults), with `compaction.supersedeReads=false`,
  `compaction.dropUseless=false`,
  `model.loopGuard.enabled=false`, `model.toolCallLoopGuard.enabled=false`. Plus `enableMCP:false`,
  `enableLsp:false`, `disableExtensionDiscovery`, no skills/rules/context files/prompt templates/slash commands,
  `autoTitle:false`, `hasUI:false`, `cacheWarming:"off"`; no telemetry is configured (no-op tracer).
- Why the extra switches: omp's stale-read pruning (`supersedeReads`, on by default and independent of
  `compaction.enabled`) sees every W turn read the same path, prunes the previous turn's read result and atomically
  rewrites the whole session file (tmp + rename) every turn, which makes writes quadratic (100 turns: 14.4 MB wchar for
  a 273 KB file). That is history rewriting, i.e. compaction, so it is off. The loop guards abort W's repetitive
  filler answer ("thinking_loop_detected") and would flag the identical read call every turn.
- Paths: `run.sh` sets `HOME=$WORK/home` (omp's config root `~/.omp`: debug log, session-owner locks; Bun reads
  HOME at startup so drive.ts can't change it later), and drive.ts sets `PI_CODING_AGENT_DIR=$WORK/agent` and passes
  `agentDir` (agent.db, models.db, skill-descriptions.db) and `cwd=$WORK/cwd`; sessions go to `$WORK/sessions`.
  strace of a run shows no file written outside --work except `/proc/self/oom_score_adj`. Bun's transpiler cache is
  pinned to `omp-driver/.bun-transpiler-cache` (`BUN_RUNTIME_TRANSPILER_CACHE_PATH`) and warmed by build.sh, so runs
  don't write it.
- Still written inside --work besides the session file, and counted in `write_bytes`/`wchar` of both arms: omp's
  default debug log (`home/.omp/logs/omp.<date>.<pid>.log`, about 4 lines / 1.3 KB per turn) and a few SQLite
  writes to `agent/agent.db`. The SQLite stores are created by `discoverAuthStorage` / `ModelRegistry` in a
  setup step before the measured window.

## Modes

- `run`: setup (auth storage, model registry, settings), then the window opens: `SessionManager.create` +
  `createAgentSession` (`main_to_ready_ms` = performance.now() here), N turns, `dispose()`, window closes.
  `disk_bytes_after_close` = `$WORK/sessions` (the JSONL plus a 0-byte `.lock.os`).
- `resume`: as specified; `resume_ms` spans `SessionManager.open` (reads and parses the whole file) +
  `createAgentSession` up to the mock receiving turn N's first request. The cold number includes the first
  `createAgentSession` in the process (lazy module init), the warm one doesn't.
- `fsync`: `run` under `strace -f -c`; `fsyncs` counts the whole process, including setup.
- `idle`: K = `$BENCH_IDLE_K` (default 1000) sessions created with `SessionManager.create` (or `inMemory`) +
  `createAgentSession`, ready for a prompt, no turn run. omp creates the JSONL file lazily on the first persisted
  entry, so idle file-backed sessions have nothing on disk. Baseline RSS is taken after one warm-up session was
  created and disposed (so one-time lazy module init isn't charged to the K sessions); GC via `Bun.gc(true)`.
- `start`: process exec -> first session ready (fresh --work, so omp also creates its agent dir SQLite files).
  `main_to_ready_ms` is ~1.2-1.5 s on the Hand, almost all of it importing omp's TypeScript source.

## Scaling (shared Linux VM, not final numbers)

omp-jsonl run: N=100 7 ms/turn mean, N=1000 11 ms, N=6400 78 ms mean (p99 222 ms), 499 s total, peak RSS 633 MB,
24.5 MB file. Per-turn CPU grows with history (omp rebuilds the context per request), so the loop is quadratic in
time, while the store stays append-only (wchar ~1.3x the file). Resume of the 6,400-turn file: 0.5 s cold, 0.3 s warm.
max_turns 6400 fits the 15-minute cell here; a slower box could need 1000.

## Guarantee: omp-jsonl = process

- strace (-f -y, 100 turns): 499 `write(2)`s to the session file (~5 completed entries per turn: user message,
  assistant tool call, tool_execution_start marker, tool result, assistant answer, plus date-cwd-reminder and
  system-prompt-digest custom entries), zero fsync/fdatasync/sync_file_range/msync on it or on `sessions/`. All 32
  fsyncs of a run are SQLite files and the directory in `$WORK/agent` (agent.db, models.db, skill-descriptions.db,
  created during setup); the count is the same at N=1 and N=100.
- kill -9 (`OMP_DRIVER_KILL9_AFTER_TURNS=7`, a test hook that SIGKILLs the driver right after turn 7 is
  acknowledged): the file holds all 7 answers and 7 tool results, and `resume` on it works. So acknowledged turns
  survive a process kill but sit only in the page cache: not `strict`.

## Files

`drive.ts` driver, `w.mjs` shared workload (copied unchanged from pi-driver), `run.sh`, `build.sh` (installs Bun
$BUN_VERSION into ~/.bun if missing, `bun install --frozen-lockfile`, warms the transpiler cache, writes
`$BENCH_OUT/pins-omp-driver.json`; `OMP_VERSION` overrides the omp packages), `arms.txt`, `package.json` +
`bun.lock` (exact versions).
