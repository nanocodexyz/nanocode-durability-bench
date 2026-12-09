import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as W from '../workload.ts'
import * as K from './kinds.ts'

// Durable subagents on the gate log: turn 1 spawns child A (it answers), turn 2 spawns child B
// whose model call never returns, and the process is SIGKILLed while B is in flight. A new
// process lists the subagents from a cold runtime (no warm one exists), then a third process
// sends turn 3, which messages A again; B's open turn resumes. Pass: the cold list holds A
// (completed) and B, and after turn 3 A answered again and B completed.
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
const dir = path.resolve(flag('dir') ?? 'output/bench/subkill')
const provider = flag('provider') ?? 'claude'
const durable = !args.includes('--memory-children')
const phase = args[0]
const log = (file: string, value: unknown) => fs.appendFileSync(path.join(dir, file), JSON.stringify(value) + '\n')
const lines = (file: string) => (fs.existsSync(path.join(dir, file)) ? fs.readFileSync(path.join(dir, file), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])

if (phase === 'spawn' || phase === 'list' || phase === 'continue') await child(phase)
else await orchestrate()

async function child(phase: 'spawn' | 'list' | 'continue') {
  process.env.WORKFLOW_LOCAL_DATA_DIR = path.join(dir, 'world')
  const [{ durableAgent, getWorld }, Harness, Journal] = await Promise.all([
    import(Root.resolve('durable-harness')),
    import(Root.src('vercel/Harness.ts')),
    import(Root.src('vercel/Journal.ts')),
  ])
  const mock = K.model(provider)
  let calls = 0
  const dispatch = async (request: { body: Uint8Array }) => {
    const raw = new TextDecoder().decode(request.body)
    const body = JSON.parse(raw)
    const n = calls++
    const first = JSON.stringify(body.messages?.[0] ?? (body.input ?? []).filter((item: any) => item.role === 'user').find((item: any) => JSON.stringify(item).includes('child task')) ?? '')
    const childOf = /child task ([AB])/.exec(first)?.[1]
    if (childOf) {
      const again = raw.includes('again please')
      log('requests.jsonl', { pid: process.pid, phase, child: childOf, again })
      if (childOf === 'B' && phase === 'spawn') {
        fs.writeFileSync(path.join(dir, 'b-in-flight'), String(process.pid))
        return new Promise<Response>(() => undefined)
      }
      const turn = mock.turn(body, (_previous, result) => (result ? 'answer' : 'read'))
      const text = 'child ' + childOf + ' done' + (again ? ' again' : '')
      if (provider === 'codex' && turn.step === 'read') return mock.reply(body, n, 'read', 'exec', K.cell('submit_result', { output: text }), text)
      return mock.reply(body, n, 'answer', 'exec', {}, text)
    }
    const turn = mock.turn(body, (_previous, result) => (result ? 'answer' : 'read'))
    const latest = (body.input ?? []).at(-1)
    if (turn.turn !== 0) log('requests.jsonl', { pid: process.pid, phase, root: turn.turn, step: turn.step, result: turn.result?.slice(0, 400), latest: latest ? JSON.stringify(latest).slice(0, 200) : undefined })
    const notice = latest?.role === 'user' && !/^Turn \d+:/.test(typeof latest.content === 'string' ? latest.content : JSON.stringify(latest.content).replace(/^\[\{"type":"input_text","text":"/, ''))
    if (turn.step === 'answer' || turn.turn === 0 || notice) return mock.reply(body, n, 'answer', 'exec', {}, W.answer)
    const cell =
      turn.turn === 1
        ? K.cell('spawn_agent', { task: 'child task A', role: 'helper A', output_schema: null })
        : turn.turn === 2
          ? K.cell('spawn_agent', { task: 'child task B', role: 'helper B', output_schema: null })
          : K.cell('send_agent_message', { agent_id: 1, message: 'child task A again please' })
    return mock.reply(body, n, 'read', 'exec', cell, W.answer)
  }
  const module = WebAssembly.compile(fs.readFileSync(path.resolve(root, flag('wasm') ?? 'dist/nanocode_wasm.wasm')))
  const settled: (() => void)[] = []
  const options = {
    name: 'nanocode-subkill', workspace: false, subagents: true, provider,
    model: provider === 'codex' ? 'gpt-5.4-mini' : 'claude-sonnet-4-6',
    endpoint: provider === 'codex' ? 'https://ai-gateway.vercel.sh/v1' : 'https://ai-gateway.vercel.sh/v1/messages',
    thinking: 'low',
    replicas: Journal.replicas({ bytes: 1 << 30 }), dispatch: dispatch as never, module: () => module,
    gateLog: { retainedTurns: 8, ...(durable ? { durableSubagents: true } : {}) },
    lingerMs: 60000,
    report: (report: any) => { if (report.outcome === 'settled') for (const r of settled.splice(0)) r() },
  }
  const harness = Harness.create(options as never)
  const agent = durableAgent({ harness, durability: 'strict' } as never) as any
  await getWorld()
  const sessionFile = path.join(dir, 'session')
  const sessionId = fs.existsSync(sessionFile) ? fs.readFileSync(sessionFile, 'utf8') : (await agent.sessions.start()).sessionId
  fs.writeFileSync(sessionFile, sessionId)
  const idle = async (id?: string) => {
    for (;;) {
      const s = await agent.sessions.inspect(sessionId)
      if (s.status === 'failed') throw new Error('failed: ' + s.failure?.message)
      const resolved = id === undefined || !Harness.waiting(s).some((w: any) => w.id === id)
      if (resolved && Harness.isIdle(s, { batches: Journal.count(s) })) return s
      await new Promise<void>((r) => { settled.push(r); setTimeout(r, 25) })
    }
  }
  if (phase === 'spawn') {
    await idle(await agent.sessions.send(sessionId, W.prompt(1)))
    for (let i = 0; i < 400 && !(await harness.agents(await agent.sessions.inspect(sessionId))).some((a: any) => a.status?.state === 'completed'); i++)
      await new Promise((r) => setTimeout(r, 25))
    log('lists.jsonl', { phase: 'after turn 1', agents: await harness.agents(await agent.sessions.inspect(sessionId)) })
    await agent.sessions.send(sessionId, W.prompt(2))
    for (let i = 0; i < 2400 && !fs.existsSync(path.join(dir, 'b-in-flight')); i++) await new Promise((r) => setTimeout(r, 25))
    const listed = await Promise.race([harness.agents(await agent.sessions.inspect(sessionId)), new Promise((r) => setTimeout(() => r('timed out'), 5000))])
    log('lists.jsonl', { phase: 'b in flight', agents: Array.isArray(listed) ? listed : [], note: Array.isArray(listed) ? undefined : listed })
    process.kill(process.pid, 'SIGKILL')
  }
  if (phase === 'list') {
    const state = await agent.sessions.inspect(sessionId)
    const t0 = performance.now()
    const agents = await harness.agents(state)
    log('lists.jsonl', { phase: 'cold', ms: performance.now() - t0, agents })
    process.exit(0)
  }
  await idle(await agent.sessions.send(sessionId, W.prompt(3)))
  let agents: any[] = []
  for (let i = 0; i < 800; i++) {
    agents = await harness.agents(await agent.sessions.inspect(sessionId))
    const a = agents.find((x) => x.agent_id === 1)
    const b = agents.find((x) => x.agent_id === 2)
    if (a?.status?.state === 'completed' && b?.status?.state === 'completed' && fs.readFileSync(path.join(dir, 'requests.jsonl'), 'utf8').includes('"again":true')) break
    await new Promise((r) => setTimeout(r, 25))
  }
  log('lists.jsonl', { phase: 'continued', agents })
  process.exit(0)
}

async function orchestrate() {
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const run = (phase: string) =>
    new Promise<number | null>((resolve) => {
      const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(import.meta.url), phase, ...args], { stdio: ['ignore', 'inherit', 'pipe'] })
      let stderr = ''
      proc.stderr.on('data', (c) => (stderr += c))
      proc.on('exit', (code, signal) => {
        if (code !== 0 && signal !== 'SIGKILL') console.error(phase, code, signal, stderr.slice(-3000))
        resolve(signal === 'SIGKILL' ? null : code)
      })
    })
  const killed = (await run('spawn')) === null
  const listed = await run('list')
  const continued = await run('continue')
  const lists = lines('lists.jsonl')
  const of = (name: string) => lists.find((l) => l.phase === name)?.agents ?? []
  const brief = (agents: any[]) => agents.map((a) => ({ id: a.agent_id, role: a.role, status: a.status }))
  const cold = of('cold')
  const after = of('continued')
  const requests = lines('requests.jsonl')
  const report = {
    provider, durable_children: durable, killed_mid_child: killed, list_exit: listed, continue_exit: continued,
    warm_before_kill: brief(of('b in flight')),
    cold_list: brief(cold),
    cold_list_ms: lists.find((l) => l.phase === 'cold')?.ms,
    continued: brief(after),
    child_requests: requests.filter((r) => r.child).map((r) => r.phase + ':' + r.child + (r.again ? '+again' : '')),
    pass:
      killed &&
      cold.some((a: any) => a.agent_id === 1 && a.status?.state === 'completed') &&
      cold.some((a: any) => a.agent_id === 2) &&
      requests.some((r) => r.phase === 'continue' && r.child === 'A' && r.again) &&
      requests.some((r) => r.phase === 'continue' && r.child === 'B') &&
      after.some((a: any) => a.agent_id === 1 && a.status?.state === 'completed') &&
      after.some((a: any) => a.agent_id === 2 && a.status?.state === 'completed'),
  }
  console.log(JSON.stringify(report))
  if (!report.pass) process.exitCode = 1
}
