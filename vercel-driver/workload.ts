import * as fs from 'node:fs'

export const toolOutputBytes = 1200
export const answerBytes = 300
export const promptBytes = 200
export const compactSummaryBytes = 600
export const compactEveryDefault = 200
export const contextWindow = 200_000
export const rawHeaderBytes = 4750
export const rawTurnBytes = 480
export const rawCompactBytes = 350
export const toolName = 'read'
export const toolPath = 'docs/settlement-notes.txt'

const words = [
  'ledger', 'settlement', 'payout', 'invoice', 'batch', 'transfer', 'account', 'routing',
  'currency', 'balance', 'receipt', 'merchant', 'network', 'fee', 'window', 'report',
]

export function filler(seed: string, bytes: number): string {
  let text = seed
  let at = seed.length
  while (text.length < bytes) {
    text += ' ' + words[at % words.length]
    at = (Math.imul(at, 31) + 7) >>> 0
  }
  return text.slice(0, bytes)
}

export const prompt = (turn: number) =>
  filler(`Turn ${turn}: please read the settlement notes for batch ${turn} and summarize`, promptBytes)
export const toolOutput = filler('Settlement notes v1.', toolOutputBytes)
export const answer = filler('Summary: the batch settled on time.', answerBytes)
export const compactSummary = filler('Compaction summary: prior settlement batches reconciled.', compactSummaryBytes)
export const tokensOf = (bytes: number): number => Math.ceil(bytes / 4)
export const anthropicTooLong = (tokens: number): string =>
  JSON.stringify({
    type: 'error',
    error: { type: 'invalid_request_error', message: `prompt is too long: ${tokens} tokens > ${contextWindow} maximum` },
  })
export const openaiTooLong = JSON.stringify({
  error: {
    message: 'Your input exceeds the context window of this model. Please adjust your input and try again.',
    type: 'invalid_request_error',
    param: 'input',
    code: 'context_length_exceeded',
  },
})
const wireMsgBytes = new WeakMap<object, number>()
const wireToolsBytes = new WeakMap<object, number>()
function wireMessage(m: any): unknown {
  if (m?.role === 'assistant') {
    const content = Array.isArray(m.content)
      ? m.content.map((b: any) => (b?.type === 'toolCall' ? { type: 'tool_use', id: b.id, name: b.name, input: b.arguments } : b?.type === 'text' ? { type: 'text', text: b.text } : b))
      : m.content
    return { role: 'assistant', content }
  }
  if (m?.role === 'toolResult') {
    return { role: 'user', content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content, ...(m.isError ? { is_error: true } : {}) }] }
  }
  return { role: m?.role ?? 'user', content: m?.content }
}
export function anthropicContextBytes(ctx: { systemPrompt?: unknown; messages: object[]; tools?: any[] }): number {
  let total = 80
  if (ctx.systemPrompt) total += Buffer.byteLength(JSON.stringify(ctx.systemPrompt))
  if (ctx.tools) {
    let tb = wireToolsBytes.get(ctx.tools)
    if (tb === undefined) {
      const mapped = ctx.tools.map((t: any) => ({ name: t.name, description: t.description, input_schema: t.parameters }))
      tb = Buffer.byteLength(JSON.stringify(mapped))
      wireToolsBytes.set(ctx.tools, tb)
    }
    total += tb
  }
  for (const m of ctx.messages) {
    let mb = wireMsgBytes.get(m)
    if (mb === undefined) {
      mb = Buffer.byteLength(JSON.stringify(wireMessage(m)))
      wireMsgBytes.set(m, mb)
    }
    total += mb + 1
  }
  return total
}
export const rawPayloadBytes = (turns: number, compactions = 0) =>
  rawHeaderBytes + rawTurnBytes * turns + rawCompactBytes * compactions
export const semanticPayloadBytes = (turns: number, compactions = 0) =>
  (promptBytes + toolOutputBytes + answerBytes) * turns + compactSummaryBytes * compactions

export function io(): { read_bytes: number; write_bytes: number; cancelled_write_bytes: number; rchar: number; wchar: number } {
  const text = fs.readFileSync('/proc/self/io', 'utf8')
  const get = (key: string) => Number(new RegExp(`^${key}: (\\d+)`, 'm').exec(text)?.[1] ?? 0)
  return { read_bytes: get('read_bytes'), write_bytes: get('write_bytes'), cancelled_write_bytes: get('cancelled_write_bytes'), rchar: get('rchar'), wchar: get('wchar') }
}

export function du(path: string): number {
  let total = 0
  const walk = (p: string) => {
    const stat = fs.lstatSync(p)
    if (stat.isDirectory()) for (const name of fs.readdirSync(p)) walk(p + '/' + name)
    else total += stat.size
  }
  if (fs.existsSync(path)) walk(path)
  return total
}

export function files(path: string): number {
  let total = 0
  const walk = (p: string) => {
    const stat = fs.lstatSync(p)
    if (stat.isDirectory()) for (const name of fs.readdirSync(p)) walk(p + '/' + name)
    else total++
  }
  if (fs.existsSync(path)) walk(path)
  return total
}

export function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0
}

export const peakRssMb = () => process.resourceUsage().maxRSS / 1024
// CPU time (user + system) this process has used, ms: unlike wall time, it does not grow when other work shares the machine.
export const cpuMs = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000 }
