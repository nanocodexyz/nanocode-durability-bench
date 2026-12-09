import * as fs from 'node:fs'
import * as path from 'node:path'
import * as W from '../workload.ts'

export type Kind = 'charge' | 'read' | 'answer'

export const counts = { compactions: 0 }

export type Turn = { prompts: number[]; result: string | undefined; step: Kind; turn: number }

const sse = (events: [string, unknown][]) =>
  new Response(events.map(([event, data]) => 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n').join(''), {
    headers: { 'content-type': 'text/event-stream', 'request-id': 'req_mock' },
  })

const encoder = new TextEncoder()
const edgeWindow = 8192
const compactionKey = encoder.encode('"compaction":')
const toolsKey = encoder.encode('"tools":')

function indexOfBytes(haystack: Uint8Array, needle: Uint8Array, start: number, end: number): number {
  const limit = end - needle.length
  outer: for (let i = start; i <= limit; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer
    return i
  }
  return -1
}

function hasKeyEdge(bytes: Uint8Array, needle: Uint8Array): boolean {
  const len = bytes.byteLength
  const headEnd = Math.min(len, edgeWindow)
  if (indexOfBytes(bytes, needle, 0, headEnd) >= 0) return true
  return len > headEnd && indexOfBytes(bytes, needle, Math.max(0, len - edgeWindow), len) >= 0
}

const text = (c: unknown): string =>
  typeof c === 'string'
    ? c
    : Array.isArray(c)
      ? c.map((p: any) => (typeof p === 'string' ? p : p.text ?? (typeof p.content === 'string' ? p.content : typeof p.output === 'string' ? p.output : text(p.content ?? p.output)) ?? '')).join('')
      : ''

const turnOf = (prompt: string) => Number(/^Turn (\d+):/.exec(prompt)?.[1] ?? 0)

const celled = (code: unknown) => (typeof code === 'string' ? /tools\.(\w+)\(/.exec(code)?.[1] : undefined)

export const cell = (tool: string, input: unknown) => ({ code: 'text(JSON.stringify(await tools.' + tool + '(' + JSON.stringify(input) + ')))' })

export function claudeTurn(body: any, plan: (previous: string | undefined, result: boolean) => Kind): Turn {
  const messages = body.messages as { role: string; content: any }[]
  const last = messages.at(-1)!
  const result = Array.isArray(last.content) ? last.content.find((b: any) => b.type === 'tool_result') : undefined
  const prompts = messages
    .filter((m) => m.role === 'user' && !(Array.isArray(m.content) && m.content.some((b: any) => b.type === 'tool_result')))
    .map((m) => text(m.content))
  const prev = [...messages].reverse().find((m) => m.role === 'assistant')
  const used = prev && Array.isArray(prev.content) ? prev.content.find((b: any) => b.type === 'tool_use') : undefined
  const prevTool = used?.name === 'exec' ? celled(used.input?.code) : used?.name
  return { prompts: prompts.map(turnOf), result: result ? text(result.content) : undefined, step: plan(prevTool, !!result), turn: turnOf(prompts.at(-1) ?? '') }
}

export function codexTurn(body: any, plan: (previous: string | undefined, result: boolean) => Kind): Turn {
  const input = (body.input ?? []) as any[]
  const last = input.at(-1)
  const result = last && (last.type === 'function_call_output' || last.type === 'custom_tool_call_output') ? last : undefined
  const prompts = input.filter((i) => i.role === 'user' && i.type !== 'function_call_output').map((i) => text(i.content)).filter((p) => /^Turn \d+:/.test(p))
  const prev = [...input].reverse().find((i) => i.type === 'function_call' || i.type === 'custom_tool_call')
  const prevTool = prev?.name === 'exec' ? celled(typeof prev.input === 'string' ? prev.input : JSON.parse(prev.arguments ?? '{}').code) : prev?.name
  return { prompts: prompts.map(turnOf), result: result ? text(result.output) : undefined, step: plan(result ? prevTool : undefined, !!result), turn: turnOf(prompts.at(-1) ?? '') }
}

export function claudeGuard(bytes: Uint8Array, n: number): Response | undefined {
  const inputTokens = W.tokensOf(bytes.byteLength)
  if (inputTokens > W.contextWindow) {
    return new Response(W.anthropicTooLong(inputTokens), { status: 400, headers: { 'content-type': 'application/json' } })
  }
  if (hasKeyEdge(bytes, compactionKey)) {
    counts.compactions++
    return sse([
      ['message_start', { type: 'message_start', message: { id: 'msg_' + n, type: 'message', role: 'assistant', model: 'claude-sonnet-4-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: 0 } } }],
      ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'compaction', content: W.compactSummary, signature: 'sig_compact' } }],
      ['content_block_stop', { type: 'content_block_stop', index: 0 }],
      ['message_delta', { type: 'message_delta', delta: { stop_reason: 'compaction', stop_sequence: null }, usage: { output_tokens: 1 } }],
      ['message_stop', { type: 'message_stop' }],
    ])
  }
  if (!hasKeyEdge(bytes, toolsKey)) {
    return sse([
      ['message_start', { type: 'message_start', message: { id: 'msg_' + n, type: 'message', role: 'assistant', model: 'claude-sonnet-4-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: 0 } } }],
      ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: W.compactSummary } }],
      ['content_block_stop', { type: 'content_block_stop', index: 0 }],
      ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } }],
      ['message_stop', { type: 'message_stop' }],
    ])
  }
  return undefined
}

export function codexGuard(bytes: Uint8Array, n: number, url?: string): Response | undefined {
  const inputTokens = W.tokensOf(bytes.byteLength)
  if (inputTokens > W.contextWindow) {
    return new Response(W.openaiTooLong, { status: 400, headers: { 'content-type': 'application/json' } })
  }
  const outputTokens = Math.max(1, W.tokensOf(Buffer.byteLength(W.compactSummary)))
  const id = process.pid + '_' + n
  const usage = {
    input_tokens: inputTokens,
    input_tokens_details: { cached_tokens: 0 },
    output_tokens: outputTokens,
    output_tokens_details: { reasoning_tokens: 0 },
    total_tokens: inputTokens + outputTokens,
  }
  if (url?.endsWith('/compact')) {
    counts.compactions++
    const item = { type: 'compaction', id: 'cmp_' + id, encrypted_content: W.compactSummary }
    const response = { created_at: 0, id: 'resp_' + id, model: 'gpt-5.4-mini', object: 'response', output: [item], status: 'completed', usage }
    return sse([
      ['response.created', { response: { ...response, output: [], status: 'in_progress', usage: null }, type: 'response.created' }],
      ['response.output_item.done', { item, output_index: 0, type: 'response.output_item.done' }],
      ['response.completed', { response, type: 'response.completed' }],
    ])
  }
  if (!hasKeyEdge(bytes, toolsKey)) {
    const item = { content: [{ annotations: [], text: W.compactSummary, type: 'output_text' }], id: 'msg_' + id, role: 'assistant', status: 'completed', type: 'message' }
    const response = { created_at: 0, id: 'resp_' + id, model: 'gpt-5.4-mini', object: 'response', output: [item], status: 'completed', usage }
    return sse([
      ['response.created', { response: { ...response, output: [], status: 'in_progress', usage: null }, type: 'response.created' }],
      ['response.output_item.done', { item, output_index: 0, type: 'response.output_item.done' }],
      ['response.completed', { response, type: 'response.completed' }],
    ])
  }
  return undefined
}

export function claudeReply(body: any, n: number, step: Kind, tool: string, input: unknown, answer: string, bytes?: number): Response {
  const inputTokens = W.tokensOf(bytes ?? Buffer.byteLength(JSON.stringify(body)))
  const block = step === 'answer'
    ? [{ type: 'text', text: '' }, { type: 'text_delta', text: answer }]
    : [{ type: 'tool_use', id: 'toolu_' + process.pid + '_' + n, name: tool, input: {} }, { type: 'input_json_delta', partial_json: JSON.stringify(input) }]
  return sse([
    ['message_start', { type: 'message_start', message: { id: 'msg_' + n, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: 0 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: block[0] }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: block[1] }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: step === 'answer' ? 'end_turn' : 'tool_use', stop_sequence: null }, usage: { output_tokens: 64 } }],
    ['message_stop', { type: 'message_stop' }],
  ])
}

export function codexReply(body: any, n: number, step: Kind, tool: string, input: unknown, answer: string, bytes?: number): Response {
  const inputTokens = W.tokensOf(bytes ?? Buffer.byteLength(JSON.stringify(body)))
  const id = process.pid + '_' + n
  const item = step === 'answer'
    ? { content: [{ annotations: [], text: answer, type: 'output_text' }], id: 'msg_' + id, role: 'assistant', status: 'completed', type: 'message' }
    : (body.tools ?? []).some((t: any) => t.name === tool && t.type === 'custom')
      ? { call_id: 'call_' + id, id: 'ctc_' + id, input: (input as { code: string }).code, name: tool, status: 'completed', type: 'custom_tool_call' }
      : { arguments: JSON.stringify(input), call_id: 'call_' + id, id: 'fc_' + id, name: tool, status: 'completed', type: 'function_call' }
  const response = {
    created_at: 0, id: 'resp_' + id, model: body.model, object: 'response', output: [item], status: 'completed',
    usage: { input_tokens: inputTokens, input_tokens_details: { cached_tokens: 0 }, output_tokens: 64, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: inputTokens + 64 },
  }
  return sse([
    ['response.created', { response: { ...response, output: [], status: 'in_progress', usage: null }, type: 'response.created' }],
    ['response.output_item.done', { item, output_index: 0, type: 'response.output_item.done' }],
    ['response.completed', { response, type: 'response.completed' }],
  ])
}

export type Model = {
  turn(body: any, plan: (previous: string | undefined, result: boolean) => Kind): Turn
  reply(body: any, n: number, step: Kind, tool: string, input: unknown, answer: string, bytes?: number): Response
  guard(bytes: Uint8Array, n: number, url?: string): Response | undefined
}

export function model(provider: string): Model {
  return provider === 'codex' ? { turn: codexTurn, reply: codexReply, guard: codexGuard } : { turn: claudeTurn, reply: claudeReply, guard: claudeGuard }
}

export function handWorkspace() {
  const files = new Map<string, string>([['/workspace/' + W.toolPath, W.toolOutput]])
  return {
    read: async (p: string) => files.get(p) ?? null,
    write: async (p: string, c: string) => void files.set(p, c),
    remove: async (p: string) => void files.delete(p),
    run: async () => ({ exit_code: 0, stdout: W.toolOutput, stderr: '', truncated: false }),
  }
}

export type HandTool = { effect: 'external' | 'idempotent'; execute(input: any): Promise<unknown>; name: string; properties: Record<string, unknown> }

export async function attachHand(options: { Hand: any; Hands: any; getWorld: () => Promise<unknown>; module: WebAssembly.Module; sessionId: string; channel: string; tools: HandTool[] }) {
  const route = options.Hands.route({ owns: async () => true, world: options.getWorld })
  const base = 'http://hand.invalid/'
  const real = globalThis.fetch
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(base)) return real(input, init)
    const request = new Request(url, init)
    return request.method === 'POST' ? route.POST(request) : route.GET(request)
  }) as typeof fetch
  const byName = new Map(options.tools.map((tool) => [tool.name, tool]))
  return options.Hand.connect(options.module, {
    url: base + '?sessionId=' + options.sessionId + '&hand=' + options.channel,
    name: 'bench',
    transport: 'stream',
    toolsOnly: false,
    workspace: handWorkspace(),
    tools: {
      definitions: options.tools.map((tool) => ({
        name: tool.name, description: 'Runs ' + tool.name + ' on the hand.', effect: tool.effect,
        parameters: { type: 'object', properties: tool.properties, required: Object.keys(tool.properties), additionalProperties: false },
      })),
      call: (name: string, input: unknown) => byName.get(name)!.execute(input),
    },
  })
}

export const exists = (file: string) => fs.existsSync(path.resolve(file))
