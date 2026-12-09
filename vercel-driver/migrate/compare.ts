import * as fs from 'node:fs'
const [a, b] = process.argv.slice(2)
const read = (f: string) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const ra = read(a!), rb = read(b!)
let equal = 0
const diffs: unknown[] = []
for (let i = 0; i < Math.max(ra.length, rb.length); i++) {
  const x = ra[i], y = rb[i]
  if (x && y && JSON.stringify(x.messages) === JSON.stringify(y.messages) && x.step === y.step) { equal++; continue }
  const mx = x?.messages ?? [], my = y?.messages ?? []
  let at = 0
  while (at < Math.min(mx.length, my.length) && JSON.stringify(mx[at]) === JSON.stringify(my[at])) at++
  diffs.push({ i, steps: [x?.step, y?.step], lengths: [mx.length, my.length], first_diff_at: at, a: JSON.stringify(mx[at])?.slice(0, 400), b: JSON.stringify(my[at])?.slice(0, 400) })
}
console.log(JSON.stringify({ requests: [ra.length, rb.length], equal, messages: [ra.at(-1)?.messages.length, rb.at(-1)?.messages.length], diffs: diffs.slice(0, 3) }))
