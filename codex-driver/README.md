# codex-driver

Durability benchmark driver for stock **OpenAI Codex CLI** (`@openai/codex`) implementing Workload W (`SPEC.md`).

- Spawns stock `codex app-server --listen stdio://` pointing its custom OpenAI Responses provider (`wire_api = "responses"`) at an in-process O(1) streaming mock HTTP server (zero real API calls).
- Every turn executes the built-in `exec_command` tool (`cat docs/settlement-notes.txt`, 1,200 B `TOOL_OUTPUT`) and returns the 300 B `ANSWER`, asserting `2 * N` normal (non-compaction) model requests. The mock reports `ceil(request_bytes / 4)` input tokens, configures `model_context_window = 200000`, refuses requests past 200,000 tokens with OpenAI's HTTP 400 `context_length_exceeded`, and answers Codex's auto-compaction requests with the 600 B summary so Workload W auto-compacts as it does against the API.
- Arms:
  - `codex-mem`: `thread/start` with `ephemeral: true` in-memory baseline (`guarantee: none`).
  - `codex-sqlite-jsonl`: stock persistent SQLite (`state_5.sqlite`, `thread_history_1.sqlite`, `logs_2.sqlite`, etc.) + rollout JSONL (`sessions/.../rollout-*.jsonl`) under `$CODEX_HOME` (`guarantee: process`, no per-turn fsync after startup schema init).
- Cold resume launches a fresh `codex app-server` after `drop_caches` and calls `thread/resume` + `turn/start`; warm resume calls `thread/unsubscribe` + `thread/resume` + `turn/start` in the same process.
