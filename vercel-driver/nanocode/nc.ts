import * as fs from 'node:fs'
import * as path from 'node:path'
import * as W from '../workload.ts'
import * as K from './kinds.ts'
import * as os from 'node:os'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const root = path.resolve(process.env.NANOCODE_TS ?? path.join(os.homedir(), 'cmp/nanocode-ts'))
const Root = {
  resolve: (name: string) => pathToFileURL(createRequire(path.join(root, 'package.json')).resolve(name)).href,
  src: (file: string) =>
    pathToFileURL(process.env.NANOCODE_SOURCE === '1' ? path.join(root, 'src', file) : path.join(root, 'dist', file.replace(/\.ts$/, '.js'))).href,
}

const args = process.argv.slice(2)
const flag = (name: string) => {
  const at = args.indexOf('--' + name)
  return at < 0 ? undefined : args[at + 1]
}
const has = (name: string) => args.includes('--' + name)
const command = args[0] as 'run' | 'resume'
const dir = path.resolve(flag('dir') ?? 'output/bench/run')
const turns = Number(flag('turns') ?? 100)
const gates = has('gates')
const provider = flag('provider') ?? 'claude'
const gateway = has('gateway')
const handed = has('hand')
const channel = 'benchhandchannel0001'
const toolName = W.toolName
const lingerMs = Number(flag('linger-ms') ?? 2000)
const replicaBytes = Number(flag('replica-bytes') ?? 1073741824)
const batchMs = flag('batch-ms') === undefined ? undefined : Number(flag('batch-ms'))
const rotateFlag = flag('rotate-events')
const rotateGrowth = flag('rotate-growth') === undefined ? undefined : Number(flag('rotate-growth'))
const durability = (flag('durability') ?? 'on') as 'on' | 'strict'
const packageVersion = (name: string): string | undefined => {
  const file = path.join(root, 'node_modules', name, 'package.json')
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).version : undefined
}
const worldTarget = process.env.WORKFLOW_TARGET_WORLD ?? 'local'
const worldName = worldTarget === 'local' ? '@workflow/world-local ' + packageVersion('@workflow/world-local') : worldTarget
const durableHarness = packageVersion('durable-harness')
const wasm = path.resolve(root, flag('wasm') ?? (has('gates-module') ? 'dist/nanocode_wasm_gates.wasm' : 'dist/nanocode_wasm.wasm'))
if (command === 'run') fs.rmSync(dir, { recursive: true, force: true })
fs.mkdirSync(dir, { recursive: true })
process.env.WORKFLOW_LOCAL_DATA_DIR = path.join(dir, 'world')

const t0 = performance.now()
const [{ durableAgent, getWorld, isSettled }, Harness, Journal, Hand, Hands] = await Promise.all([
  import(Root.resolve('durable-harness')),
  import(Root.src('vercel/Harness.ts')),
  import(Root.src('vercel/Journal.ts')),
  import(Root.src('Hand.ts')),
  import(Root.src('vercel/Hands.ts')),
])
// A gate session rotates to a new Workflow run every Harness.defaultRotateEvents world events (400), as the shipped
// Vercel App does (src/vercel/App.ts): an unrotated run stops at world's 25,000 events (DEFAULT_MAX_EVENTS_PER_RUN),
// about 6,000 turns. --rotate-events 0 measures the unrotated run.
const rotateEvents = (gates ? Number(rotateFlag ?? Harness.defaultRotateEvents) : Number(rotateFlag ?? 0)) || 0
if (gates && !rotateEvents && rotateFlag === undefined && command === 'run' && turns > 5000)
  throw new Error('this nanocode-ts has no Harness.defaultRotateEvents, and an unrotated run of ' + turns + " turns passes world's 25,000 events per run")

let calls = 0
const mock = K.model(provider)
let modelBytes = 0
const firstBodies: string[] = []
const dispatch = async (request: { body: Uint8Array; endpoint: string }) => {
  modelBytes += request.body.byteLength
  const guarded = mock.guard(request.body, calls, request.endpoint)
  if (guarded) {
    calls++
    return guarded
  }
  if (provider !== 'claude' || handed || process.env.NC_DUMP) {
    const parsed = JSON.parse(new TextDecoder().decode(request.body))
    if (process.env.NC_DUMP && firstBodies.length < 3) {
      firstBodies.push(request.endpoint + ' ' + JSON.stringify(parsed))
      fs.writeFileSync(path.join(dir, 'bodies.txt'), firstBodies.join('\n\n'))
    }
    const turn = mock.turn(parsed, (_previous, result) => (result ? 'answer' : 'read'))
    const n = calls++
    return handed
      ? mock.reply(parsed, n, turn.step, 'exec', K.cell(toolName, { path: W.toolPath }), W.answer, request.body.byteLength)
      : mock.reply(parsed, n, turn.step, toolName, { path: W.toolPath }, W.answer, request.body.byteLength)
  }
  const tail = new TextDecoder().decode(request.body.subarray(Math.max(0, request.body.byteLength - 65536)))
  const user = tail.lastIndexOf('"role":"user"')
  const result = user >= 0 && tail.indexOf('"tool_result"', user) >= 0
  const body = { model: /"model":"([^"]*)"/.exec(new TextDecoder().decode(request.body.subarray(0, 4096)))?.[1] }
  if (process.env.CHECK_MOCK) {
    const whole = JSON.parse(new TextDecoder().decode(request.body))
    const last = whole.messages.at(-1)
    const exact = Array.isArray(last.content) && last.content.some((b: { type: string }) => b.type === 'tool_result')
    if (exact !== result || whole.model !== body.model) throw new Error('mock shortcut disagrees with the parsed body')
  }
  const n = calls++
  return mock.reply(body, n, result ? 'answer' : 'read', toolName, { path: W.toolPath }, W.answer, request.body.byteLength)
}

const read = {
  name: W.toolName,
  description: 'Reads a file.',
  inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false },
  replay: 'safe' as const,
  ...(gates ? { effect: 'none' as const } : {}),
  async execute() {
    return W.toolOutput
  },
}

const settledWaiters: (() => void)[] = []
const reports: unknown[] = []
const module = WebAssembly.compile(fs.readFileSync(wasm))
const harness = Harness.create({
  name: 'nanocode-bench',
  codeMode: false,
  workspace: false,
  subagents: has('subagents'),
  provider,
  model: provider === 'codex' ? 'gpt-5.4-mini' : 'claude-sonnet-4-6',
  ...(gateway ? {} : { endpoint: provider === 'codex' ? 'https://ai-gateway.vercel.sh/v1' : 'https://ai-gateway.vercel.sh/v1/messages' }),
  dispatch: dispatch as never,
  module: () => module,
  tools: handed ? [] : [read as never],
  ...(handed ? { hands: { name: 'bench' } } : {}),
  durability,
  ...(batchMs === undefined ? {} : { batchMs }),
  ...(lingerMs ? { lingerMs } : {}),
  ...(replicaBytes ? { replicas: Journal.replicas({ bytes: replicaBytes }) } : {}),
  ...(gates
    ? {
        gateLog: {
          retainedTurns: Number(flag('retained') ?? 8),
          ...(has('durable-subagents') ? { durableSubagents: true } : {}),
          ...(rotateEvents ? { rotate: { events: rotateEvents, ...(rotateGrowth ? { growth: rotateGrowth } : {}), ...(has('rotate-carry') ? { carry: true } : has('no-rotate-carry') ? { carry: false } : {}), sessions: () => agent.sessions } } : {}),
        },
      }
    : {}),
  report: (report) => {
    reports.push(report)
    if (report.outcome === 'settled') for (const resolve of settledWaiters.splice(0)) resolve()
  },
} as never)
const agent = durableAgent({ harness, durability: 'strict' } as never) as any
const world = await getWorld()
const ready = performance.now()

const head = (sessionId: string): Promise<string> => (rotateEvents ? Harness.head(world, sessionId) : Promise.resolve(sessionId))

const send = async (sessionId: string, text: string): Promise<string> => {
  for (;;) {
    try {
      return await agent.sessions.send(await head(sessionId), text)
    } catch (error) {
      if (!rotateEvents || !['HookNotFoundError', 'RunExpiredError'].includes((error as Error).name)) throw error
    }
  }
}

const chain = async (sessionId: string) => {
  const states = []
  for (let id: string | undefined = sessionId; id; ) {
    const state = await agent.sessions.inspect(id)
    states.push(state)
    const run = await world.runs.get(id, { resolveData: 'all' })
    id = run.status === 'completed' ? run.output?.successor : undefined
  }
  return states
}

let hand: { close(): void } | undefined
const handOn = async (sessionId: string) => {
  if (!handed) return
  const full = await WebAssembly.compile(fs.readFileSync(path.resolve(root, 'dist/nanocode_wasm.wasm')))
  hand = await K.attachHand({ Hand, Hands, getWorld, module: full, sessionId, channel, tools: [{ name: toolName, effect: 'idempotent', properties: { path: { type: 'string' } }, execute: async () => W.toolOutput }] })
}

const settled = async (sessionId: string, submission: string) => {
  for (;;) {
    const state = await agent.sessions.inspect(await head(sessionId))
    if (state.status === 'failed') throw new Error('session failed: ' + state.failure?.message)
    const own = state.submissions.some((s: { id: string }) => s.id === submission)
    if (state.status === 'running' && isSettled(state, own ? submission : undefined) && Harness.isIdle(state, { batches: Journal.count(state) })) return state
    await new Promise<void>((resolve) => {
      settledWaiters.push(resolve)
      setTimeout(resolve, 20)
    })
  }
}

const turnOnce = async (sessionId: string, n: number) => {
  const started = performance.now()
  const done = new Promise<void>((resolve) => settledWaiters.push(resolve))
  const submission = await send(sessionId, W.prompt(n))
  await done
  const ms = performance.now() - started
  return { ms, submission }
}

const io0 = W.io()
if (command === 'run') {
  const { sessionId } = await agent.sessions.start(handed ? { config: { hand: channel } } : undefined)
  await handOn(sessionId)
  const times: number[] = []
  let last = ''
  const ioStart = W.io(), c0 = W.cpuMs()
  for (let n = 1; n <= turns; n++) {
    const { ms, submission } = await turnOnce(sessionId, n)
    times.push(ms)
    last = submission
  }
  const ioEnd = W.io(), cpuTurn = (W.cpuMs() - c0) / turns, loopPeak = W.peakRssMb()
  const total = times.reduce((a, b) => a + b, 0)
  const writeBytes = ioEnd.write_bytes - ioStart.write_bytes
  const compactions = K.counts.compactions, requests = calls
  const rawPayload = W.rawPayloadBytes(turns, compactions)
  const semanticPayload = W.semanticPayloadBytes(turns, compactions)
  await settled(sessionId, last)
  const states = await chain(sessionId)
  const eventCount = states.reduce((a: number, s: { eventCount: number }) => a + s.eventCount, 0)
  const steps = states.reduce((a: number, s: { effectOrder: unknown[] }) => a + s.effectOrder.length, 0)
  if (Journal.load) for (const s of states) await Journal.load(world, s)
  const batches = states.flatMap((s: unknown) => Journal.committed(s as never))
  const sqlBatches = batches.length
  const transactions = batches.flat()
  const statements = transactions.reduce((a: number, t: { statements: unknown[] }) => a + t.statements.length, 0)
  await new Promise((r) => setTimeout(r, lingerMs + 200))
  await world.close?.()
  const out = {
    harness: 'nanocode-ts/vercel', world: worldName, durable_harness: durableHarness, mode: gates ? 'gates' : 'journal', provider, gateway, hand: handed, durability, linger_ms: lingerMs, batch_ms: batchMs ?? 500, replica_bytes: replicaBytes,
    node: process.version, turns, session_id: sessionId,
    turn_p50_ms: W.quantile(times, 0.5), turn_p90_ms: W.quantile(times, 0.9), turn_p99_ms: W.quantile(times, 0.99), total_ms: total,
    world_events: eventCount, events_per_turn: eventCount / turns, steps_per_turn: steps / turns, runs: states.length,
    rotate_events: rotateEvents || undefined, head_events: states.at(-1).eventCount,
    sql_batches_per_turn: sqlBatches / turns, sql_transactions_per_turn: transactions.length / turns, sql_statements_per_turn: statements / turns,
    data_bytes: W.du(path.join(dir, 'world')), data_files: W.files(path.join(dir, 'world')),
    write_bytes_per_turn: (ioEnd.write_bytes - ioStart.write_bytes) / turns, cancelled_write_bytes_per_turn: (ioEnd.cancelled_write_bytes - ioStart.cancelled_write_bytes) / turns, wchar_per_turn: (ioEnd.wchar - ioStart.wchar) / turns,
    compactions, model_requests: requests, raw_payload_bytes: rawPayload, semantic_payload_bytes: semanticPayload, write_amp: rawPayload > 0 ? Math.round((writeBytes / rawPayload) * 1000) / 1000 : null,
    model_body_bytes_per_turn: modelBytes / turns,
    peak_rss_mb: W.peakRssMb(), peak_rss_loop_mb: loopPeak, cpu_ms_per_turn: cpuTurn, ready_ms: ready - t0,
  }
  fs.writeFileSync(path.join(dir, 'session'), sessionId)
  console.log(JSON.stringify(out))
  process.exit(0)
} else {
  const sessionId = flag('session') ?? fs.readFileSync(path.join(dir, 'session'), 'utf8')
  await handOn(sessionId)
  const opened = performance.now(), c0 = W.cpuMs()
  const { ms, submission } = await turnOnce(sessionId, 100000)
  const state = await settled(sessionId, submission)
  const end = performance.now(), c1 = W.cpuMs()
  const io1 = W.io()
  const drive = reports.filter((r: any) => r.outcome === 'settled').at(-1) as any
  await world.close?.()
  console.log(JSON.stringify({
    harness: 'nanocode-ts/vercel', world: worldName, durable_harness: durableHarness, mode: gates ? 'gates' : 'journal', provider, gateway, hand: handed, node: process.version,
    process_to_ready_ms: performance.timeOrigin ? ready : ready, import_ms: ready - t0, inspect_ms: opened - ready,
    resumed_turn_ms: ms, process_to_turn_done_ms: end,
    replay_ms: drive?.replay_ms, replayed_batches: drive?.journal?.replayed_batches, open_ms: drive?.open_ms,
    read_bytes: io1.read_bytes - io0.read_bytes, rchar: io1.rchar - io0.rchar, model_requests: calls,
    world_events: state.eventCount, peak_rss_mb: W.peakRssMb(), resumed_turn_cpu_ms: c1 - c0, process_cpu_ms: c1,
  }))
  process.exit(0)
}
