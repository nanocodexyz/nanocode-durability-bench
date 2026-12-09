import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import * as W from '../workload.ts'
import * as K from '../nanocode/kinds.ts'

const args = process.argv.slice(2)
const flag = (name: string) => {
  const at = args.indexOf('--' + name)
  return at < 0 ? undefined : args[at + 1]
}
const has = (name: string) => args.includes('--' + name)
const root = path.resolve(flag('root')!)
const resolve = (name: string) => pathToFileURL(createRequire(path.join(root, 'package.json')).resolve(name)).href
const src = (file: string) =>
  pathToFileURL(fs.existsSync(path.join(root, 'src', file)) && process.env.NANOCODE_SOURCE === '1' ? path.join(root, 'src', file) : path.join(root, 'dist', file.replace(/\.ts$/, '.js'))).href
const dir = path.resolve(flag('dir')!)
const label = flag('label') ?? 'run'
const turns = Number(flag('turns') ?? 1)
const gates = has('gates')
const charges = has('charges')
const wasm = path.resolve(flag('wasm') ?? path.join(root, 'dist/nanocode_wasm.wasm'))
const provider = flag('provider') ?? 'claude'
const gateway = has('gateway')
const handed = has('hand')
const channel = 'benchhandchannel0001'
process.env.WORKFLOW_LOCAL_DATA_DIR = path.join(dir, 'world')

const t0 = performance.now()
const [{ durableAgent, getWorld, isSettled }, Harness, Journal, Hand, Hands] = await Promise.all([
  import(resolve('durable-harness')),
  import(src('vercel/Harness.ts')),
  import(src('vercel/Journal.ts')),
  import(src('Hand.ts')),
  import(src('vercel/Hands.ts')),
])

const requestsFile = path.join(dir, `requests.${label}.jsonl`)
const wall = (s: string) => s.replace(/Wall time \d+(\.\d+)? seconds/g, 'Wall time T seconds')
const text = (c: any): string => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p: any) => (typeof p === 'string' ? p : p.text ?? (typeof p.content === 'string' ? p.content : text(p.content)) ?? '')).join('') : '')
const normal = (messages: any[]) => {
  const ids = new Map<string, number>()
  const id = (value: string) => {
    if (!ids.has(value)) ids.set(value, ids.size)
    return 'id' + ids.get(value)
  }
  return messages.map((m) => ({
    role: m.role,
    content: (typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content).map((b: any) =>
      b.type === 'text' ? { type: 'text', text: b.text }
      : b.type === 'tool_use' ? { type: 'tool_use', id: id(b.id), name: b.name, input: b.input }
      : b.type === 'tool_result' ? { type: 'tool_result', id: id(b.tool_use_id), text: wall(text(b.content)), error: b.is_error === true }
      : { type: b.type }),
  })).map((m) => ({ ...m, content: m.content.filter((b: any) => !(b.type === 'text' && b.text === '')) }))
}
const normalCodex = (input: any[]) => {
  const ids = new Map<string, number>()
  const id = (value: string) => {
    if (!ids.has(value)) ids.set(value, ids.size)
    return 'id' + ids.get(value)
  }
  return input.map((i: any) =>
    i.type === 'function_call' || i.type === 'custom_tool_call' ? { type: 'call', id: id(i.call_id), name: i.name, input: i.input ?? i.arguments }
    : i.type === 'function_call_output' || i.type === 'custom_tool_call_output' ? { type: 'output', id: id(i.call_id), text: wall(text(i.output)) }
    : i.role ? { role: i.role, text: text(i.content) }
    : { type: i.type })
}
const mock = K.model(provider)
let calls = 0
const sse = (events: [string, unknown][]) =>
  new Response(events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream', 'request-id': 'req_mock' } })
const dispatch = async (request: { body: Uint8Array; endpoint?: string }) => {
  const guarded = mock.guard(request.body, calls, request.endpoint)
  if (guarded) {
    calls++
    return guarded
  }
  const body = JSON.parse(new TextDecoder().decode(request.body))
  if (provider !== 'claude' || handed) {
    const seen = mock.turn(body, (previous, result) => (charges ? (!result ? 'charge' : previous === 'charge' ? 'read' : 'answer') : !result ? 'read' : 'answer'))
    fs.appendFileSync(requestsFile, JSON.stringify({ pid: process.pid, turn: seen.turn, step: seen.step, messages: provider === 'codex' ? normalCodex(body.input ?? []) : normal(body.messages), result: seen.result?.slice(0, 160) }) + '\n')
    const n = calls++
    const input = seen.step === 'charge' ? { turn: seen.turn } : { path: W.toolPath }
    const answer = charges ? 'done ' + seen.turn : W.answer
    return handed ? mock.reply(body, n, seen.step, 'exec', K.cell(seen.step, input), answer, request.body.byteLength) : mock.reply(body, n, seen.step, seen.step === 'charge' ? 'charge' : W.toolName, input, answer, request.body.byteLength)
  }
  const messages = body.messages as { role: string; content: any }[]
  const last = messages.at(-1)!
  const result = Array.isArray(last.content) ? last.content.find((b: any) => b.type === 'tool_result') : undefined
  const prompts = messages.filter((m) => m.role === 'user' && !(Array.isArray(m.content) && m.content.some((b: any) => b.type === 'tool_result'))).map((m) => text(m.content))
  const turn = Number(/^Turn (\d+):/.exec(prompts.at(-1) ?? '')?.[1] ?? 0)
  const prev = [...messages].reverse().find((m) => m.role === 'assistant')
  const prevTool = prev && Array.isArray(prev.content) ? prev.content.find((b: any) => b.type === 'tool_use')?.name : undefined
  const step = charges ? (!result ? 'charge' : prevTool === 'charge' ? 'read' : 'answer') : (!result ? 'read' : 'answer')
  fs.appendFileSync(requestsFile, JSON.stringify({ pid: process.pid, turn, step, messages: normal(messages), result: result ? text(result.content).slice(0, 160) : undefined }) + '\n')
  const n = calls++
  const block = step === 'answer'
    ? [{ type: 'text', text: '' }, { type: 'text_delta', text: charges ? 'done ' + turn : W.answer }]
    : [{ type: 'tool_use', id: `toolu_${process.pid}_${n}`, name: step, input: {} }, { type: 'input_json_delta', partial_json: JSON.stringify(step === 'charge' ? { turn } : { path: W.toolPath }) }]
  const inputTokens = W.tokensOf(request.body.byteLength)
  return sse([
    ['message_start', { type: 'message_start', message: { id: 'msg_' + n, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: 0 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: block[0] }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: block[1] }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: step === 'answer' ? 'end_turn' : 'tool_use', stop_sequence: null }, usage: { output_tokens: charges ? 4 : 64 } }],
    ['message_stop', { type: 'message_stop' }],
  ])
}
const charge = {
  name: 'charge', description: 'Charges an order.', replay: 'never' as const,
  inputSchema: { type: 'object', properties: { turn: { type: 'number' } }, required: ['turn'], additionalProperties: false },
  async execute(input: { turn: number }, io: { stepId?: string }) {
    fs.appendFileSync(path.join(dir, 'ledger.jsonl'), JSON.stringify({ turn: input.turn, pid: process.pid, step: io.stepId }) + '\n')
    await new Promise((r) => setTimeout(r, 30))
    return 'charged for turn ' + input.turn
  },
}
const read = {
  name: W.toolName, description: 'Reads a file.', replay: 'safe' as const,
  inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false },
  async execute() { return W.toolOutput },
}
const reports: any[] = []
const waiters: (() => void)[] = []
const module = WebAssembly.compile(fs.readFileSync(wasm))
const harness = Harness.create({
  name: charges ? 'nanocode-kill' : 'nanocode-bench', codeMode: false, workspace: false, subagents: false, provider, model: provider === 'codex' ? 'gpt-5.4-mini' : 'claude-sonnet-4-6',
  ...(gateway ? {} : { endpoint: provider === 'codex' ? 'https://ai-gateway.vercel.sh/v1' : 'https://ai-gateway.vercel.sh/v1/messages' }),
  dispatch: dispatch as never, module: () => module,
  tools: (handed ? [] : charges ? [charge, read] : [read]) as never,
  ...(handed ? { hands: { name: 'bench' } } : {}),
  lingerMs: Number(flag('linger-ms') ?? 0) || undefined, replicas: Journal.replicas({ bytes: 1 << 30 }),
  ...(gates ? { gateLog: { retainedTurns: 8 } } : {}),
  report: (report: any) => { reports.push(report); fs.appendFileSync(path.join(dir, `reports.${label}.jsonl`), JSON.stringify({ pid: process.pid, ...report, models: undefined }) + '\n'); if (report.outcome === 'settled') for (const r of waiters.splice(0)) r() },
} as never)
const agent = durableAgent({ harness, durability: 'strict' } as never) as any
const world = await getWorld()
const ready = performance.now()
const sessionId = fs.readFileSync(path.join(dir, 'session'), 'utf8')
if (handed)
  await K.attachHand({ Hand, Hands, getWorld, module: await WebAssembly.compile(fs.readFileSync(path.join(path.dirname(wasm), 'nanocode_wasm.wasm'))), sessionId, channel, tools: [
    ...(charges ? [{ name: 'charge', effect: 'external' as const, properties: { turn: { type: 'number' } }, execute: (input: any) => charge.execute(input, {}) }] : []),
    { name: W.toolName, effect: 'idempotent' as const, properties: { path: { type: 'string' } }, execute: () => read.execute() },
  ] })
const quiet = (state: any) => state.effectOrder.every((r: any) => r.status !== 'running')
const idle = async (id?: string) => {
  for (;;) {
    const s = await agent.sessions.inspect(sessionId)
    if (s.status === 'failed') throw new Error('failed: ' + s.failure?.message)
    if (quiet(s) && Harness.isIdle(s, { batches: Journal.count(s) }) && !(id && Harness.waiting(s).some((w: any) => w.id === id))) return s
    await new Promise<void>((r) => { waiters.push(r); setTimeout(r, 250) })
  }
}
const fast = has('fast')
let state: any = fast ? undefined : await agent.sessions.inspect(sessionId)
const recovering = fast ? false : !(quiet(state) && Harness.isIdle(state, { batches: Journal.count(state) }))
if (recovering) state = await idle()
const recovered = performance.now()
let sent = fast ? Number(flag('prompts')) : state.submissions.filter((s: any) => s.kind === 'prompt').length
process.stdout.write('')
fs.writeFileSync(path.join(dir, `ready.${label}`), String(process.pid))
const times: number[] = []
const until = flag('until') === undefined ? sent + turns : Number(flag('until'))
for (let k = 0; sent < until; k++) {
  const n = sent + 1
  const started = performance.now()
  const done = new Promise<void>((r) => waiters.push(r))
  const id = await agent.sessions.send(sessionId, W.prompt(n))
  sent = n
  await done
  times.push(performance.now() - started)
  if (!fast) state = await idle(id)
  fs.appendFileSync(path.join(dir, `acked.${label}.jsonl`), JSON.stringify({ pid: process.pid, turn: n }) + '\n')
}
const end = performance.now()
const peak = W.peakRssMb()
if (fast) state = await agent.sessions.inspect(sessionId)
await world.close?.()
const migration = reports.find((r) => r.migration)?.migration
console.log(JSON.stringify({
  label, gates, pid: process.pid, recovering, turns, import_ms: ready - t0, recover_ms: recovered - ready,
  first_turn_ms: times[0], turn_p50_ms: W.quantile(times, 0.5), process_to_first_turn_done_ms: ready + (recovered - ready) + (times[0] ?? 0),
  process_ms: end, migration, first_report: reports.find((r) => r.outcome !== 'idle') && { replay_ms: reports.find((r) => r.outcome !== 'idle').replay_ms, open_ms: reports.find((r) => r.outcome !== 'idle').open_ms, journal: reports.find((r) => r.outcome !== 'idle').journal },
  batches: Journal.count(state), base: Journal.base?.(state) ?? null,
  base_batches: Array.from({ length: Journal.count(state) }, (_, n) => (state.effects.get('sql:' + n)?.input as any)?.base).filter(Boolean).length,
  prompts: state.submissions.filter((s: any) => s.kind === 'prompt').length, events: state.eventCount, peak_rss_mb: peak,
}))
process.exit(0)

