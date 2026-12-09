# claude-code-driver

Durability benchmark driver for stock **Claude Code CLI** (`@anthropic-ai/claude-code`) implementing Workload W (`SPEC.md`).

- Spawns stock `claude -p --bare --input-format stream-json --output-format stream-json` pointing `ANTHROPIC_BASE_URL` at an in-process O(1) streaming mock Anthropic Messages HTTP server (zero real API calls).
- Every turn executes the built-in `Read` tool against `docs/settlement-notes.txt` (1,200 B `TOOL_OUTPUT`) and returns the 300 B `ANSWER`, asserting `2 * N` normal turn requests. The mock reports `ceil(request_bytes / 4)` input tokens, refuses requests past `claude-sonnet-4-6`'s 200,000-token window with the API's HTTP 400 `invalid_request_error`, and answers compaction requests with the 600 B summary so Claude Code auto-compacts as it does against the API.
- Arms:
  - `claude-code-mem`: `--no-session-persistence` in-memory baseline (`guarantee: none`).
  - `claude-code-jsonl`: stock persistent JSONL session store under `$CLAUDE_CONFIG_DIR/projects/` (`guarantee: process`, no per-turn fsync on transcript).
- Cold and warm resume drive `claude --resume <session-id>` and measure time and `/proc/<pid>/io` read bytes up to the first mock model request of turn `N+1`.
