import * as fs from 'node:fs'
import * as path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const root = process.env.NANOCODE_TS!
const req = createRequire(path.join(root, 'package.json'))
const out = process.env.WORLD_CALLS_OUT ?? path.join(process.env.WORKFLOW_LOCAL_DATA_DIR ?? '.', '..', 'world-calls.json')

type Row = { calls: number; bytes: number; wire: number; frames?: number; resets?: number; guessed?: number; errors?: string }
const shm = path.join(process.env.WORKFLOW_LOCAL_DATA_DIR ?? '', 'world.db-shm')
const mxFrame = (): number => {
  try {
    const fd = fs.openSync(shm, 'r')
    const buf = Buffer.alloc(20)
    fs.readSync(fd, buf, 0, 20, 0)
    fs.closeSync(fd)
    return buf.readUInt32LE(16)
  } catch {
    return -1
  }
}
const vercel = path.join(root, 'node_modules', '@workflow', 'world-vercel', 'dist')
const [{ splitEventDataForV4 }, { encodeFrame }, { encodeMultiChunks }] = await Promise.all([
  import(pathToFileURL(path.join(vercel, 'events.js')).href),
  import(pathToFileURL(path.join(vercel, 'frames.js')).href),
  import(pathToFileURL(path.join(vercel, 'stream-chunks.js')).href),
])
const enc = new TextEncoder()
function wire(method: string, args: unknown[]): number {
  if (method === 'events.create') {
    const data = args[1] as { eventType: string; correlationId?: string }
    const params = (args[2] ?? {}) as Record<string, unknown>
    const split = splitEventDataForV4(data) as { meta: Record<string, unknown>; payload?: unknown }
    const payload = split.payload instanceof Uint8Array ? split.payload : split.payload === undefined ? new Uint8Array(0) : enc.encode(JSON.stringify(split.payload))
    const meta = { eventType: data.eventType, specVersion: 10, ...(data.correlationId ? { correlationId: data.correlationId } : {}), ...split.meta, ...(params.inBand ? { inBand: true } : {}) }
    return encodeFrame(meta, payload).byteLength
  }
  if (method === 'streams.write') {
    const chunk = args[2]
    return chunk instanceof Uint8Array ? chunk.byteLength : enc.encode(String(chunk)).byteLength
  }
  if (method === 'streams.writeMulti') return encodeMultiChunks(args[2]).byteLength
  return size(args)
}
const rows = new Map<string, Row>()

function size(value: unknown): number {
  if (value === undefined) return 0
  if (value instanceof Uint8Array) return value.byteLength
  if (typeof value === 'string') return Buffer.byteLength(value)
  if (Array.isArray(value)) return value.reduce((a: number, v) => a + size(v), 0)
  if (value && typeof value === 'object') {
    let total = 0
    for (const [k, v] of Object.entries(value)) total += k.length + size(v)
    return total
  }
  return String(value).length
}

function streamKind(name: unknown): string {
  if (typeof name !== 'string') return '?'
  const at = name.lastIndexOf('_')
  return at < 0 ? name : name.slice(at + 1).replace(/[0-9a-f-]{8,}/g, '*')
}

function key(method: string, args: unknown[]): string {
  if (method === 'events.create') {
    const data = args[1] as { eventType?: string } | undefined
    return method + ':' + (data?.eventType ?? '?')
  }
  if (method.startsWith('streams.')) return method + ':' + streamKind(args[1])
  return method
}

function record(method: string, args: unknown[]) {
  const k = key(method, args)
  const row = rows.get(k) ?? { calls: 0, bytes: 0, wire: 0 }
  row.calls++
  row.bytes += size(args)
  try {
    row.wire += wire(method, args)
  } catch (error) {
    // The encoder failed: fall back to the argument size, and count how many calls are guesses so the diff can say so.
    row.wire += size(args)
    row.guessed = (row.guessed ?? 0) + 1
    row.errors = String(error)
  }
  rows.set(k, row)
}

function wrap<T extends object>(target: T, prefix: string): T {
  return new Proxy(target, {
    get(obj, prop, receiver) {
      const value = Reflect.get(obj, prop, receiver)
      if (typeof prop !== 'string') return value
      const name = prefix ? prefix + '.' + prop : prop
      if (typeof value === 'function') {
        return function (this: unknown, ...args: unknown[]) {
          record(name, args)
          const k = key(name, args)
          const before = mxFrame()
          const result = value.apply(this === receiver ? obj : this, args)
          const done = () => {
            const after = mxFrame()
            const row = rows.get(k)!
            // mxFrame() is -1 when world.db-shm cannot be read: the call's frames are unknown, so count none.
            if (before < 0 || after < 0) return
            // A checkpoint that restarted the WAL during the call resets mxFrame to 0: the frames after the restart
            // (after, counted from 0) still count; those committed before it in this call are lost (resets says how often).
            if (after >= before) row.frames = (row.frames ?? 0) + (after - before)
            else {
              row.frames = (row.frames ?? 0) + after
              row.resets = (row.resets ?? 0) + 1
            }
          }
          if (result && typeof (result as Promise<unknown>).then === 'function') (result as Promise<unknown>).then(done, done)
          else done()
          return result
        }
      }
      if (value && typeof value === 'object' && !Array.isArray(value) && prefix === '') return wrap(value, name)
      return value
    },
  })
}

function dump() {
  const sorted = Object.fromEntries([...rows.entries()].sort((a, b) => a[0].localeCompare(b[0])))
  fs.writeFileSync(out, JSON.stringify(sorted, null, 1))
}
process.on('exit', dump)

export async function createWorld() {
  const local = await import(pathToFileURL(req.resolve('@workflow/world-local')).href)
  const world = local.createWorld({ dataDir: process.env.WORKFLOW_LOCAL_DATA_DIR, recoverActiveRuns: false })
  return wrap(world, '')
}

