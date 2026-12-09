// Workload W (and W-compact) of SPEC.md: filler(seed, bytes) ported byte for byte from nanocode-driver/src/main.rs.
// Also exports normalizeWorkload (W, compact, T) and TOOLS_T for Workload T.
// No Node APIs, so the same module runs in workerd and in Node.
export const PROMPT_BYTES = 200;
export const TOOL_OUTPUT_BYTES = 1200;
export const ANSWER_BYTES = 300;
export const COMPACT_SUMMARY_BYTES = 600;
export const COMPACT_EVERY_DEFAULT = 200;
export const RAW_HEADER_BYTES = 4750;
export const RAW_TURN_BYTES = 480;
export const RAW_COMPACT_BYTES = 350;

const WORDS = ["ledger", "settlement", "payout", "invoice", "batch", "transfer", "account", "routing",
  "currency", "balance", "receipt", "merchant", "network", "fee", "window", "report"];

// Rust: at = seed.len() (UTF-8 bytes, all seeds are ASCII); at = at * 31 + 7 with wrapping usize (u64) arithmetic.
export function filler(seed, bytes) {
  let text = seed;
  let at = BigInt(seed.length);
  const mask = (1n << 64n) - 1n;
  while (text.length < bytes) {
    text += " " + WORDS[Number(at % 16n)];
    at = (at * 31n + 7n) & mask;
  }
  return text.slice(0, bytes);
}

export const promptText = (turn) => filler("Turn " + turn + ": please read the settlement notes for batch " + turn + " and summarize", PROMPT_BYTES);
let tool, answer, summary;
export const toolOutput = () => (tool ??= filler("Settlement notes v1.", TOOL_OUTPUT_BYTES));
export const answerText = () => (answer ??= filler("Summary: the batch settled on time.", ANSWER_BYTES));
export const compactSummary = () => (summary ??= filler("Compaction summary: prior settlement batches reconciled.", COMPACT_SUMMARY_BYTES));

export const rawPayloadBytes = (turns, compactions = 0) =>
  RAW_HEADER_BYTES + RAW_TURN_BYTES * turns + RAW_COMPACT_BYTES * compactions;

export const semanticPayloadBytes = (turns, compactions = 0) =>
  (PROMPT_BYTES + TOOL_OUTPUT_BYTES + ANSWER_BYTES) * turns + COMPACT_SUMMARY_BYTES * compactions;

export function normalizeWorkload(raw) {
  const s = String(raw ?? "W").toLowerCase();
  if (s === "w" || s === "default" || s === "uncompacted") return "W";
  if (s === "compact" || s === "w-compact") return "compact";
  if (s === "t" || s === "workload-t" || s === "heavy") return "T";
  throw new Error("unknown --workload " + raw + " (expected W, compact, or T)");
}

export const TOOLS_T = [
  {
    description: "Read a source file",
    effect: "none",
    name: "read",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        offset: { type: "integer" },
        wt_turn: { type: "integer" },
        wt_round: { type: "integer" },
        wt_call: { type: "integer" },
      },
      required: ["path", "wt_turn", "wt_round", "wt_call"],
    },
  },
  {
    description: "Search source files or logs",
    effect: "none",
    name: "grep",
    parameters: {
      type: "object",
      properties: {
        pattern: { type: "string" },
        path: { type: "string" },
        wt_turn: { type: "integer" },
        wt_round: { type: "integer" },
        wt_call: { type: "integer" },
      },
      required: ["pattern", "path", "wt_turn", "wt_round", "wt_call"],
    },
  },
  {
    description: "Apply a patch to a file",
    effect: "external",
    name: "edit",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        patch: { type: "string" },
        wt_turn: { type: "integer" },
        wt_round: { type: "integer" },
        wt_call: { type: "integer" },
      },
      required: ["path", "patch", "wt_turn", "wt_round", "wt_call"],
    },
  },
  {
    description: "Run a shell command",
    effect: "external",
    name: "bash",
    parameters: {
      type: "object",
      properties: {
        cmd: { type: "string" },
        wt_turn: { type: "integer" },
        wt_round: { type: "integer" },
        wt_call: { type: "integer" },
      },
      required: ["cmd", "wt_turn", "wt_round", "wt_call"],
    },
  },
];
