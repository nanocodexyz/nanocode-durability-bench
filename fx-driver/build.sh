#!/usr/bin/env bash
# build.sh: install libfx (pinned in package.json / package-lock.json) and write $BENCH_OUT/pins-fx-driver.json.
# FX_VERSION=x.y.z overrides the libfx version (installed with --no-save on top of the lockfile).
set -euo pipefail
cd "$(dirname "$0")"
BENCH_OUT=${BENCH_OUT:-/var/tmp/ndb/out}
mkdir -p "$BENCH_OUT"
NODE_WANT=24.11.1
node_major() { node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }
if ! command -v node >/dev/null || [ "$(node_major)" -lt 22 ]; then
  if [ ! -x "$HOME/.local/node/bin/node" ]; then
    echo "build.sh: installing Node $NODE_WANT into ~/.local/node" >&2
    mkdir -p "$HOME/.local/node"
    curl -fsSL "https://nodejs.org/dist/v$NODE_WANT/node-v$NODE_WANT-linux-x64.tar.xz" | tar -xJ -C "$HOME/.local/node" --strip-components=1
  fi
  export PATH="$HOME/.local/node/bin:$PATH"
fi
npm ci --no-audit --no-fund >&2
if [ -n "${FX_VERSION:-}" ]; then
  npm install --no-save --no-audit --no-fund "libfx@$FX_VERSION" >&2
fi
BENCH_OUT="$BENCH_OUT" npm_version="$(npm --version)" node --input-type=module -e '
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const pkg = (p) => JSON.parse(readFileSync(p + "/package.json", "utf8"));
const fx = pkg("node_modules/libfx");
const addons = {};
for (const d of readdirSync("node_modules/@libfx")) addons["@libfx/" + d] = pkg("node_modules/@libfx/" + d).version;
// The Workflow local World libfx bundles for local(): its name@version string is in the bundle.
const lm = readFileSync("node_modules/libfx/durable/local.mjs", "utf8").match(/name:"@workflow\/world-local",version:"([^"]+)"/);
const local = lm ? "@workflow/world-local@" + lm[1] : null;
const { getBackendInfo } = await import("libfx");
let backend = null;
try { backend = await getBackendInfo(); } catch (e) { backend = { error: String(e) }; }
const pins = {
  harness: "fx", version: fx.version, driver: "fx-driver", libfx: fx.version, libfx_api: "createFxAgent",
  native_addons: addons, workflow_world_local: local, backend_info: backend,
  node: process.versions.node, v8: process.versions.v8, npm: null, platform: process.platform + "-" + process.arch,
};
pins.npm = process.env.npm_version || null;
writeFileSync(process.env.BENCH_OUT + "/pins-fx-driver.json", JSON.stringify(pins, null, 2) + "\n");
console.error("build.sh: wrote " + process.env.BENCH_OUT + "/pins-fx-driver.json");
' 
