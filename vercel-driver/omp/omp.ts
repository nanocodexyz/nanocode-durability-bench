// Oh My Pi (@oh-my-pi/pi-coding-agent) the way it runs on Vercel: Bun (Vercel's Bun runtime, bunVersion 1.4.x) with
// the session in Postgres through omp's own SqlSessionStorage over bun:sql (what a Vercel Marketplace Postgres such as
// Neon gives; a function's /tmp dies with its instance, so the default JSONL FileSessionStorage does not survive one).
// Workload: ../workload.ts, measured like pi/pi.ts and nanocode/nc.ts. A turn is done when session.prompt() resolved
// AND sessionManager.flush() drained the storage's queued writes (the turn is in Postgres). Settings as omp-driver:
// auto-compaction enabled, no stale-read pruning, no loop guards. Mock: pi-ai's in-process mock provider.
// The run's omp home, agent dir (agent.db etc.) and cwd are under --dir (a function's /tmp); only the session is in Postgres.
import * as fs from 'node:fs'
import * as os from 'node:os'
import { join, resolve } from 'node:path'
import { answer, anthropicContextBytes, compactSummaryBytes, contextWindow, cpuMs, io, peakRssMb, prompt, quantile, tokensOf, toolName, toolOutput, toolPath } from '../workload.ts'

const T0 = performance.timeOrigin
const sinceStart = () => Date.now() - T0
const argv = process.argv.slice(2)
const cmd = argv[0]
const opt = (k: string) => { const i = argv.indexOf('--' + k); return i < 0 ? undefined : argv[i + 1] }
if (!opt('dir')) throw new Error('--dir required')
const dir = resolve(opt('dir')!)
const pgUrl = opt('pg') ?? process.env.OMP_PG_URL ?? 'postgres://postgres@127.0.0.1:54329/postgres'
if (cmd === 'run') fs.rmSync(dir, { recursive: true, force: true })
const home = join(dir, 'home'), agentDir = join(dir, 'agent'), cwd = join(dir, 'cwd')
const sessionsDir = '/sessions'
for (const d of [home, agentDir, cwd]) fs.mkdirSync(d, { recursive: true })
process.env.PI_CODING_AGENT_DIR = agentDir
const table = cmd === 'run' ? 'omp_' + (opt('table') ?? process.pid + '_' + Date.now()) : fs.readFileSync(join(dir, 'table'), 'utf8')
fs.writeFileSync(join(dir, 'table'), table)

const sdk = await import('@oh-my-pi/pi-coding-agent')
const { Settings } = await import('@oh-my-pi/pi-coding-agent/config/settings')
const { SqlSessionStorage } = await import('@oh-my-pi/pi-coding-agent/session/sql-session-storage')
const { createMockModel, registerMockApi } = await import('@oh-my-pi/pi-ai/providers/mock')
const { getModelDbPath } = await import('@oh-my-pi/pi-utils/dirs')
const version = JSON.parse(fs.readFileSync(new URL('./node_modules/@oh-my-pi/pi-coding-agent/package.json', import.meta.url), 'utf8')).version

// Statement counter around the bun:sql client omp's storage uses (writes = INSERT/UPDATE/DELETE statements).
const sql = new Bun.SQL(pgUrl, { max: 4 })
const admin = new Bun.SQL(pgUrl, { max: 1 })
let statements = 0, writes = 0
const counted = (c: any) => ({
  options: c.options,
  async unsafe(q: string, v?: unknown[]) { statements++; if (/^\s*(INSERT|UPDATE|DELETE)/i.test(q)) writes++; return c.unsafe(q, v) },
})
const client = { ...counted(sql), transaction: (cb: any) => sql.transaction((tx: any) => cb(counted(tx))), end: () => sql.end() }

let curTurn = 0, modelCalls = 0, normalCalls = 0, compactCalls = 0, toolCalls = 0
let storageRef: any
let ompCompactSummary = '## Goal\nCompaction summary: prior settlement batches reconciled.\n'
for (let i = 1; ompCompactSummary.length < compactSummaryBytes; i++) {
  ompCompactSummary += 'Batch ' + String(i).padStart(4, '0') + ' reconciled. '
}
ompCompactSummary = ompCompactSummary.slice(0, compactSummaryBytes)
registerMockApi()
const model: any = createMockModel({
  id: 'claude-sonnet-4-6',
  contextWindow,
  maxTokens: 32_768,
  handler: async (ctx: any, opts: any) => {
    await storageRef?.drain()
    modelCalls++
    model.calls.length = 0
    const inputTokens = tokensOf(anthropicContextBytes(ctx))
    if (inputTokens > contextWindow) {
      return { stopReason: 'error', errorMessage: `prompt is too long: ${inputTokens} tokens > ${contextWindow} maximum`, usage: { input: 0, output: 0 } }
    }
    const sys = Array.isArray(ctx.systemPrompt) ? ctx.systemPrompt.join('\n') : String(ctx.systemPrompt ?? '')
    const last = ctx.messages[ctx.messages.length - 1]
    const lastText = last?.role === 'user'
      ? (typeof last.content === 'string' ? last.content : Array.isArray(last.content) ? last.content.map((b: any) => b?.text ?? '').join('') : '')
      : ''
    const isCompaction =
      opts?.toolChoice === 'none' ||
      !ctx.tools?.length ||
      sys.includes('Summarize user–AI coding-assistant conversations') ||
      sys.startsWith('Summarize user') ||
      lastText.includes('Write a handoff document for another instance of yourself.')
    if (isCompaction) {
      compactCalls++
      return { content: [ompCompactSummary], usage: { input: inputTokens } }
    }
    normalCalls++
    const id = 'toolu_' + curTurn
    if (last?.role === 'toolResult') return { content: [answer], usage: { input: inputTokens } }
    return { content: [{ type: 'toolCall', id, name: toolName, arguments: { path: toolPath } }], usage: { input: inputTokens } }
  },
})
const readTool = {
  name: toolName, label: 'read', description: 'Read a file', approval: 'read', loadMode: 'essential',
  parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false },
  async execute() { toolCalls++; return { content: [{ type: 'text', text: toolOutput }] } },
}
const settings = Settings.isolated({
  'compaction.supersedeReads': false, 'compaction.dropUseless': false,
  'model.loopGuard.enabled': false, 'model.toolCallLoopGuard.enabled': false,
})
const authStorage: any = await sdk.discoverAuthStorage(agentDir)
authStorage.keys.setRuntime('mock', 'mock')
const modelRegistry = new sdk.ModelRegistry(authStorage, join(agentDir, 'models.yml'), { settings, cacheDbPath: getModelDbPath(agentDir) })
const openSession = async (sessionManager: any) => (await sdk.createAgentSession({
  cwd, agentDir, model, authStorage, modelRegistry, settings, sessionManager,
  customTools: [readTool as any], toolNames: [toolName], restrictToolNames: true, allowRestrictedCustomTools: true,
  enableMCP: false, enableLsp: false, disableExtensionDiscovery: true, skills: [], rules: [], contextFiles: [], noContextFiles: true,
  promptTemplates: [], slashCommands: [], autoTitle: false, hasUI: false, cacheWarming: 'off',
} as any)).session
const readyMs = sinceStart()

async function turn(session: any, t: number): Promise<number> {
  curTurn = t
  const calls = normalCalls, tools0 = toolCalls
  const started = performance.now()
  if ((await session.prompt(prompt(t))) === false) throw new Error('prompt not admitted at turn ' + t)
  await session.sessionManager.flush()
  const ms = performance.now() - started
  const msgs = session.state.messages, last = msgs[msgs.length - 1]
  const text = last?.role === 'assistant' ? last.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('') : undefined
  if (text !== answer || normalCalls - calls !== 2 || toolCalls - tools0 !== 1) throw new Error('turn ' + t + ' mismatch')
  return ms
}
// CPU of every postgres process on this machine (the store's side of each turn; the cluster serves only this run), ms.
const pgCpuMs = () => {
  let ticks = 0
  for (const p of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(p)) continue
    try {
      const s = fs.readFileSync('/proc/' + p + '/stat', 'utf8')
      if (!s.includes('(postgres)')) continue
      const f = s.slice(s.lastIndexOf(')') + 2).split(' ')
      ticks += Number(f[11]) + Number(f[12])
    } catch {}
  }
  return ticks * 10
}
const lsn = async () => (await admin.unsafe('select pg_current_wal_lsn()::text as l'))[0].l as string
const walDiff = async (a: string, b: string) => Number((await admin.unsafe('select pg_wal_lsn_diff($1::text::pg_lsn, $2::text::pg_lsn)::bigint as d', [b, a]))[0].d)
const tableStats = async () => {
  await new Promise((r) => setTimeout(r, 1200)) // pg flushes a backend's table stats at most once a second
  const [s] = await admin.unsafe('select coalesce(n_tup_ins,0)+coalesce(n_tup_upd,0)+coalesce(n_tup_del,0) as rows, pg_total_relation_size($1::text::regclass) as bytes from pg_stat_user_tables where relname = $2::text', [table, table])
  return { rows: Number(s?.rows ?? 0), bytes: Number(s?.bytes ?? 0) }
}

if (cmd === 'run') {
  const N = Number(opt('turns'))
  const storage = (storageRef = await SqlSessionStorage.create({ client: client as any, adapter: 'postgres', table }))
  const session = await openSession(sdk.SessionManager.create(cwd, sessionsDir, storage))
  const st0 = statements, w0 = writes, l0 = await lsn(), io0 = io(), c0 = cpuMs(), p0 = pgCpuMs()
  const lat: number[] = []
  for (let t = 1; t <= N; t++) lat.push(await turn(session, t))
  const loopPeak = peakRssMb(), cpuTurn = (cpuMs() - c0) / N, pgTurn = (pgCpuMs() - p0) / N, io1 = io(), l1 = await lsn(), st1 = statements, w1 = writes
  const file = session.sessionManager.getSessionFile()
  await session.dispose()
  await sql.end()
  fs.writeFileSync(join(dir, 'session'), file)
  const wal = await walDiff(l0, l1)
  const ts = await tableStats()
  const total = lat.reduce((a, b) => a + b, 0)
  console.log(JSON.stringify({
    harness: 'omp', version, bun: Bun.version, store: 'SqlSessionStorage (bun:sql, postgres)', turns: N,
    turn_p50_ms: quantile(lat, 0.5), turn_p90_ms: quantile(lat, 0.9), turn_p99_ms: quantile(lat, 0.99), total_ms: total,
    sql_statements_per_turn: (st1 - st0) / N, sql_writes_per_turn: (w1 - w0) / N, pg_rows_per_turn: ts.rows / N,
    wal_bytes_per_turn: wal / N, data_bytes: ts.bytes,
    write_bytes_per_turn: (io1.write_bytes - io0.write_bytes) / N, wchar_per_turn: (io1.wchar - io0.wchar) / N,
    model_calls: modelCalls, tool_calls: toolCalls, peak_rss_mb: peakRssMb(), peak_rss_loop_mb: loopPeak, cpu_ms_per_turn: cpuTurn, server_cpu_ms_per_turn: pgTurn, ready_ms: readyMs, session_file: file, table, load: os.loadavg()[0],
  }))
  await admin.end()
  process.exit(0)
} else if (cmd === 'resume') {
  const file = fs.readFileSync(join(dir, 'session'), 'utf8')
  const io0 = io(), st0 = statements, c0 = cpuMs()
  const started = performance.now()
  const storage = (storageRef = await SqlSessionStorage.create({ client: client as any, adapter: 'postgres', table }))
  const session = await openSession(await sdk.SessionManager.open(file, sessionsDir, storage))
  const before = session.state.messages.length
  const openMs = performance.now() - started
  const turnMs = await turn(session, 100000)
  const ms = performance.now() - started
  const done = sinceStart(), c1 = cpuMs()
  const io1 = io()
  if (before === 0) throw new Error('resumed only ' + before + ' messages')
  await session.dispose()
  await sql.end()
  console.log(JSON.stringify({
    harness: 'omp', version, process_to_ready_ms: readyMs, resumed_turn_ms: ms, open_ms: openMs, turn_only_ms: turnMs,
    process_to_turn_done_ms: done, resumed_messages: before, sql_statements: statements - st0,
    read_bytes: io1.read_bytes - io0.read_bytes, rchar: io1.rchar - io0.rchar, peak_rss_mb: peakRssMb(), resumed_turn_cpu_ms: c1 - c0, process_cpu_ms: c1, model_calls: modelCalls, load: os.loadavg()[0],
  }))
  await admin.end()
  process.exit(0)
}
