#!/usr/bin/env bash
# build.sh: clone nanocode-ts and the nanocode SDK, install nanocode-ts as it ships (npm ci: its release WASM:
# nanocode_wasm_gates.wasm for the Durable Object arms, nanocode_wasm.wasm for the Vercel arms, and its TypeScript),
# install the DO harness deps (workerd, rolldown), bundle the Durable Object, and write $BENCH_OUT/pins-ts.json.
set -euo pipefail
cd "$(dirname "$0")"
HERE=$(pwd)
set -a; . ./pins.env; set +a
TS_SHA=$NANOCODE_TS_SHA
SDK=$NANOCODE_SDK
SRC=${BENCH_SRC:-/var/tmp/ndb/src}
OUT=${BENCH_OUT:-/var/tmp/ndb/out}
export PATH="$HOME/.cargo/bin:$PATH" SHIPPY_REMOTE_BUILD=0
# The build fetches crates (npm ci prepare, cargo fetch); a host-wide offline setting would fail it.
unset CARGO_NET_OFFLINE
mkdir -p "$SRC" "$OUT" .build
clone() { # url dir rev
  [ -d "$2/.git" ] || git clone -q "$1" "$2"
  git -C "$2" fetch -q origin
  git -C "$2" checkout -q --detach "$3"
  git -C "$2" rev-parse HEAD
}
case "$SDK" in pinned|master) SDK_LABEL=$SDK ;; *) SDK_LABEL=${SDK:0:12} ;; esac
W="$SRC/ts-${TS_SHA:0:12}-sdk-$SDK_LABEL"
mkdir -p "$W"
TS_FULL=$(clone "$NANOCODE_TS_REPO" "$W/nanocode-ts" "$TS_SHA")
SDK_PIN=$(jq -r .revision "$W/nanocode-ts/sdk-revision.json")
SDK_MASTER=$(git ls-remote "$NANOCODE_REPO" refs/heads/master | cut -f1)
case "$SDK" in pinned) SDK_REV=$SDK_PIN ;; master) SDK_REV=$SDK_MASTER ;; *) SDK_REV=$SDK ;; esac
SDK_FULL=$(clone "$NANOCODE_REPO" "$W/nanocodex" "$SDK_REV")
cd "$W/nanocode-ts"
# .ndb-prepare.log marks a dist this script built; a dist an older build.sh left behind (no log) is rebuilt.
if [ ! -f .ndb-prepare.log ] || [ ! -f dist/nanocode_wasm.wasm ] || [ ! -f dist/nanocode_wasm_gates.wasm ] || [ "$(cat dist/.ndb-sdk 2>/dev/null)" != "$SDK_FULL" ]; then
  if [ "$SDK_FULL" = "$SDK_PIN" ]; then
    # The build nanocode-ts ships: npm ci's prepare fetches the WASM its release workflow built for these sources (or
    # builds it when that release does not exist yet) and builds the TypeScript.
    npm ci --no-audit --no-fund --loglevel=error 2>&1 | tee .ndb-prepare.log >&2
  else
    # Another SDK than sdk-revision.json pins has no release: build from source (fetching its Cargo.lock crates).
    [ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund --loglevel=error
    for crate in . interpreter python; do [ -f "$crate/Cargo.lock" ] && (cd "$crate" && cargo fetch >&2); done
    npm run build >&2
    echo "built from source" > .ndb-prepare.log
  fi
  echo "$SDK_FULL" > dist/.ndb-sdk
fi
WASM_FROM=$(grep -m1 -o 'WASM build [0-9a-f]* from [^ ]*' .ndb-prepare.log | head -n1 | sed 's/.* from //' || true)
WASM_FROM=${WASM_FROM:-source}
cd "$HERE/do"
[ -d node_modules ] || npm ci --no-audit --no-fund --loglevel=error
cd "$HERE"
VERSION="nanocode-ts@${TS_FULL:0:12}+sdk@${SDK_FULL:0:12}"
node do/bundle.mjs "$W/nanocode-ts/dist" .build/do-bundle "$VERSION" >&2
rm -rf .build/do-bundle-v6w
cat > .build/pins-ts.json <<EOF
{"harness": "nanocode", "driver": "ts", "version": "$VERSION", "nanocode_ts": "$TS_FULL", "nanocode_sdk": "$SDK_FULL",
 "sdk_pinned": "$SDK_PIN", "sdk_master_head": "$SDK_MASTER", "sdk_mode": "$SDK", "nanocode_ts_dir": "$W/nanocode-ts",
 "workerd": "$(jq -r .version do/node_modules/workerd/package.json)", "rolldown": "$(jq -r .version do/node_modules/rolldown/package.json)",
 "durable_harness": "$(jq -r .version "$W/nanocode-ts/node_modules/durable-harness/package.json")",
 "world_local": "$(jq -r .version "$W/nanocode-ts/node_modules/@workflow/world-local/package.json")",
 "gates_wasm_bytes": $(stat -c %s "$W/nanocode-ts/dist/nanocode_wasm_gates.wasm"), "gates_wasm_sha256": "$(sha256sum "$W/nanocode-ts/dist/nanocode_wasm_gates.wasm" | cut -c1-16)",
 "wasm_bytes": $(stat -c %s "$W/nanocode-ts/dist/nanocode_wasm.wasm"), "wasm_sha256": "$(sha256sum "$W/nanocode-ts/dist/nanocode_wasm.wasm" | cut -c1-16)",
 "wasm_fingerprint": "$(jq -r .fingerprint "$W/nanocode-ts/dist/nanocode-wasm.json")", "wasm_from": "$WASM_FROM",
 "node": "$(node --version)", "rustc": "$(cd "$W/nanocode-ts" && rustc --version)"}
EOF
cp .build/pins-ts.json "$OUT/pins-ts.json"
cat .build/pins-ts.json
