import { Effect, Layer, Schema } from "effect"
import { Rpc } from "effect/rpc"
import { atom, defineActor, type ThreadCoordinate } from "tardie/core"
import { actorContext, agentMethods, compact, infer, messages, tools } from "tardie/agent"
import { Model, ModelLock, modelActs, modelInfo, toolActs } from "tardie/agent/services"
import { defineLibrary, MethodDescription, MethodHints } from "tardie/libraries"
import { modelLockService } from "tardie/model/lock"
import { cloudflareThreadName, createActorWorker } from "tardie/platform/cloudflare"
import { wrapSqlStorage, DO_8MB_LIMIT } from "./do-meter.mjs"

// Exact SPEC.md Workload W constants (200 B prompt, 1200 B read output, 300 B answer, 600 B summary)
const SYSTEM = "You are a helpful coding assistant. Use tools when asked."
const MODEL = { provider: "scripted", model_id: "scripted-w" }
const COORDINATE = { actor: "bench-agent", instance: "main", thread: "bench" }

function makePayload(seed: string, bytes: number): string {
  const unit = seed + " 0123456789abcdef "
  return unit.repeat(Math.ceil(bytes / unit.length)).slice(0, bytes)
}
const TOOL_OUTPUT = makePayload("read_file_output", 1200)
const ANSWER = makePayload("assistant_answer", 300)
const SUMMARY = makePayload("compaction_summary", 600)

const fsLib = defineLibrary({
  name: "fs",
  description: "Read a file from the workspace",
  toolNames: { read: "read" },
  methods: [
    Rpc.make("read", {
      payload: Schema.Struct({ path: Schema.String }),
      success: Schema.String,
    })
      .annotate(MethodDescription, "Read file at path")
      .annotate(MethodHints, { readOnlyHint: true, openWorldHint: false }),
  ],
})

const actor = defineActor(COORDINATE.actor, Effect.gen(function* () {
  const toolView = yield* tools([fsLib])
  const context = yield* compact(messages)
  const agent = yield* infer(atom(get => ({ system: SYSTEM, tools: get(toolView), context: get(context) })))
  return { atom: agent, methods: agentMethods }
}))

let modelCalls = 0
let compactions = 0
let firstRequestAt: number | null = null
let callSeq = 0

const model = Layer.succeed(Model, {
  call: (input, ctx) => Effect.sync(() => {
    const now = performance.now()
    if (firstRequestAt === null) firstRequestAt = now
    if (ctx?.purpose === "compaction") {
      compactions++
      return { text: SUMMARY, toolCalls: [], usage: { input: 2000, output: 150, usd: null } }
    }
    modelCalls++
    const entries = input.context as readonly { role: string }[]
    const last = entries[entries.length - 1]
    if (last && last.role === "tool") {
      return { text: ANSWER, toolCalls: [], usage: { input: 500, output: 75, usd: null } }
    }
    callSeq++
    return {
      text: "",
      toolCalls: [{ callId: `call-${callSeq}`, name: "read", input: { path: `src/file_${callSeq}.txt` } }],
      usage: { input: 500, output: 30, usd: null },
    }
  }),
})

// 200K context window matching SPEC.md Workload W auto-compaction
const lock = Layer.succeed(ModelLock, modelLockService({
  schema: 2,
  providers: { scripted: { protocol: "openai-responses", baseUrl: "http://127.0.0.1/unused", env: [] } },
  models: [{ ...MODEL, contextWindowTokens: 200_000 }],
}, { default: MODEL, allow: "*" }))

const services = Layer.mergeAll(
  modelInfo,
  modelActs,
  toolActs([fsLib.implement({ read: () => Effect.succeed(TOOL_OUTPUT) })]),
).pipe(Layer.provide(Layer.merge(model, lock)))

const worker = createActorWorker({ actor, actorContext, services: () => services, watchdog: { policy: { maxAttempts: 1_000_000 } } })

type Reference = {
  wait: Effect.Effect<void, Error>
  methods: { message: (input: { text: string }, request: { id: string }) => Effect.Effect<unknown, Error> }
}
type Internals = {
  identityReady: Promise<void>
  address(): ThreadCoordinate
  actors(): { reference(c: ThreadCoordinate): Effect.Effect<Reference, Error> }
}

const meterMap = new WeakMap<object, ReturnType<typeof wrapSqlStorage>>()
function attachMeter(ctx: DurableObjectState) {
  let m = meterMap.get(ctx)
  if (!m) {
    m = wrapSqlStorage(ctx.storage.sql, { enforceLimitBytes: DO_8MB_LIMIT })
    Object.defineProperty(ctx.storage, "sql", { value: m.sql, configurable: true })
    meterMap.set(ctx, m)
  }
  return m
}

export class ActorDO extends worker.ActorObject {
  private _meter: ReturnType<typeof wrapSqlStorage>
  constructor(ctx: DurableObjectState, env: unknown) {
    const m = attachMeter(ctx)
    super(ctx, env as never)
    this._meter = m
  }
  async meterSnapshot() {
    return { bytes: this.ctx.storage.sql.databaseSize, ...this._meter.snapshot() }
  }
}

export class ThreadDO extends worker.ThreadObject {
  private reference?: Reference
  private _meter: ReturnType<typeof wrapSqlStorage>
  private _turnCounter = 0

  constructor(ctx: DurableObjectState, env: unknown) {
    const m = attachMeter(ctx)
    super(ctx, env as never)
    this._meter = m
  }

  private async open() {
    if (this.reference) return this.reference
    const self = this as unknown as Internals
    await self.identityReady
    const reference = await Effect.runPromise(self.actors().reference(self.address()))
    await Effect.runPromise(reference.wait)
    return (this.reference = reference)
  }

  async runTurns(count: number, startIdx: number) {
    const t0 = performance.now()
    const turnMs: number[] = []
    const reference = await this.open()
    for (let i = 0; i < count; i++) {
      const idx = startIdx + i
      const prompt = makePayload(`turn_${idx}_read_file`, 200)
      const ts = performance.now()
      await Effect.runPromise(reference.methods.message({ text: prompt }, { id: `turn-${idx}` }))
      await Effect.runPromise(reference.wait)
      turnMs.push(performance.now() - ts)
      this._turnCounter++
    }
    const totalMs = performance.now() - t0
    return {
      turns: count,
      totalMs,
      turnMs,
      modelCalls,
      compactions,
      bytes: this.ctx.storage.sql.databaseSize,
      meter: this._meter.snapshot(),
    }
  }

  async resumeOne(idx: number) {
    this._meter.reset()
    firstRequestAt = null
    const t0 = performance.now()
    const reference = await this.open()
    const afterOpen = performance.now()
    const prompt = makePayload(`turn_${idx}_read_file`, 200)
    await Effect.runPromise(reference.methods.message({ text: prompt }, { id: `turn-${idx}` }))
    await Effect.runPromise(reference.wait)
    const afterTurn = performance.now()
    return {
      open_ms: afterOpen - t0,
      first_request_ms: firstRequestAt !== null ? firstRequestAt - t0 : afterTurn - t0,
      first_turn_ms: afterTurn - t0,
      meter: this._meter.snapshot(),
      bytes: this.ctx.storage.sql.databaseSize,
    }
  }
}

type Env = { ACTORS: DurableObjectNamespace<ActorDO>; THREADS: DurableObjectNamespace<ThreadDO> }

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === "/setup") {
      const resp = await worker.fetch(new Request(`http://bench/v1/actors/${COORDINATE.instance}/threads`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: COORDINATE.thread }),
      }), env as never)
      if (!resp.ok) return new Response(await resp.text(), { status: 500 })
      return Response.json({ ok: true })
    }
    const thread = env.THREADS.getByName(cloudflareThreadName(COORDINATE))
    const actorObj = env.ACTORS.getByName(COORDINATE.instance)
    if (url.pathname === "/run") {
      const { turns, startIdx = 0 } = (await request.json()) as { turns: number; startIdx?: number }
      const r = await thread.runTurns(turns, startIdx)
      const dir = await actorObj.meterSnapshot()
      return Response.json({ ...r, directoryBytes: dir.bytes, directoryMeter: dir })
    }
    if (url.pathname === "/resume") {
      const { idx } = (await request.json()) as { idx: number }
      const r = await thread.resumeOne(idx)
      return Response.json(r)
    }
    return new Response("not found", { status: 404 })
  },
}
