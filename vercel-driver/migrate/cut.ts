import { spawn } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
const [dir, root, cutTurn, delay, ...extra] = process.argv.slice(2)
fs.rmSync(dir!, { recursive: true, force: true })
fs.mkdirSync(dir!, { recursive: true })
const kill = new URL('../nanocode/kill.ts', import.meta.url).pathname
const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', kill, 'child', '--journal', '--dir', dir!, '--turns', '50', ...extra], { env: { ...process.env, NANOCODE_TS: root }, stdio: ['ignore', 'pipe', 'inherit'] })
const ledger = path.join(dir!, 'ledger.jsonl')
const poll = setInterval(() => {
  const lines = fs.existsSync(ledger) ? fs.readFileSync(ledger, 'utf8').split('\n').filter(Boolean) : []
  if (lines.some((l) => JSON.parse(l).turn === Number(cutTurn))) {
    clearInterval(poll)
    setTimeout(() => proc.kill('SIGKILL'), Number(delay))
  }
}, 1)
proc.on('exit', (code, signal) => {
  const acked = fs.readFileSync(path.join(dir!, 'acked.jsonl'), 'utf8').trim().split('\n').length
  console.log(JSON.stringify({ dir, code, signal, acked_lines: acked, ledger: fs.readFileSync(ledger, 'utf8').trim().split('\n').length }))
})
