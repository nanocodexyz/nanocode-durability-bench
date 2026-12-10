# Tardigrade Durable Object Driver (`tardie`)

Drives [Tardigrade](https://github.com/clavia-labs/tardigrade) (`tardie@0.61.0`, commit `2b65ce2c6b`) on
local `workerd` with Cloudflare Durable Objects SQLite storage on `SPEC.md` Workload W (200 B prompt,
1,200 B `read` tool output, 300 B answer, 200K-token auto-compaction).

Wraps `ctx.storage.sql` with `do-meter.mjs` (Cloudflare's 8 MB single-value limit) to measure
`rows_written`, `rows_read`, DO SQLite size, `/proc/pid/io` `write_bytes`, per-turn latency, and
cold/warm resume latency.

Note: `createActorWorker` is configured with `watchdog: { policy: { maxAttempts: 1_000_000 } }`
because Tardigrade's default watchdog `maxAttempts: 20` blocks recovery after 20 back-to-back turns
in a single local DO lifetime.

## Usage

```bash
npm install
node node_modules/workerd/install.js
node node_modules/esbuild/install.js
node build.mjs
node do-run.mjs --mode run --turns 1000 --work /tmp/tardie-1000
node do-run.mjs --mode resume --turns 1000 --work /tmp/tardie-1000
```
