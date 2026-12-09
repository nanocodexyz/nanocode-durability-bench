import * as fs from 'node:fs'
import * as path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import * as W from '../workload.ts'
import * as K from './kinds.ts'
import * as os from 'node:os'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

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
const dir = path.resolve(flag('dir') ?? 'output/bench/kill')
const turns = Number(flag('turns') ?? 40)
const gates = !args.includes('--journal')
const rotateEvents = Number(flag('rotate-events') ?? 0)
const provider = flag('provider') ?? 'claude'
const gateway = args.includes('--gateway')
const handed = args.includes('--hand')
const channel = 'benchhandchannel0001'
const rotateGrowth = flag('rotate-growth') === undefined ? undefined : Number(flag('rotate-growth'))
const torn = flag('torn')
const tornMarker = path.join(dir, 'torn')
const lines = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])

if (args[0] === 'child') await child()
else await orchestrate()

async function child() {
  process.env.WORKFLOW_LOCAL_DATA_DIR = path.join(dir, 'world')
  if (torn && process.env.KILL_TORN === '1') tear(torn)
  const [{ durableAgent, getWorld, isSettled }, Harness, Journal, Hand, Hands] = await Promise.all([
    import(Root.resolve('durable-harness')),
    import(Root.src('vercel/Harness.ts')),
    import(Root.src('vercel/Journal.ts')),
    import(Root.src('Hand.ts')),
    import(Root.src('vercel/Hands.ts')),
  ])
  let calls = 0
  const mock = K.model(provider)
  const dispatch = async (request: { body: Uint8Array }) => {
    const body = JSON.parse(new TextDecoder().decode(request.body))
    const seen = mock.turn(body, (previous, result) => (!result ? 'charge' : previous === 'charge' ? 'read' : 'answer'))
    const { turn, step, prompts, result } = seen
    fs.appendFileSync(path.join(dir, 'requests.jsonl'), JSON.stringify({ pid: process.pid, turn, step, prompts, result: result?.slice(0, 120) }) + '\n')
    const n = calls++
    const input = step === 'charge' ? { turn } : { path: W.toolPath }
    return handed ? mock.reply(body, n, step, 'exec', K.cell(step, input), 'done ' + turn) : mock.reply(body, n, step, step, input, 'done ' + turn)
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
    name: 'read', description: 'Reads a file.', replay: 'safe' as const,
    inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false },
    async execute() { return W.toolOutput },
  }
  const settledWaiters: (() => void)[] = []
  const module = WebAssembly.compile(fs.readFileSync(path.resolve(root, flag('wasm') ?? 'dist/nanocode_wasm.wasm')))
  const harness = Harness.create({
    name: 'nanocode-kill', codeMode: false, workspace: false, subagents: false, provider, model: provider === 'codex' ? 'gpt-5.4-mini' : 'claude-haiku-4-5',
    ...(gateway ? {} : { endpoint: provider === 'codex' ? 'https://ai-gateway.vercel.sh/v1' : 'https://ai-gateway.vercel.sh/v1/messages' }),
    dispatch: dispatch as never, module: () => module, tools: handed ? [] : [charge as never, read as never],
    ...(handed ? { hands: { name: 'bench' } } : {}),
    lingerMs: 2000, replicas: Journal.replicas({ bytes: 1 << 30 }),
    ...(gates ? { gateLog: { retainedTurns: 8, ...(rotateEvents ? { rotate: { events: rotateEvents, ...(rotateGrowth ? { growth: rotateGrowth } : {}), ...(args.includes('--rotate-carry') ? { carry: true } : args.includes('--no-rotate-carry') ? { carry: false } : {}), sessions: () => agent.sessions } } : {}) } } : {}),
    report: (report: any) => { if (report.outcome === 'settled') for (const r of settledWaiters.splice(0)) r() },
  } as never)
  const log = args.includes('--harness-log') ? { log: (m: string, f: unknown) => fs.appendFileSync(path.join(dir, 'harness.log'), JSON.stringify({ t: new Date().toISOString(), pid: process.pid, m, f }) + '\n') } : {}
  const agent = durableAgent({ harness, durability: 'strict', ...log } as never) as any
  const world = await getWorld()
  const head = (id: string): Promise<string> => (rotateEvents ? Harness.head(world, id) : Promise.resolve(id))
  const chain = async (id: string) => {
    const states = []
    for (let at: string | undefined = id; at; ) {
      states.push(await agent.sessions.inspect(at))
      const run = await world.runs.get(at, { resolveData: 'all' })
      at = run.status === 'completed' ? run.output?.successor : undefined
    }
    return states
  }
  const sessionFile = path.join(dir, 'session')
  let sessionId: string
  if (fs.existsSync(sessionFile)) sessionId = fs.readFileSync(sessionFile, 'utf8')
  else {
    sessionId = (await agent.sessions.start(handed ? { config: { hand: channel } } : undefined)).sessionId
    fs.writeFileSync(sessionFile, sessionId)
  }
  if (handed) {
    const full = await WebAssembly.compile(fs.readFileSync(path.resolve(root, 'dist/nanocode_wasm.wasm')))
    await K.attachHand({ Hand, Hands, getWorld, module: full, sessionId, channel, tools: [
      { name: 'charge', effect: 'external', properties: { turn: { type: 'number' } }, execute: (input: any) => charge.execute(input, {}) },
      { name: 'read', effect: 'idempotent', properties: { path: { type: 'string' } }, execute: () => read.execute() },
    ] })
  }
  const quiet = (state: any) => state.effectOrder.every((r: any) => r.status !== 'running' || (r.startedEpoch ?? 0) < state.epoch)
  const idle = async () => {
    for (;;) {
      const state = await agent.sessions.inspect(await head(sessionId))
      if (state.status === 'failed') throw new Error('failed: ' + state.failure?.message)
      if (quiet(state) && Harness.isIdle(state, { batches: Journal.count(state) })) return state
      await new Promise<void>((r) => { settledWaiters.push(r); setTimeout(r, 25) })
    }
  }
  let state = await idle()
  const prompts = new Set<string>()
  for (const s of await chain(sessionId)) for (const x of s.submissions) if (x.kind === 'prompt') prompts.add(x.text)
  let sent = prompts.size
  void state
  fs.appendFileSync(path.join(dir, 'acked.jsonl'), JSON.stringify({ pid: process.pid, recovered_through: sent }) + '\n')
  const versionFile = path.join(dir, 'world', 'version.txt')
  while (!fs.existsSync(versionFile) || fs.statSync(versionFile).size === 0) await new Promise((r) => setTimeout(r, 10))
  process.stdout.write('ready\n')
  while (sent < turns) {
    const n = sent + 1
    const text = W.prompt(n)
    let id = ''
    for (;;) {
      try {
        id = await agent.sessions.send(await head(sessionId), text)
        break
      } catch (error) {
        if (!rotateEvents || !['HookNotFoundError', 'RunExpiredError'].includes((error as Error).name)) throw error
      }
    }
    sent = n
    for (;;) {
      const s = await agent.sessions.inspect(await head(sessionId))
      if (s.status === 'failed') throw new Error('failed: ' + s.failure?.message)
      const resolved = !rotateEvents
        ? !Harness.waiting(s).some((w: any) => w.id === id)
        : (await chain(sessionId)).some((c: any) => c.submissions.some((x: any) => x.text === text) && !Harness.waiting(c).some((w: any) => w.text === text))
      if (s.status === 'running' && quiet(s) && Harness.isIdle(s, { batches: Journal.count(s) }) && resolved) break
      await new Promise<void>((r) => { settledWaiters.push(r); setTimeout(r, 25) })
    }
    fs.appendFileSync(path.join(dir, 'acked.jsonl'), JSON.stringify({ pid: process.pid, turn: n }) + '\n')
  }
  fs.writeFileSync(path.join(dir, 'done'), '1')
  process.exit(0)
}

/**
 * The number of Workflow runs in the drill's world: one directory entry each in world-local 5.1's file store, one row
 * of `runs` in 5.4+'s SQLite database (read-only, polled while the child writes).
 */
function runCounter(): { count: () => number; close: () => void } {
  const runsDir = path.join(dir, 'world', 'runs')
  const dbFile = path.join(dir, 'world', 'world.db')
  let db: DatabaseSync | undefined
  let last = 0
  return {
    count: () => {
      if (fs.existsSync(runsDir)) return (last = fs.readdirSync(runsDir).length)
      if (!fs.existsSync(dbFile)) return last
      try {
        db ??= new DatabaseSync(dbFile, { readOnly: true })
        return (last = Number((db.prepare('select count(*) as n from runs').get() as { n: number }).n))
      } catch {
        return last
      }
    },
    close: () => {
      db?.close()
      db = undefined
    },
  }
}

function finalRuns(): number {
  const counter = runCounter()
  try {
    return counter.count()
  } finally {
    counter.close()
  }
}

/**
 * Tears one step completion the way a SIGKILL can inside world-local 5.1's file store: the step's record already says
 * completed (and its terminal lock is taken) but the step_completed event file was never written. The child kills itself
 * at the first step_completed event write for a step whose name contains `name`, once per drill.
 */
function tear(name: string) {
  const writeFile = fs.promises.writeFile
  fs.promises.writeFile = (async (file: any, data: any, options: any) => {
    if (String(file).includes(path.sep + 'events' + path.sep) && typeof data === 'string' && data.includes('"step_completed"') && data.includes(name) && !fs.existsSync(tornMarker)) {
      fs.writeFileSync(tornMarker, String(file))
      process.kill(process.pid, 'SIGKILL')
      await new Promise(() => {})
    }
    return writeFile(file, data, options)
  }) as typeof writeFile
}

async function orchestrate() {
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const kills = Number(flag('kills') ?? 20)
  let seed = Number(flag('seed') ?? 1)
  const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32)
  let killed = 0
  let rotationKills = 0
  for (let round = 0; ; round++) {
    const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(import.meta.url), 'child', ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, KILL_TORN: killed < kills ? '1' : '0' } })
    let stderr = ''
    proc.stderr.on('data', (c) => (stderr += c))
    const exited = new Promise<number | null>((r) => proc.on('exit', (code) => r(code)))
    let ready = false
    proc.stdout.on('data', () => (ready = true))
    const watchdog = setTimeout(() => {
      if (ready) return
      console.error('drill: a child never became ready after a restart, so its session never settled')
      proc.kill('SIGKILL')
      process.exit(2)
    }, Number(flag('ready-ms') ?? 60000))
    void exited.then(() => clearTimeout(watchdog))
    if (killed < kills) {
      const byRotation = rotateEvents > 0 && killed % 3 === 2
      const byLedger = !byRotation && killed % 2 === 1
      const counter = runCounter()
      const runs = counter.count
      void exited.then(counter.close)
      const runsSeen = runs()
      const ledgerFile = path.join(dir, 'ledger.jsonl')
      const seen = fs.existsSync(ledgerFile) ? fs.statSync(ledgerFile).size : 0
      let timer: ReturnType<typeof setTimeout> | undefined
      let poll: ReturnType<typeof setInterval> | undefined
      proc.stdout.on('data', () => {
        if (byRotation)
          poll = setInterval(() => {
            if (runs() > runsSeen) {
              clearInterval(poll)
              timer = setTimeout(() => proc.kill('SIGKILL'), rand() * 30)
            }
          }, 1)
        else if (byLedger)
          poll = setInterval(() => {
            if ((fs.existsSync(ledgerFile) ? fs.statSync(ledgerFile).size : 0) > seen) {
              clearInterval(poll)
              timer = setTimeout(() => proc.kill('SIGKILL'), rand() * 35)
            }
          }, 1)
        else timer = setTimeout(() => proc.kill('SIGKILL'), rand() * 200)
      })
      const code = await exited
      clearTimeout(timer)
      clearInterval(poll)
      if (code === null) { killed++; if (byRotation) rotationKills++; continue }
      if (code !== 0) { console.error(stderr.slice(-3000)); throw new Error('child exited ' + code) }
    } else {
      const code = await exited
      if (code !== 0) { console.error(stderr.slice(-3000)); throw new Error('child exited ' + code) }
    }
    if (fs.existsSync(path.join(dir, 'done'))) break
  }
  const ledger = lines(path.join(dir, 'ledger.jsonl'))
  const requests = lines(path.join(dir, 'requests.jsonl'))
  const acked = lines(path.join(dir, 'acked.jsonl')).filter((a) => a.turn).map((a) => a.turn)
  const charges = new Map<number, number>()
  for (const c of ledger) charges.set(c.turn, (charges.get(c.turn) ?? 0) + 1)
  const answered = new Set(requests.filter((r) => r.step === 'answer').map((r) => r.turn))
  const interrupted = requests.filter((r) => r.step === 'read' && r.result && !r.result.startsWith('charged')).map((r) => ({ turn: r.turn, result: r.result }))
  const last = requests.at(-1)
  const missingHistory = acked.filter((t: number) => !last.prompts.includes(t))
  const report = {
    layout: gates ? 'gates' : 'journal', provider, gateway, hand: handed, turns, kills: killed,
    ...(rotateEvents ? { rotate_events: rotateEvents, rotation_kills: rotationKills, runs: finalRuns() } : {}),
    charged_twice: [...charges].filter(([, n]) => n > 1).map(([t, n]) => ({ turn: t, n })),
    charges: ledger.length,
    unanswered: Array.from({ length: turns }, (_, i) => i + 1).filter((t) => !answered.has(t)),
    acked: acked.length,
    acked_missing_from_last_request: missingHistory,
    interrupted_charges_reported: interrupted,
    ...(torn ? { torn, torn_write: fs.existsSync(tornMarker) } : {}),
    model_requests: requests.length,
  }
  console.log(JSON.stringify(report))
  if (report.charged_twice.length || report.unanswered.length || missingHistory.length) process.exitCode = 1
}
