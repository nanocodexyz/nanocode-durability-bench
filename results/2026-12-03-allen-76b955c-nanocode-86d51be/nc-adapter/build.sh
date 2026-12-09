#!/usr/bin/env bash
# Box-local adapter (NOT committed; nanocode-driver/ belongs to the nc lane): builds the existing nanocode-driver
# against nanocodexyz/nanocode at NC_SHA, reachable at the absolute path its Cargo.toml expects.
set -euo pipefail
cd "$(dirname "$0")"
BENCH_SRC=${BENCH_SRC:-/var/tmp/ndb/src}; BENCH_OUT=${BENCH_OUT:-/var/tmp/ndb/out}; NC_SHA=${NC_SHA:-master}
export PATH="$HOME/.cargo/bin:$PATH"
mkdir -p "$BENCH_SRC" "$BENCH_OUT"
src=$BENCH_SRC/nanocode
[ -d "$src/.git" ] || git clone -q https://github.com/nanocodexyz/nanocode "$src"
git -C "$src" fetch -q origin
if git -C "$src" rev-parse -q --verify "origin/$NC_SHA^{commit}" >/dev/null; then ref=origin/$NC_SHA; else ref=$NC_SHA; fi
git -C "$src" checkout -q --detach "$ref"
sudo mkdir -p /workspace/cmp && sudo ln -sfn "$src" /workspace/cmp/nanocode
cargo build --release -q
sha=$(git -C "$src" rev-parse HEAD)
echo "{\"driver\":\"nanocode-driver\",\"harness\":\"nanocode\",\"version\":\"$sha\",\"nc_ref\":\"$NC_SHA\",\"rustc\":\"$(rustc --version)\",\"adapter\":\"core-lane box-local adapter over the pre-SPEC CLI\"}" > "$BENCH_OUT/pins-nanocode-driver.json"
