#!/usr/bin/env bash
# SPEC wrapper (bench.sh build step) around vercel-driver's own scripts; its measurement code (nanocode/nc.ts,
# pi/pi.ts, workload.ts) is unchanged. pi: npm ci in pi/. nanocode: reuses the nanocode-ts checkout ts-driver/build.sh
# builds under $BENCH_SRC (dist/ with nanocode_wasm_gates.wasm, node_modules), at NANOCODE_TS_SHA and NANOCODE_SDK, so
# ts-driver must be in the same bench.sh run (builds run in parallel: this waits up to 45 min for it).
set -euo pipefail
cd "$(dirname "$0")"
HERE=$(pwd)
[ -f ../ts-driver/pins.env ] && { set -a; . ../ts-driver/pins.env; set +a; }
SRC=${BENCH_SRC:-/var/tmp/ndb/src}; OUT=${BENCH_OUT:-/var/tmp/ndb/out}
SDK=${NANOCODE_SDK:-pinned}
case "$SDK" in pinned|master) LABEL=$SDK ;; *) LABEL=${SDK:0:12} ;; esac
TS=$SRC/ts-${NANOCODE_TS_SHA:0:12}-sdk-$LABEL/nanocode-ts
(cd pi && npm ci --no-audit --no-fund --loglevel=error >&2)
(cd fx && npm ci --no-audit --no-fund --loglevel=error >&2)
BUN=$(command -v bun || echo "$HOME/.bun/bin/bun")
[ -x "$BUN" ] || { echo "vercel-driver: bun not found (run setup.sh)" >&2; exit 1; }
(cd omp && "$BUN" install --frozen-lockfile >&2)
(cd omp && mkdir -p .warm.home && HOME=$PWD/.warm.home BUN_RUNTIME_TRANSPILER_CACHE_PATH=$PWD/.bun-transpiler-cache "$BUN" -e 'await import("@oh-my-pi/pi-coding-agent")' >/dev/null 2>&1 || true)
for _ in $(seq 1 270); do [ -f "$TS/dist/.ndb-sdk" ] && [ -f "$TS/dist/nanocode_wasm_gates.wasm" ] && break; sleep 10; done
[ -f "$TS/dist/.ndb-sdk" ] || { echo "vercel-driver: no nanocode-ts build at $TS (run ts-driver in the same bench.sh)" >&2; exit 1; }
echo "$TS" > .ndb-nanocode-ts
TS_FULL=$(git -C "$TS" rev-parse HEAD); SDK_FULL=$(cat "$TS/dist/.ndb-sdk")
PI=$(node -e 'console.log(require("./pi/node_modules/@earendil-works/pi-durable/package.json").version)')
DH=$(node -e 'console.log(require("./pi/node_modules/durable-harness/package.json").version)')
WL=$(node -e 'console.log(require("./pi/node_modules/@workflow/world-local/package.json").version)')
cat > "$OUT/pins-vercel-driver.json" <<EOF
{"driver": "vercel-driver", "harness": "nanocode", "version": "nanocode-ts@${TS_FULL:0:12}+sdk@${SDK_FULL:0:12}", "nanocode_ts": "$TS_FULL", "nanocode_sdk": "$SDK_FULL", "nanocode_ts_dir": "$TS", "pi_durable": "$PI", "durable_harness_pi": "$DH", "world_local_pi": "$WL", "node": "$(node --version)"}
EOF
echo "vercel-driver: nanocode-ts $TS_FULL (sdk $SDK_FULL), pi-durable $PI" >&2
