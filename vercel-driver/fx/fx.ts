// fx (libfx, vercel-labs/fx) on the Workflow local World, the same engine Vercel Workflow runs locally: workload.ts
// (2 mock model calls and 1 replay-safe read per turn, 200 / 1,200 / 300 bytes), measured like pi/pi.ts and nanocode/nc.ts.
// Durability: libfx/durable-local local({ dir }), the local twin libfx ships for libfx/durable-vercel vercel() (sessions
// in Vercel's World); it bundles @workflow/world-local. Mock model: libfx's custom OpenAI-compatible provider with
// fetch replaced by an in-process SSE response (no socket).
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { answer, compactSummary, contextWindow, cpuMs, du, files, io, openaiTooLong, peakRssMb, prompt, quantile, tokensOf, toolName, toolOutput, toolPath } from '../workload.ts'

const T0 = performance.timeOrigin
const sinceStart = () => Date.now() - T0
const argv = process.argv.slice(2)
const cmd = argv[0]
const opt = (k: string) => { const i = argv.indexOf('--' + k); return i < 0 ? undefined : argv[i + 1] }
const dir = path.resolve(opt('dir') ?? '')
if (!opt('dir')) throw new Error('--dir required')
const dataDir = dir + '/world'
if (cmd === 'run') fs.rmSync(dataDir, { recursive: true, force: true })
fs.mkdirSync(dataDir, { recursive: true })

const { createFxAgent } = await import('libfx')
const { local } = await import('libfx/durable-local')
const version = JSON.parse(fs.readFileSync(new URL('./node_modules/libfx/package.json', import.meta.url), 'utf8')).version

const enc = new TextEncoder()
const chunk = (delta: unknown, finish: string | null, usage?: Record<string, number>) => 'data: ' + JSON.stringify({
  id: 'chatcmpl-mock', object: 'chat.completion.chunk', created: 0, model: 'mock',
  choices: [{ index: 0, delta, finish_reason: finish }], ...(usage ? { usage } : {}),
}) + '\n\n'
const ARGS = JSON.stringify({ path: toolPath })
const makeSse = (delta: unknown, finish: string, inputTokens: number) =>
  enc.encode(chunk(delta, null) + chunk({}, finish, { prompt_tokens: inputTokens, completion_tokens: 50, total_tokens: inputTokens + 50 }) + 'data: [DONE]\n\n')
let curTurn = 0, modelCalls = 0, compactCalls = 0, toolCalls = 0, modelBytes = 0
const mockFetch = async (url: string, init: any) => {
  if (!String(url).endsWith('/chat/completions')) throw new Error('mock: unexpected request ' + url)
  const bytes = typeof init.body === 'string' ? Buffer.byteLength(init.body) : init.body.byteLength
  const body = typeof init.body === 'string' ? init.body : new TextDecoder().decode(init.body)
  modelBytes += bytes
  const inputTokens = tokensOf(bytes)
  if (inputTokens > contextWindow) {
    return new Response(openaiTooLong, { status: 400, headers: { 'content-type': 'application/json' } })
  }
  modelCalls++
  const at = body.lastIndexOf('"role":"')
  const isCompaction =
    body.indexOf('"tools":[', at) === -1 ||
    body.indexOf('You write compaction notes', at) !== -1 ||
    body.indexOf('stand in for the earlier compacted conversation', at) !== -1
  if (isCompaction) {
    compactCalls++
    return new Response(makeSse({ role: 'assistant', content: compactSummary }, 'stop', inputTokens), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }
  const isTool = at >= 0 && body.slice(at + 8, at + 12) === 'tool'
  const sse = isTool
    ? makeSse({ role: 'assistant', content: answer }, 'stop', inputTokens)
    : makeSse({ role: 'assistant', content: null, tool_calls: [{ index: 0, id: 'toolu_' + curTurn + '_' + modelCalls, type: 'function', function: { name: toolName, arguments: ARGS } }] }, 'tool_calls', inputTokens)
  return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}
const readTool = {
  name: toolName, description: 'Read a file', idempotent: true,
  inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
  execute: async () => { toolCalls++; return toolOutput },
}
const agent = createFxAgent({
  provider: { name: 'mock', baseUrl: 'http://localhost:9/v1', models: { mock: { contextWindow, maxOutputTokens: 32000, supportsToolUse: true, supportsVision: false } } },
  model: 'mock', fetch: mockFetch as never, modelCatalog: [], tools: [readTool as never],
  durability: local({ dir: dataDir }),
} as never) as any
const readyMs = sinceStart()

async function turn(session: any, t: number, onAccepted?: (a: any) => void): Promise<number> {
  curTurn = t
  const calls = modelCalls, compacts = compactCalls
  const started = performance.now()
  const run = session.prompt(prompt(t), { messageId: 'turn-' + t })
  if (onAccepted) run.accepted.then(onAccepted)
  let text = ''
  for await (const ev of run) if (ev.type === 'text_delta') text += ev.delta
  const result = await run.result
  const ms = performance.now() - started
  if (result.stopReason !== 'end_turn' || text !== answer || modelCalls - calls < 2 || (compactCalls === compacts && modelCalls - calls !== 2)) throw new Error('turn ' + t + ': ' + result.stopReason + ', ' + (modelCalls - calls) + ' calls')
  return ms
}
const worldEvents = () => { const b = dataDir + '/events'; return fs.existsSync(b) ? fs.readdirSync(b).reduce((n, r) => n + fs.readdirSync(b + '/' + r).length, 0) : 0 }
const worldSteps = () => { const b = dataDir + '/steps'; return fs.existsSync(b) ? fs.readdirSync(b).reduce((n, r) => n + fs.readdirSync(b + '/' + r).length, 0) : 0 }

if (cmd === 'run') {
  const N = Number(opt('turns'))
  const session = agent.session()
  let sessionId = ''
  const io0 = io(), c0 = cpuMs()
  const lat: number[] = []
  for (let t = 1; t <= N; t++) lat.push(await turn(session, t, t === 1 ? (a) => { sessionId = a.sessionId } : undefined))
  const io1 = io(), cpuTurn = (cpuMs() - c0) / N, loopPeak = peakRssMb()
  const total = lat.reduce((a, b) => a + b, 0)
  await agent.close()
  fs.writeFileSync(dir + '/session', sessionId)
  const events = worldEvents()
  console.log(JSON.stringify({
    harness: 'fx', version, node: process.version, durability: 'local (libfx/durable-local)', turns: N,
    turn_p50_ms: quantile(lat, 0.5), turn_p90_ms: quantile(lat, 0.9), turn_p99_ms: quantile(lat, 0.99), total_ms: total,
    world_events: events, events_per_turn: events / N, steps_per_turn: worldSteps() / N, model_calls: modelCalls, tool_calls: toolCalls,
    data_bytes: du(dataDir), data_files: files(dataDir),
    write_bytes_per_turn: (io1.write_bytes - io0.write_bytes) / N, cancelled_write_bytes_per_turn: (io1.cancelled_write_bytes - io0.cancelled_write_bytes) / N, wchar_per_turn: (io1.wchar - io0.wchar) / N,
    model_body_bytes_per_turn: modelBytes / N, peak_rss_mb: peakRssMb(), peak_rss_loop_mb: loopPeak, cpu_ms_per_turn: cpuTurn, ready_ms: readyMs, session_id: sessionId, load: os.loadavg()[0],
  }))
  process.exit(0)
} else if (cmd === 'resume') {
  const S = opt('session') ?? fs.readFileSync(dir + '/session', 'utf8')
  const io0 = io(), c0 = cpuMs()
  const session = agent.session(S)
  const ms = await turn(session, 100000)
  const done = sinceStart(), c1 = cpuMs()
  const io1 = io()
  await agent.close()
  console.log(JSON.stringify({
    harness: 'fx', version, process_to_ready_ms: readyMs, resumed_turn_ms: ms, process_to_turn_done_ms: done,
    read_bytes: io1.read_bytes - io0.read_bytes, rchar: io1.rchar - io0.rchar, rchar_total: io1.rchar,
    peak_rss_mb: peakRssMb(), resumed_turn_cpu_ms: c1 - c0, process_cpu_ms: c1, world_events: worldEvents(), model_calls: modelCalls, tool_calls: toolCalls, load: os.loadavg()[0],
  }))
  process.exit(0)
}
