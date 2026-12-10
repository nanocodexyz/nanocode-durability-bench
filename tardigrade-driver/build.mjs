import { build } from "esbuild"
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const outDir = join(here, "dist")
mkdirSync(outDir, { recursive: true })
const wasmModules = []

await build({
  entryPoints: [join(here, "tardie-worker.ts")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  conditions: ["workerd", "worker", "browser", "import", "default"],
  mainFields: ["module", "main"],
  external: ["cloudflare:workers", "node:*"],
  outfile: join(outDir, "worker.mjs"),
  plugins: [{
    name: "workerd-wasm",
    setup(b) {
      b.onResolve({ filter: /\.wasm$/ }, args => {
        const full = resolve(args.resolveDir, args.path)
        const name = basename(full)
        copyFileSync(full, join(outDir, name))
        if (!wasmModules.includes(name)) wasmModules.push(name)
        return { path: "./" + name, external: true }
      })
    },
  }],
})

writeFileSync(join(outDir, "wasm-modules.json"), JSON.stringify(wasmModules, null, 2))
console.log("Bundled worker.mjs +", wasmModules.length, "wasm modules")
