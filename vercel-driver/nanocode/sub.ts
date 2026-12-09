import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import * as W from '../workload.ts'
import * as K from './kinds.ts'

const root = path.resolve(process.env.NANOCODE_TS ?? path.join(os.homedir(), 'cmp/nanocode-ts'))
const Root = {
  resolve: (name: string) => pathToFileURL(createRequire(path.join(root, 'package.json')).resolve(name)).href,
  src: (file: string) => pathToFileURL(path.join(root, 'dist', file.replace(/\.ts$/, '.js'))).href,
}
const args = process.argv.slice(2)
const flag = (name: string) => {
  const at = args.indexOf('--' + name)
  return at < 0 ? undefined : args[at + 1]
}
const dir = path.resolve(flag('dir') ?? 'output/bench/sub')
const provider = flag('provider') ?? 'claude'
fs.rmSync(dir, { recursive: true, force: true })
fs.mkdirSync(dir, { recursive: true })
process.env.WORKFLOW_LOCAL_DATA_DIR = path.join(dir, 'world')

const [{ durableAgent, getWorld, isSettled }, Harness, Journal] = await Promise.all([
  import(Root.resolve('durable-harness')),
  import(Root.src('vercel/Harness.ts')),
  import(Root.src('vercel/Journal.ts')),
])
const mock = K.model(provider)
let calls = 0
const tools = new Set<string>()
const dispatch = async (request: { body: Uint8Array }) => {
  const body = JSON.parse(new TextDecoder().decode(request.body))
  for (const tool of body.tools ?? []) tools.add(tool.name)
  const turn = mock.turn(body, (_previous, result) => (result ? 'answer' : 'read'))
  if (turn.result) console.error('RESULT', turn.result.slice(0, 600))
  const n = calls++
  const child = JSON.stringify(body).includes('child task')
  if (child || turn.step === 'answer') return mock.reply(body, n, 'answer', 'exec', {}, child ? 'child done' : W.answer)
  return mock.reply(body, n, 'read', 'exec', K.cell('spawn_agent', { task: 'child task', role: 'helper' }), W.answer)
}
const settledWaiters: (() => void)[] = []
const module = WebAssembly.compile(fs.readFileSync(path.resolve(root, 'dist/nanocode_wasm.wasm')))
const harness = Harness.create({
  name: 'nanocode-sub', workspace: false, subagents: true, provider, model: provider === 'codex' ? 'gpt-5.4-mini' : 'claude-haiku-4-5',
  endpoint: provider === 'codex' ? 'https://ai-gateway.vercel.sh/v1' : 'https://ai-gateway.vercel.sh/v1/messages',
  thinking: provider === 'codex' ? 'low' : undefined, replicas: Journal.replicas({ bytes: 1 << 30 }), dispatch: dispatch as never, module: () => module, gateLog: { retainedTurns: 8 },
  report: (report: any) => { if (report.outcome === 'settled') for (const r of settledWaiters.splice(0)) r() },
} as never)
const agent = durableAgent({ harness, durability: 'strict' } as never) as any
await getWorld()
const { sessionId } = await agent.sessions.start()
for (let n = 1; n <= 2; n++) {
  const id = await agent.sessions.send(sessionId, W.prompt(n))
  for (;;) {
    const s = await agent.sessions.inspect(sessionId)
    if (s.status === 'failed') throw new Error('failed: ' + s.failure?.message)
    if (isSettled(s, id) && Harness.isIdle(s, { batches: Journal.count(s) })) break
    await new Promise<void>((r) => { settledWaiters.push(r); setTimeout(r, 25) })
  }
}
const state = await agent.sessions.inspect(sessionId)
const gates = state.effects.get(Harness.sessionKey)?.output?.gates
const listed = await harness.agents(state)
const cold = Harness.create({ name: 'nanocode-sub', workspace: false, subagents: true, provider, endpoint: 'https://ai-gateway.vercel.sh/v1', dispatch: dispatch as never, module: () => module } as never) as any
const fresh = await cold.agents(state)
console.log(JSON.stringify({ provider, gates, model_requests: calls, tools: [...tools], agents: listed, fresh_runtime_agents: fresh }))
const w = await getWorld(); await w.close?.(); process.exit(0)
