#!/usr/bin/env node
import { spawn } from "node:child_process"
import { mkdirSync, writeFileSync, statSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, resolve, relative } from "node:path"
import { fileURLToPath } from "node:url"
const here = dirname(fileURLToPath(import.meta.url))
import net from "node:net"

const args = process.argv.slice(2)
function arg(name, def) {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : def
}
const mode = arg("--mode", "run")
const turns = Number(arg("--turns", "100"))
const work = resolve(arg("--work", "/tmp/tardie-work"))
const bundleDir = resolve(arg("--bundle-dir", join(here, "dist")))
const bundlePath = join(bundleDir, "worker.mjs")
const wasmNames = JSON.parse(readFileSync(join(bundleDir, "wasm-modules.json"), "utf8"))
const workerdBin = resolve(arg("--workerd", join(here, "node_modules/workerd/bin/workerd")))

mkdirSync(join(work, "do-storage"), { recursive: true })

async function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer()
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port
      s.close(() => res(p))
    })
    s.on("error", rej)
  })
}

function dirBytes(d) {
  let total = 0
  for (const ent of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, ent.name)
    if (ent.isDirectory()) total += dirBytes(p)
    else total += statSync(p).size
  }
  return total
}

function readProcIo(pid) {
  try {
    const txt = readFileSync(`/proc/${pid}/io`, "utf8")
    const out = {}
    for (const l of txt.split("\n")) {
      const m = /^(\w+):\s+(\d+)/.exec(l)
      if (m) out[m[1]] = Number(m[2])
    }
    return out
  } catch { return {} }
}

function readPeakRssMb(pid) {
  try {
    const txt = readFileSync(`/proc/${pid}/status`, "utf8")
    const m = /^VmHWM:\s+(\d+)\s+kB/m.exec(txt)
    return m ? Number(m[1]) / 1024 : null
  } catch { return null }
}

const port = await freePort()
const cfgPath = join(work, "workerd.capnp")
const cfg = `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [
    (name = "main", worker = .worker),
    (name = "disk", disk = (path = "${join(work, "do-storage")}", writable = true)),
  ],
  sockets = [ (name = "http", address = "127.0.0.1:${port}", http = (), service = "main") ]
);
const worker :Workerd.Worker = (
  modules = [
    (name = "worker.mjs", esModule = embed "${relative(work, bundlePath)}"),
${wasmNames.map(w => `    (name = "${w}", wasm = embed "${relative(work, join(bundleDir, w))}"),`).join("\n")}
  ],
  compatibilityDate = "2026-01-01",
  compatibilityFlags = ["nodejs_compat"],
  durableObjectNamespaces = [
    (className = "ActorDO", uniqueKey = "tardie-actor", enableSql = true),
    (className = "ThreadDO", uniqueKey = "tardie-thread", enableSql = true),
  ],
  durableObjectStorage = (localDisk = "disk"),
  bindings = [
    (name = "ACTORS", durableObjectNamespace = "ActorDO"),
    (name = "THREADS", durableObjectNamespace = "ThreadDO"),
  ]
);
`
writeFileSync(cfgPath, cfg)

const proc = spawn(workerdBin, ["serve", cfgPath], { stdio: ["ignore", "pipe", "pipe"] })
let errBuf = ""
proc.stderr.on("data", c => { errBuf += c.toString() })

const baseUrl = `http://127.0.0.1:${port}`
async function waitReady() {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    try {
      const r = await fetch(baseUrl + "/health")
      if (r.status === 404 || r.ok) return
    } catch {}
    await new Promise(r => setTimeout(r, 50))
  }
  throw new Error("workerd failed to start: " + errBuf)
}

try {
  await waitReady()
  if (mode === "run") {
    const setupR = await fetch(baseUrl + "/setup", { method: "POST" })
    if (!setupR.ok) throw new Error("setup failed: " + await setupR.text())
    const tWall0 = performance.now()
    const allTurnMs = []
    let lastData = null
    const batch = 25
    for (let done = 0; done < turns; done += batch) {
      const n = Math.min(batch, turns - done)
      const tb0 = performance.now()
      const runR = await fetch(baseUrl + "/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ turns: n, startIdx: done }),
      })
      if (!runR.ok) throw new Error("run failed at turn " + done + ": " + await runR.text())
      lastData = await runR.json()
      allTurnMs.push(...lastData.turnMs)
      process.stderr.write(`[tardie] done=${done + n}/${turns} batch_ms=${(performance.now() - tb0).toFixed(0)} mean=${((performance.now() - tb0)/n).toFixed(1)}ms rowsW=${lastData.meter.rowsWritten} bytes=${lastData.bytes} compactions=${lastData.compactions}\n`)
    }
    const data = lastData
    data.turnMs = allTurnMs
    const wallMs = performance.now() - tWall0
    const io = readProcIo(proc.pid)
    const rss = readPeakRssMb(proc.pid)
    proc.kill("SIGTERM")
    await new Promise(r => proc.once("exit", r))
    const diskBytes = dirBytes(join(work, "do-storage"))
    const sortedMs = [...data.turnMs].sort((a, b) => a - b)
    const p50 = sortedMs[Math.floor(sortedMs.length * 0.5)] || 0
    const p99 = sortedMs[Math.min(sortedMs.length - 1, Math.floor(sortedMs.length * 0.99))] || 0
    const rowsW = data.meter.rowsWritten + (data.directoryMeter?.rowsWritten || 0)
    const rowsR = data.meter.rowsRead + (data.directoryMeter?.rowsRead || 0)
    console.log(JSON.stringify({
      harness: "tardigrade",
      version: "0.61.0",
      arm: "tardigrade-do",
      backend: "do-sqlite",
      workload: "W",
      guarantee: "strict",
      mode: "run",
      turns,
      wall_ms: Number(wallMs.toFixed(2)),
      turn_ms_mean: Number((wallMs / turns).toFixed(3)),
      turn_ms_p50: Number(p50.toFixed(3)),
      turn_ms_p99: Number(p99.toFixed(3)),
      rows_written: rowsW,
      rows_written_per_turn: Number((rowsW / turns).toFixed(2)),
      rows_read: rowsR,
      rows_read_per_turn: Number((rowsR / turns).toFixed(2)),
      do_sqlite_bytes: data.bytes + (data.directoryBytes || 0),
      disk_bytes_after_close: diskBytes,
      write_bytes: io.write_bytes ?? null,
      peak_rss_mb: rss ? Number(rss.toFixed(2)) : null,
      compactions: data.compactions,
      model_calls: data.modelCalls,
      max_single_value_bytes: data.meter.maxSingleValueBytes,
    }))
  } else if (mode === "resume") {
    const tCold0 = performance.now()
    const r1 = await fetch(baseUrl + "/resume", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idx: turns }),
    })
    if (!r1.ok) throw new Error("cold resume failed: " + await r1.text())
    const cold = await r1.json()
    const coldWall = performance.now() - tCold0

    const tWarm0 = performance.now()
    const r2 = await fetch(baseUrl + "/resume", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idx: turns + 1 }),
    })
    if (!r2.ok) throw new Error("warm resume failed: " + await r2.text())
    const warm = await r2.json()
    const warmWall = performance.now() - tWarm0

    proc.kill("SIGTERM")
    await new Promise(r => proc.once("exit", r))
    console.log(JSON.stringify({
      harness: "tardigrade",
      version: "0.61.0",
      arm: "tardigrade-do",
      backend: "do-sqlite",
      workload: "W",
      guarantee: "strict",
      mode: "resume",
      turns,
      resume_ms: Number(coldWall.toFixed(2)),
      resume_open_ms: Number(cold.open_ms.toFixed(2)),
      resume_first_request_ms: Number(cold.first_request_ms.toFixed(2)),
      resume_first_turn_ms: Number(cold.first_turn_ms.toFixed(2)),
      resume_rows_read: cold.meter.rowsRead,
      resume_rows_written: cold.meter.rowsWritten,
      resume_warm_ms: Number(warmWall.toFixed(2)),
      resume_warm_first_request_ms: Number(warm.first_request_ms.toFixed(2)),
    }))
  }
} catch (err) {
  proc.kill("SIGKILL")
  console.error(err, errBuf)
  process.exit(1)
}
