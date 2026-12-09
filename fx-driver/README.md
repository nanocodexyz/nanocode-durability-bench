# fx-driver

Workload W (../SPEC.md) on [libfx](https://www.npmjs.com/package/libfx) 0.0.18, the agent from vercel-labs/fx, through
its durable agent API, as a Node.js libfx user gets it by default:

- `createFxAgent({ provider, model: "mock", fetch, modelCatalog: [], tools: [read], durability })` from `libfx`
  (native N-API backend, `@libfx/libfx-linux-x64-gnu`; `getBackendInfo()` reports `native`).
- `fx-durable`: `durability: local({ dir: WORK/sessions })` from `libfx/durable-local`. On Node this is what libfx
  picks with no `durability` option (files in `FX_SESSIONS_DIR`, default `$TMPDIR/libfx/sessions`); the dir is set
  explicitly so the store lands under `--work`. It is the Workflow local World (`@workflow/world-local@5.1.1`,
  bundled inside libfx; the store writes `version.txt` with that string).
- `fx-mem`: `durability: memory()` from `libfx` (same loop, nothing stored outside the process).
- One session: `agent.session()`, then `session.prompt(prompt(t), { messageId: "turn-" + t })` per turn. The driver
  iterates the turn's events (concatenating `text_delta`), awaits `turn.result`, and checks `stopReason ===
  "end_turn"`, final text === ANSWER and exactly 2 normal model calls in the turn (compaction calls are allowed and
  counted separately).
  The session id comes from `turn.accepted` of turn 0 and is saved to `WORK/session.json`.
- Close: `agent.close()`.

## Mock model

libfx's custom provider speaks OpenAI Chat Completions (`{baseUrl}/chat/completions`, `stream: true`). The
agent's `fetch` option replaces the global fetch for model requests, so `mockFetch` returns a synthesized
`Response` with an SSE body in-process (no socket; `baseUrl` is `http://localhost:9/v1` and is never
contacted). O(1) per call: it finds the last message's role with `body.lastIndexOf('"role":"')` (no JSON parse
of the growing body) and returns: compaction request -> 600 B summary, role `tool` -> ANSWER (300 B), otherwise one
`read` tool call with id `toolu_<t>` and input TOOL_INPUT. Each call reports `prompt_tokens = ceil(request_bytes / 4)`
and refuses requests past 200,000 tokens with OpenAI's HTTP 400 `context_length_exceeded` error. libfx itself still
serializes the whole conversation into every request body (that is the harness's cost, not the mock's).

Compaction: the mock model is declared with `contextWindow: 200000`, letting libfx auto-compact by default. The driver
allows and counts compaction model calls while requiring 2 normal model calls per turn.

## Files written by fx-durable (layout `world-local`)

Under `WORK/sessions`: `runs/<wrun>.json`, `events/<wrun>/<wrun>-evnt_<seq>.json` (one JSON file per Workflow
event), `steps/<wrun>/<wrun>-step_<ulid>.json` (one per step), `streams/chunks/.../chnk_*.bin` (the turn event
stream), `.locks/` (empty `.created` markers and an in-band lease file) and `version.txt`. libfx's journal records
travel as base64 `Uint8Array` inside the step input, and every step's input is written twice (step file + its
`step_created` event file). About every 10 turns libfx writes a checkpoint of the whole conversation the same way,
so the checkpoints grow linearly and disk grows quadratically: 9.96 MB after 100 turns, with the largest event file
462 KB at turn 100.

## Guarantee: `process` (fx-durable), `none` (fx-mem)

`strace -f -c -e trace=fsync,fdatasync,sync_file_range,msync` over a 100-turn run (`run.sh --mode fsync`): 0 calls of
each, for both arms. A full `strace -f -e trace=openat,rename,renameat2,link,unlink,fsync,fdatasync` of a 2-turn run
shows the store writing each record to `<file>.tmp.<ulid>` and then `link()`+`unlink()` (new events, steps,
locks) or `rename()` (run, step and lease updates) into place, with no fsync of the file or its directory. So each
record is atomic and survives kill -9 (it is in the page cache), but acknowledged turns can be lost on power loss.

## Modes

- `run`: fresh store; `main_to_ready_ms` is when `agent.session()` returns (creating the agent and session touches
  no files: libfx loads its engine at the first turn). `write_bytes`/`wchar` cover agent creation to after
  `agent.close()`. `disk_bytes_after_close` = store dir (omitted for fx-mem: no store).
- `resume` (fx-durable only; fx-mem keeps nothing across processes): reads the session id from `WORK/session.json`
  (before the timed window), then cold = `createFxAgent` + `agent.session(id)` + `prompt(prompt(N))`, timed to the
  mock's first model request of turn N; turn N then finishes and the agent closes. Warm = a second `createFxAgent` in
  the same process on the same dir, turn N+1, same timing. Needs a fresh copy of the run dir each time: a second
  resume on the same dir reuses messageId `turn-N`, which libfx treats as a retry (no model call) and the driver fails.
- `fsync`: `run` under strace, counts parsed from `WORK/strace.txt` into `fsyncs` and `fsync_breakdown`.
- `idle`: a libfx session exists only once its first prompt is stored (its id is null until then and opening one
  reads nothing), so each of the K = `$BENCH_IDLE_K` (default 1000) sessions runs one turn of W and its session object
  is then held. One warm-up session runs a turn before the baseline RSS so the native addon and engine are not charged
  to the K sessions. node runs with `--expose-gc`.
- `start`: `main_to_ready_ms`/`exec_to_ready_ms` at `agent.session()`; because libfx is lazy, the first model
  request of turn 0 is also reported (`main_to_first_request_ms`, `exec_to_first_request_ms`).

## Limits (why max_turns)

- libfx refuses turn 1025 of a session: `FX_JOURNAL_TOO_LARGE` "libfx journal holds more than 1024 turns" (seen on
  `memory()`; it is the engine's journal limit, not the store's). No arm can run 6400 turns, so fx-mem's max_turns is 1000.
- fx-mem: 1000 turns in 33 s on the shared Linux VM (61 ms/turn at turn 1000).
- fx-durable is superlinear per turn (shared Linux VM, one 1000-turn attempt): 184 ms at turn 100, 543 ms at turn 200,
  1058 ms at turn 300, 2289 ms at turn 500, reached at 485 s with 180 MB on disk. The remaining 500 turns need at least
  1150 s more, so 1000 turns cannot finish inside the 15-minute cell: max_turns 100 (a 100-turn run takes ~6 s). The
  cost is libfx's, not the driver's: a 100-turn run that skips reading the turn's events costs the same (66 vs 59 ms/turn).

## Build

`./build.sh` runs `npm ci` (exact pins in package.json / package-lock.json), installs Node 24 into `~/.local/node`
if node is missing or older than 22, and writes `$BENCH_OUT/pins-fx.json` (libfx, native addon, bundled
world-local, backend, node, v8, npm). `FX_VERSION=x.y.z ./build.sh` overrides libfx.
