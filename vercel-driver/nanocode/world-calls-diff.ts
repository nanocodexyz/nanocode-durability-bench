import * as fs from 'node:fs'

type Row = { calls: number; wire: number; frames?: number; resets?: number; guessed?: number; errors?: string }

const [shortFile, longFile, extra] = process.argv.slice(2) as [string, string, string]
const short = JSON.parse(fs.readFileSync(shortFile, 'utf8')) as Record<string, Row>
const long = JSON.parse(fs.readFileSync(longFile, 'utf8')) as Record<string, Row>
const turns = Number(extra)
const endpoint = (key: string): string => {
  if (key.startsWith('events.create:')) return 'POST /v4/runs/:id/events/' + key.slice(14) + ' (or a WS frame)'
  if (key === 'events.list') return 'GET /v4/runs/:id/events'
  if (key.startsWith('streams.write:')) return 'PUT /v2/runs/:id/streams/<run>_' + key.slice(14)
  if (key.startsWith('streams.writeMulti:')) return 'PUT /v2/runs/:id/streams/<run>_' + key.slice(19) + ' (multi)'
  if (key === 'queue') return 'queue send'
  return key
}
const rows = Object.keys(long)
  .map((key) => {
    const a = short[key] ?? { calls: 0, wire: 0, frames: 0 }
    const b = long[key]!
    return {
      key,
      endpoint: endpoint(key),
      requests_per_turn: (b.calls - a.calls) / turns,
      body_bytes_per_turn: (b.wire - a.wire) / turns,
      wal_frames_per_turn: ((b.frames ?? 0) - (a.frames ?? 0)) / turns,
      // Calls whose body bytes are argument sizes, not world-vercel request sizes (its encoder threw), and WAL restarts
      // that lowered the frame count: nonzero means that column is an estimate.
      ...(b.guessed ? { body_bytes_guessed_calls: (b.guessed ?? 0) - (a.guessed ?? 0), encoder_error: b.errors } : {}),
      ...(b.resets ? { wal_resets: (b.resets ?? 0) - (a.resets ?? 0) } : {}),
    }
  })
  .filter((row) => row.requests_per_turn !== 0)
console.log(JSON.stringify(rows))
