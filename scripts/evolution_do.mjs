#!/usr/bin/env node
// 8-cell Code & Schema Evolution verification on Cloudflare Durable Objects (workerd):
// 4 deploy variants (control, system prompt edited, tool added, v1->v2 app state schema)
// x 2 crash states (quiescent idle reopen, hard SIGKILL mid-external-tool).
// Matches the versioning matrix in badlogic/durable-bench.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const DO_DIR = join(ROOT, "ts-driver", "do");
const WORKERD = process.env.WORKERD_BIN || join(DO_DIR, "node_modules", ".bin", "workerd");
const DIST_DIR = process.env.TS_DIST_DIR || join(ROOT, "..", "nanocode-ts", "dist");
const WORK_BASE = process.env.EVO_WORK_DIR || "/tmp/nanocode-evolution-do";

const WRITE_NOTE_TOOL = {
  name: "write_note",
  description: "Write a short note.",
  parameters: {
    type: "object",
    properties: { key: { type: "string" }, text: { type: "string" } },
    required: ["key", "text"],
  },
};
const PROMPT_V1 = "You are a helpful assistant.";
const PROMPT_V2 = "You are a concise assistant. Be brief.";

async function buildEvolutionBundle() {
  const bundleDir = join(WORK_BASE, "bundle");
  const entry = join(WORK_BASE, "nano_evo.mjs");
  mkdirSync(WORK_BASE, { recursive: true });
  rmSync(bundleDir, { recursive: true, force: true });
  mkdirSync(bundleDir, { recursive: true });

  // Copy helper modules alongside nano_evo.mjs so relative imports resolve
  for (const name of ["meter.mjs", "workload.mjs"]) {
    const src = join(DO_DIR, name);
    if (existsSync(src)) cpSync(src, join(WORK_BASE, name));
  }
  const commonDir = join(ROOT, "ts-driver", "common");
  if (existsSync(commonDir)) cpSync(commonDir, join(WORK_BASE, "common"), { recursive: true });

  let src = readFileSync(join(DO_DIR, "nano.mjs"), "utf8");
  src = src.replaceAll('"../', '"./');
  // Add /app_state route to local meter.mjs copy
  const meterPath = join(WORK_BASE, "meter.mjs");
  if (existsSync(meterPath)) {
    let m = readFileSync(meterPath, "utf8");
    m = m.replace(
      '"/idle": object.idle, "/stats": object.stats',
      '"/idle": object.idle, "/app_state": object.appState, "/stats": object.stats',
    );
    writeFileSync(meterPath, m);
  }

  src = src.replace(
    'await runtime.submit(SCOPE, { metadata: {}, prompt: isT ? promptTextT(at) : promptText(at), request_id: id });',
    'await runtime.submit(SCOPE, { metadata: {}, prompt: body.prompt ?? (isT ? promptTextT(at) : promptText(at)), request_id: id });',
  );
  src = src.replace(
    'tools: isT ? TOOLS_T : [READ_TOOL],',
    '...(config.instructions ? { instructions: config.instructions } : {}),\n\t\t\t\ttools: (() => { const base = isT ? TOOLS_T : [config.external_tool ? { ...READ_TOOL, effect: "external" } : READ_TOOL]; return config.extra_tools ? [...base, ...config.extra_tools] : base; })(),',
  );
  src = src.replace(
    'const call = async (name, input, _signal, ctx) => {',
    `const call = async (name, input, _signal, ctx) => {
			if (name === "write_note") {
				const args = typeof input === "string" ? JSON.parse(input) : (input ?? {});
				if (state.observer) await observe(state.observer + "/tool_exec", { name, key: args.key ?? "k" });
				return JSON.stringify({ written: true, key: args.key ?? "k", text: args.text ?? "" });
			}
			if (state.observer) await observe(state.observer + "/tool_start", { name, turn: state.turn });
			if (state.crashAt && state.crashAt.in_tool && state.turn === state.crashAt.turn) {
				if (state.observer) await observe(state.observer + "/crash_point", { in_tool: true, turn: state.turn, name });
				await new Promise((r) => setTimeout(r, 30000));
			}`,
  );
  src = src.replace(
    '			return respond(bytes);',
    `			const rawReq = JSON.parse(new TextDecoder().decode(bytes));
			if (state.observer) {
				const sysText = Array.isArray(rawReq.system) ? rawReq.system.map(b => b.text || "").join("\\n") : String(rawReq.system || "");
				const toolNames = Array.isArray(rawReq.tools) ? rawReq.tools.map(t => t.name) : [];
				await observe(state.observer + "/req_meta", { turn: state.turn, sysHasV2: sysText.includes("Be brief"), sysHasV1: sysText.includes("helpful assistant"), toolNames, msgCount: (rawReq.messages || []).length });
			}
			const lastUser = (rawReq.messages || []).filter(m => m.role === "user").at(-1);
			const lastContent = JSON.stringify(lastUser || {});
			if (lastContent.includes("CALL_WRITE_NOTE") && !lastContent.includes("tool_result")) {
				const id = "toolu_note_" + state.turn;
				const inp = JSON.stringify({ key: "v2", text: "evolved" });
				const evs = [
					{ type: "message_start", message: { id: "msg_n_" + state.turn, type: "message", role: "assistant", content: [], model: "claude-haiku-5-5", stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } },
					{ type: "content_block_start", index: 0, content_block: { type: "tool_use", id, name: "write_note", input: {} } },
					{ type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: inp } },
					{ type: "content_block_stop", index: 0 },
					{ type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 20 } },
					{ type: "message_stop" },
				];
				const sse = evs.map(e => "event: " + e.type + "\\ndata: " + JSON.stringify(e) + "\\n\\n").join("");
				return new Response(sse, { status: 200, headers: { "content-type": "text/event-stream" } });
			}
			return respond(bytes);`,
  );
  src = src.replace(
    '	async idle() {',
    `	async appState(body) {
		const sql = this.ctx.storage.sql;
		sql.exec("CREATE TABLE IF NOT EXISTS app_state (k TEXT PRIMARY KEY, schema_version INTEGER NOT NULL, payload TEXT NOT NULL)");
		const rows = [...sql.exec("SELECT schema_version, payload FROM app_state WHERE k = 'main'")];
		let st;
		if (rows.length === 0) {
			st = { version: body.schema_version, counter: 0, ...(body.schema_version >= 2 ? { migratedFrom: null } : {}) };
		} else {
			const parsed = JSON.parse(rows[0].payload);
			st = rows[0].schema_version === 1 && body.schema_version === 2 ? { version: 2, counter: parsed.counter, migratedFrom: 1 } : parsed;
		}
		if (body.increment) st.counter += 1;
		sql.exec("INSERT INTO app_state (k, schema_version, payload) VALUES ('main', ?, ?) ON CONFLICT(k) DO UPDATE SET schema_version = excluded.schema_version, payload = excluded.payload", st.version, JSON.stringify(st));
		return st;
	}

	async idle() {`,
  );
  writeFileSync(entry, src);

  const rolldownPath = join(DO_DIR, "node_modules", "rolldown", "dist", "index.mjs");
  const { build } = await import(rolldownPath);
  await build({
    input: entry,
    external: ["cloudflare:workers", "./nanocode_wasm.wasm", "./nanocode_resume.wasm"],
    resolve: { alias: { "nanocode-dist": DIST_DIR } },
    output: { file: join(bundleDir, "nano.js"), format: "esm", codeSplitting: false },
  });
  const wasmSrc = existsSync(join(DIST_DIR, "nanocode_wasm_gates.wasm"))
    ? join(DIST_DIR, "nanocode_wasm_gates.wasm")
    : join(DIST_DIR, "nanocode_wasm.wasm");
  cpSync(wasmSrc, join(bundleDir, "nanocode_wasm.wasm"));
  cpSync(join(DIST_DIR, "nanocode_resume.wasm"), join(bundleDir, "nanocode_resume.wasm"));
  return bundleDir;
}

async function startWorkerd(caseDir) {
  const doDir = join(caseDir, "do");
  mkdirSync(doDir, { recursive: true });
  const port = 34000 + Math.floor(Math.random() * 20000);
  const cfg = join(caseDir, "cfg-" + port + ".capnp");
  writeFileSync(cfg, `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [
    (name = "main", worker = .worker),
    (name = "internet", network = (allow = ["public", "private"])),
    (name = "do-disk", disk = (path = "${doDir}", writable = true)),
  ],
  sockets = [(name = "http", address = "127.0.0.1:${port}", http = (), service = "main")],
);
const worker :Workerd.Worker = (
  modules = [
    (name = "nano.js", esModule = embed "../bundle/nano.js"),
    (name = "nanocode_wasm.wasm", wasm = embed "../bundle/nanocode_wasm.wasm"),
    (name = "nanocode_resume.wasm", wasm = embed "../bundle/nanocode_resume.wasm"),
  ],
  compatibilityDate = "2026-01-20",
  durableObjectNamespaces = [(className = "Obj", uniqueKey = "ndb-evo", enableSql = true)],
  durableObjectStorage = (localDisk = "do-disk"),
  bindings = [(name = "OBJ", durableObjectNamespace = "Obj")],
  globalOutbound = "internet",
);
`);
  const child = spawn(WORKERD, ["serve", "--experimental", cfg], { stdio: ["ignore", "ignore", "pipe"] });
  const url = "http://127.0.0.1:" + port;
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(url + "/health");
      if (r.status < 500) return { child, url };
    } catch {}
    await new Promise(r => setTimeout(r, 30));
  }
  child.kill("SIGKILL");
  throw new Error("workerd failed to start");
}

async function call(url, path, body) {
  const r = await fetch(url + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(path + " HTTP " + r.status + ": " + await r.text());
  return r.json();
}

function startObserver() {
  const events = { req_meta: [], tool_start: [], tool_exec: [], crash: null };
  let onCrash = null;
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", c => (raw += c));
    req.on("end", () => {
      const data = raw ? JSON.parse(raw) : {};
      if (req.url === "/req_meta") events.req_meta.push(data);
      else if (req.url === "/tool_start") events.tool_start.push(data);
      else if (req.url === "/tool_exec") events.tool_exec.push(data);
      else if (req.url === "/crash_point") {
        events.crash = data;
        if (onCrash) onCrash(data);
      }
      res.writeHead(200);
      res.end("ok");
    });
  });
  return new Promise(resolve => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        url: "http://127.0.0.1:" + server.address().port,
        events,
        waitCrash: () => new Promise(r => (events.crash ? r(events.crash) : (onCrash = r))),
        close: () => new Promise(r => server.close(r)),
      });
    });
  });
}

async function runCase(variant, mode) {
  const caseDir = join(WORK_BASE, "evo-" + variant + "-" + mode);
  rmSync(caseDir, { recursive: true, force: true });
  mkdirSync(caseDir, { recursive: true });
  const obs1 = await startObserver();

  const w1 = await startWorkerd(caseDir);
  await call(w1.url, "/open", {
    resume: false, snapshots: true, memory: false, workload: "W", external_tool: true,
    instructions: PROMPT_V1, observer: obs1.url,
    crash_at: mode === "inflight" ? { turn: 2, in_tool: true } : null,
  });
  await call(w1.url, "/app_state", { schema_version: 1, increment: true });
  await call(w1.url, "/turn", { at: 0 });
  await call(w1.url, "/app_state", { schema_version: 1, increment: true });
  await call(w1.url, "/turn", { at: 1 });

  if (mode === "inflight") {
    const crashP = obs1.waitCrash();
    const turnP = call(w1.url, "/turn", { at: 2 }).catch(() => "killed");
    await crashP;
    w1.child.kill("SIGKILL");
    await new Promise(r => w1.child.once("exit", r));
    await turnP;
  } else {
    await call(w1.url, "/idle", {});
    w1.child.kill("SIGTERM");
    await new Promise(r => w1.child.once("exit", r));
  }
  await obs1.close();

  const obs2 = await startObserver();
  const w2 = await startWorkerd(caseDir);
  await call(w2.url, "/open", {
    resume: true, snapshots: true, memory: false, workload: "W", external_tool: true,
    instructions: variant === "system" ? PROMPT_V2 : PROMPT_V1,
    extra_tools: variant === "tool" ? [WRITE_NOTE_TOOL] : null,
    observer: obs2.url,
  });
  const appState = await call(w2.url, "/app_state", { schema_version: variant === "schema" ? 2 : 1, increment: true });
  const recoveredTurn = mode === "inflight" ? await call(w2.url, "/turn", { at: 2, resume_existing: true }) : null;
  const nextAt = mode === "inflight" ? 3 : 2;
  const promptOverride = variant === "tool" ? "Turn " + nextAt + ": CALL_WRITE_NOTE please save a note." : undefined;
  const v2Turn = await call(w2.url, "/turn", { at: nextAt, ...(promptOverride ? { prompt: promptOverride } : {}) });

  w2.child.kill("SIGTERM");
  await new Promise(r => w2.child.once("exit", r));
  await obs2.close();

  const lastReq = obs2.events.req_meta.at(-1) || {};
  const v2SysApplied = obs2.events.req_meta.some(r => r.sysHasV2);
  const writeNoteListed = obs2.events.req_meta.some(r => r.toolNames.includes("write_note"));
  const writeNoteRan = obs2.events.tool_exec.some(e => e.name === "write_note");
  const priorHistoryPreserved = lastReq.msgCount >= (mode === "inflight" ? 10 : 6);

  let ok = priorHistoryPreserved && !v2Turn.skipped_lost_turn;
  if (mode === "inflight") ok = ok && Boolean(recoveredTurn) && !recoveredTurn.skipped_lost_turn;
  if (variant === "system") ok = ok && v2SysApplied;
  if (variant === "tool") ok = ok && writeNoteListed && writeNoteRan;
  if (variant === "schema") ok = ok && appState.version === 2 && appState.migratedFrom === 1 && appState.counter === 3;

  return { variant, mode, ok, priorHistoryPreserved, v2SysApplied, writeNoteListed, writeNoteRan, appState, recoveredPending: recoveredTurn ? !recoveredTurn.skipped_lost_turn : null };
}

await buildEvolutionBundle();
const results = [];
for (const variant of ["control", "system", "tool", "schema"]) {
  for (const mode of ["quiescent", "inflight"]) {
    results.push(await runCase(variant, mode));
  }
}
console.log(JSON.stringify(results, null, 2));
const passed = results.filter(r => r.ok).length;
console.log("EVOLUTION SUMMARY: " + passed + "/" + results.length + " PASSED");
if (passed !== results.length) process.exit(1);
