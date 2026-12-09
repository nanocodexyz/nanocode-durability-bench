#!/usr/bin/env bash
# build.sh: install pi-driver's pinned npm packages (package-lock.json) and write $BENCH_OUT/pins-pi-driver.json.
# PI_VERSION overrides the pi-durable/pi-ai/chord/pi-schema version (default: package.json, 1.7.0).
set -euo pipefail
cd "$(dirname "$0")"
OUT=${BENCH_OUT:-/var/tmp/ndb/out}
mkdir -p "$OUT"
command -v node >/dev/null || { echo "node missing (setup.sh installs Node 24)" >&2; exit 1; }
command -v strace >/dev/null || echo "warning: strace missing, fsync mode will fail" >&2
if [ -n "${PI_VERSION:-}" ]; then
  npm install --no-audit --no-fund --silent "@earendil-works/pi-durable@$PI_VERSION" "@earendil-works/pi-ai@$PI_VERSION" "@earendil-works/chord@$PI_VERSION" "@earendil-works/pi-schema@$PI_VERSION"
else
  npm ci --no-audit --no-fund --silent
fi
node -e '
const v = (p) => require("./node_modules/" + p + "/package.json").version;
const pins = { harness: "pi-durable", version: v("@earendil-works/pi-durable"), "pi-ai": v("@earendil-works/pi-ai"), chord: v("@earendil-works/chord"),
  "pi-schema": v("@earendil-works/pi-schema"), workerd: v("workerd"), rolldown: v("rolldown"), node: process.version, sqlite: process.versions.sqlite };
require("fs").writeFileSync(process.argv[1], JSON.stringify(pins, null, 2) + "\n");
console.log(JSON.stringify(pins));
' "$OUT/pins-pi-driver.json"
