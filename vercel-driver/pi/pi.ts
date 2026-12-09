import * as fs from 'node:fs'
import * as os from 'node:os'
import { createRequire } from 'node:module'
import { answer, anthropicContextBytes, contextWindow, cpuMs, du, files, io, peakRssMb, prompt, quantile, tokensOf, toolName, toolOutput, toolPath } from '../workload.ts'

const T0 = performance.timeOrigin
const sinceStart = () => Date.now() - T0 // ms since process start (timeOrigin)
const argv = process.argv.slice(2)
const cmd = argv[0]
const opt = (k: string) => { const i = argv.indexOf('--' + k); return i < 0 ? undefined : argv[i + 1] }
const flag = (k: string) => argv.includes('--' + k)
const dir = opt('dir')!
if (!dir) throw new Error('--dir required')
const dataDir = dir + '/world'
if (cmd === 'run') fs.rmSync(dataDir, { recursive: true, force: true })
fs.mkdirSync(dataDir, { recursive: true })
process.env.WORKFLOW_LOCAL_DATA_DIR = dataDir

const { durableAgent, getWorld, isSettled } = await import('durable-harness')
const { piHarness } = await import('durable-harness/pi')
const { createAssistantMessageEventStream, createFauxCore } = await import('@earendil-works/pi-ai')

const req = createRequire(import.meta.url)
const ver = (p: string) => { try { return req(p + '/package.json').version } catch { try { return JSON.parse(fs.readFileSync(new URL('./node_modules/' + p + '/package.json', import.meta.url), 'utf8')).version } catch { return null } } }
const versions = Object.fromEntries(['durable-harness', '@workflow/world-local', '@workflow/core', '@earendil-works/pi-durable', '@earendil-works/pi-ai', '@earendil-works/pi-agent-core', '@earendil-works/chord'].map(p => [p, ver(p)]))

let toolCalls = 0, modelCalls = 0
const faux = createFauxCore({ api: 'anthropic-messages', provider: 'anthropic', models: [{ id: 'claude-sonnet-4-6', contextWindow, maxTokens: 8192 }] })
const zeroCost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
const streamFn = ((m: any, context: any) => {
  const n = ++modelCalls
  const out = createAssistantMessageEventStream()
  const inputTokens = tokensOf(anthropicContextBytes(context))
  if (inputTokens > contextWindow) {
    const message: any = {
      role: 'assistant',
      content: [],
      api: m.api,
      provider: m.provider,
      model: m.id,
      usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: zeroCost },
      stopReason: 'error',
      errorMessage: `prompt is too long: ${inputTokens} tokens > ${contextWindow} maximum`,
      timestamp: Date.now(),
    }
    queueMicrotask(() => {
      out.push({ type: 'start', partial: { ...message } })
      out.push({ type: 'error', reason: 'error', error: message })
      out.end(message)
    })
    return out
  }
  const last = context.messages[context.messages.length - 1]
  const isTool = last?.role !== 'toolResult'
  const block = isTool
    ? { type: 'toolCall', id: 'toolu_' + process.pid + '_' + n, name: toolName, arguments: { path: toolPath } }
    : { type: 'text', text: answer }
  const usage = { input: inputTokens, output: 50, cacheRead: 0, cacheWrite: 0, totalTokens: inputTokens + 50, cost: zeroCost }
  const message: any = { role: 'assistant', content: [block], api: m.api, provider: m.provider, model: m.id, usage, stopReason: isTool ? 'toolUse' : 'stop', timestamp: Date.now() }
  queueMicrotask(() => {
    const partial = { ...message, content: [] }
    out.push({ type: 'start', partial })
    if (isTool) {
      out.push({ type: 'toolcall_start', contentIndex: 0, partial })
      out.push({ type: 'toolcall_delta', contentIndex: 0, delta: JSON.stringify(block.arguments), partial })
      out.push({ type: 'toolcall_end', contentIndex: 0, toolCall: block, partial: message })
    } else {
      out.push({ type: 'text_start', contentIndex: 0, partial })
      out.push({ type: 'text_delta', contentIndex: 0, delta: answer, partial })
      out.push({ type: 'text_end', contentIndex: 0, content: answer, partial: message })
    }
    out.push({ type: 'done', reason: message.stopReason, message })
    out.end(message)
  })
  return out
}) as any

const readTool = {
  name: toolName,
  description: 'Read a file',
  inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
  replay: 'safe' as const,
  async execute(_input: any) { toolCalls++; return toolOutput },
}

const agent = durableAgent({
  harness: piHarness({ model: faux.getModel(), streamFn, tools: [readTool as any], systemPrompt: 'bench' }),
  ...(opt('durability') ? { durability: opt('durability') as any } : {}),
})
const world = await getWorld()
let stepsCompleted = 0
const stepWaiters: { target: number; resolve: () => void; reject: (err: Error) => void }[] = []
const noteEvents = (types: string[]) => {
  if (types.some(t => t === 'run_failed' || t === 'step_failed')) {
    const err = new Error('workflow failed: ' + types.join(','))
    for (const w of stepWaiters.splice(0)) w.reject(err)
    return
  }
  stepsCompleted += types.filter(t => t === 'step_completed').length
  for (let i = stepWaiters.length - 1; i >= 0; i--) if (stepsCompleted >= stepWaiters[i]!.target) stepWaiters.splice(i, 1)[0]!.resolve()
}
const ev = (world as any).events
const origCreate = ev.create.bind(ev)
ev.create = async (...a: any[]) => { const res = await origCreate(...a); noteEvents([a[1]?.eventType]); return res }
if (ev.createBatch) { const origBatch = ev.createBatch.bind(ev); ev.createBatch = async (...a: any[]) => { const res = await origBatch(...a); noteEvents((a[1] ?? []).map((e: any) => e?.eventType)); return res } }
const signal = process.argv.includes('--poll') ? 'poll' : 'world-event'
const readyMs = sinceStart()

const sleep1 = () => new Promise(r => setTimeout(r, 1))
// isSettled() alone is true between the submission landing and its first effect starting (no running effect yet),
// so a turn is settled only when both model calls of this turn ran AND isSettled holds.
async function turn(sessionId: string, text: string): Promise<number> {
  const target = modelCalls + 2
  const t = performance.now()
  if (signal === 'world-event') {
    const done = new Promise<void>((resolve, reject) => stepWaiters.push({ target: stepsCompleted + 3, resolve, reject }))
    await agent.sessions.send(sessionId, text)
    await done
    return performance.now() - t
  }
  const sub = await agent.sessions.send(sessionId, text)
  for (;;) {
    const state = await agent.sessions.inspect(sessionId)
    if (state.status === 'failed') throw new Error('session failed')
    if (modelCalls >= target && isSettled(state, sub)) return performance.now() - t
    await sleep1()
  }
}
async function worldStats(sessionId: string) {
  const state = await agent.sessions.inspect(sessionId)
  const evs = fs.existsSync(dataDir + '/events') ? fs.readdirSync(dataDir + '/events').flatMap(r => fs.readdirSync(dataDir + '/events/' + r)) : []
  return { world_events: state.eventCount, files: evs.length, state }
}
function countSteps(): number {
  let n = 0
  const base = dataDir + '/events'
  if (!fs.existsSync(base)) return 0
  for (const r of fs.readdirSync(base)) for (const f of fs.readdirSync(base + '/' + r)) if (JSON.parse(fs.readFileSync(base + '/' + r + '/' + f, 'utf8')).eventType === 'step_completed') n++
  return n
}

const nodeV = process.version
if (cmd === 'run') {
  const N = Number(opt('turns'))
  const { sessionId } = await agent.sessions.start()
  const io0 = io(), t0 = performance.now(), c0 = cpuMs()
  const lat: number[] = []
  for (let i = 1; i <= N; i++) lat.push(await turn(sessionId, prompt(i)))
  const total = performance.now() - t0, io1 = io(), cpuTurn = (cpuMs() - c0) / N, loopPeak = peakRssMb()
  const st = await worldStats(sessionId)
  await world.close?.()
  console.log(JSON.stringify({
    harness: 'pi-durable', versions, node: nodeV, mode: flag('mem') ? 'mem' : 'durable', durability: opt('durability') ?? 'on(default)',
    turns: N, turn_p50_ms: quantile(lat, 0.5), turn_p90_ms: quantile(lat, 0.9), turn_p99_ms: quantile(lat, 0.99), total_ms: total,
    world_events: st.world_events, events_per_turn: st.world_events / N, steps_per_turn: countSteps() / N,
    model_calls: modelCalls, tool_calls: toolCalls,
    data_bytes: du(dataDir), data_files: files(dataDir),
    write_bytes_per_turn: (io1.write_bytes - io0.write_bytes) / N, cancelled_write_bytes_per_turn: (io1.cancelled_write_bytes - io0.cancelled_write_bytes) / N, wchar_per_turn: (io1.wchar - io0.wchar) / N,
    peak_rss_mb: peakRssMb(), peak_rss_loop_mb: loopPeak, cpu_ms_per_turn: cpuTurn, session_id: sessionId, load: os.loadavg()[0],
  }))
  process.exit(0)
} else if (cmd === 'resume') {
  const S = opt('session')!
  const io0 = io(), c0 = cpuMs()
  const ms = await turn(S, prompt(100000))
  const done = sinceStart(), c1 = cpuMs()
  const io1 = io()
  const st = await worldStats(S)
  console.log(JSON.stringify({
    process_to_ready_ms: readyMs, resumed_turn_ms: ms, process_to_turn_done_ms: done,
    read_bytes: io1.read_bytes - io0.read_bytes, rchar: io1.rchar - io0.rchar, // io0 taken after ready; see rchar_total for since-process-start
    rchar_total: io1.rchar, read_bytes_total: io1.read_bytes,
    peak_rss_mb: peakRssMb(), resumed_turn_cpu_ms: c1 - c0, process_cpu_ms: c1, world_events: st.world_events, model_calls: modelCalls, tool_calls: toolCalls, load: os.loadavg()[0],
  }))
  process.exit(0)
}
