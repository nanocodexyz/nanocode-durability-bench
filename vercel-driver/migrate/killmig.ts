import { spawn } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
const args = process.argv.slice(2)
const flag = (name: string) => { const at = args.indexOf('--' + name); return at < 0 ? undefined : args[at + 1] }
const src = path.resolve(flag('src')!)
const ref = path.resolve(flag('ref')!)
const trials = Number(flag('trials') ?? 10)
const maxMs = Number(flag('max-ms') ?? 1000)
const wasm = flag('wasm')!
const root = flag('root')!
const charges = args.includes('--charges')
const kind = [...(flag('provider') ? ['--provider', flag('provider')!] : []), ...(args.includes('--hand') ? ['--hand'] : []), ...(args.includes('--gateway') ? ['--gateway'] : [])]
let seed = Number(flag('seed') ?? 1)
const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32)
const read = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
const prompts0 = Number(flag('prompts') ?? 0)
const until = prompts0 + 3
const refLast = read(path.join(ref, 'requests.ref.jsonl')).at(-1)
const results: unknown[] = []
const run = (dir: string, kill?: number) => new Promise<{ code: number | null; out: string; err: string }>((resolve) => {
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', new URL('./cont.ts', import.meta.url).pathname, '--root', root, '--wasm', wasm, '--dir', dir, '--gates', '--label', 't', '--until', String(until), ...(charges ? ['--charges'] : []), ...kind], { env: { ...process.env, NANOCODE_SOURCE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = '', err = ''
  proc.stdout.on('data', (c) => (out += c))
  proc.stderr.on('data', (c) => (err += c))
  if (kill !== undefined) {
    const ready = path.join(dir, 'ready.t')
    fs.rmSync(ready, { force: true })
    const poll = setInterval(() => { if (fs.existsSync(ready)) { clearInterval(poll); setTimeout(() => proc.kill('SIGKILL'), kill) } }, 1)
    proc.on('exit', () => clearInterval(poll))
  }
  proc.on('exit', (code) => resolve({ code, out, err }))
})
for (let trial = 0; trial < trials; trial++) {
  const dir = path.join(path.dirname(src), 'kill-' + path.basename(src) + '-' + trial)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.cpSync(src, dir, { recursive: true })
  const kills: number[] = []
  const n = 1 + Math.floor(rand() * 3)
  let killed = 0
  for (let k = 0; k < n; k++) {
    const delay = Math.floor(rand() * maxMs)
    const r = await run(dir, delay)
    kills.push(delay)
    if (r.code === null) killed++
    else if (r.code !== 0) { results.push({ trial, error: r.err.slice(-1500) }); break }
  }
  const final = await run(dir)
  if (final.code !== 0) { results.push({ trial, kills, error: final.err.slice(-1500) }); continue }
  const summary = JSON.parse(final.out.trim().split('\n').at(-1)!)
  const requests = read(path.join(dir, 'requests.t.jsonl'))
  const last = requests.at(-1)
  const equal = JSON.stringify(last.messages) === JSON.stringify(refLast.messages)
  const answered = new Set(requests.filter((r: any) => r.step === 'answer').map((r: any) => r.turn))
  const said = (m: any): string => (typeof m.text === 'string' ? m.text : m.content?.find((b: any) => b.type === 'text' && /^Turn \d+:/.test(b.text))?.text ?? '')
  const prompts = last.messages.filter((m: any) => m.role === 'user' && /^Turn \d+:/.test(said(m))).map((m: any) => Number(/^Turn (\d+):/.exec(said(m))![1]))
  const ledger = read(path.join(dir, 'ledger.jsonl'))
  const charged = new Map<number, number>()
  for (const c of ledger) charged.set(c.turn, (charged.get(c.turn) ?? 0) + 1)
  results.push({ trial, kills, killed, equal_to_reference: equal, unknown_outcomes: JSON.stringify(last.messages).split('outcome unknown').length - 1, base_batches: summary.base_batches, prompts: summary.prompts, history_prompts: prompts.length, duplicate_prompts: prompts.length - new Set(prompts).size, missing: Array.from({ length: until }, (_, i) => i + 1).filter((t) => !prompts.includes(t)), unanswered_new: Array.from({ length: 3 }, (_, i) => prompts0 + i + 1).filter((t) => !answered.has(t)), charged_twice: [...charged].filter(([, c]) => c > 1) })
  const bad = prompts.length !== until || answered.size < 3 || [...charged].some(([, c]) => c > 1)
  if (!args.includes('--keep') && !bad) fs.rmSync(dir, { recursive: true, force: true })
}
console.log(JSON.stringify(results))
