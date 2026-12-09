import * as fs from 'node:fs'
import * as path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
const root = path.resolve(process.env.NANOCODE_TS!)
const resolve = (name: string) => pathToFileURL(createRequire(path.join(root, 'package.json')).resolve(name)).href
const dir = path.resolve(process.argv[2]!)
process.env.WORKFLOW_LOCAL_DATA_DIR = path.join(dir, 'world')
const [{ durableAgent }, Journal] = await Promise.all([import(resolve('durable-harness')), import(pathToFileURL(path.join(root, 'src/vercel/Journal.ts')).href)])
const agent = durableAgent({ harness: { name: 'x', modelCalls: 'self', async drive() {} }, durability: 'strict' } as never) as any
const state = await agent.sessions.inspect(fs.readFileSync(path.join(dir, 'session'), 'utf8'))
const batches = Journal.committed(state)
const n = Journal.count(state)
let base = -1
for (let i = 0; i < n; i++) if ((state.effects.get('sql:' + i)?.input as any)?.base) base = i
console.log('batches', n, 'base at', base)
for (let i = Math.max(0, base - 2); i < n; i++) {
  const e = state.effects.get('sql:' + i)
  console.log('#', i, 'placed', JSON.stringify(e?.placed ?? []), 'base', !!(e?.input as any)?.base, batches[i].map((t: any) => t.operation + '(' + t.statements.length + ')').join(' ').slice(0, 300))
}
const order = state.effectOrder.slice(-25).map((e: any) => e.name + ':' + e.status + (e.placed?.length ? '[' + e.placed.join(',').slice(-6) + ']' : ''))
console.log(order.join('\n'))
console.log('submissions', state.submissions.slice(-4).map((s: any) => s.id.slice(-6) + ':' + s.kind).join(' '))
process.exit(0)
