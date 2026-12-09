#!/usr/bin/env bash
# Build the Allen driver against National-Compute/allen at ALLEN_SHA (pins.env; a branch name means its head).
# Also builds Allen's own tools/allen-bench for the side file extra.sh writes.
set -euo pipefail
cd "$(dirname "$0")"
BENCH_SRC=${BENCH_SRC:-/var/tmp/ndb/src}
BENCH_OUT=${BENCH_OUT:-$PWD/../results/local}
ALLEN_SHA=${ALLEN_SHA:-main}
ALLEN_REPO_URL=${ALLEN_REPO_URL:-https://github.com/National-Compute/allen}
export PATH="$HOME/.cargo/bin:$PATH"
mkdir -p "$BENCH_SRC" "$BENCH_OUT"
src=$BENCH_SRC/allen
[ -d "$src/.git" ] || git clone -q "$ALLEN_REPO_URL" "$src"
git -C "$src" fetch -q origin
if git -C "$src" rev-parse -q --verify "origin/$ALLEN_SHA^{commit}" >/dev/null; then ref=origin/$ALLEN_SHA; else ref=$ALLEN_SHA; fi
git -C "$src" checkout -q --detach "$ref"
sha=$(git -C "$src" rev-parse HEAD)
mkdir -p ../.src && ln -sfn "$src" ../.src/allen
# Build with the toolchain Allen pins (rust-toolchain.toml), falling back to the default one.
tc=$(sed -n 's/^channel *= *"\(.*\)"/\1/p' "$src/rust-toolchain.toml" 2>/dev/null || true)
if [ -n "$tc" ]; then rustup toolchain install "$tc" --profile minimal >/dev/null 2>&1 || tc=""; fi
export RUSTUP_TOOLCHAIN=${tc:-stable}
ALLEN_COMMIT=$sha cargo build --release -q
(cd "$src/tools/allen-bench" && cargo build --release -q)
sqlite=$(grep -A1 'name = "libsqlite3-sys"' Cargo.lock | sed -n 's/version = "\(.*\)"/\1/p')
cat > "$BENCH_OUT/pins-allen-driver.json" <<EOF
{"driver":"allen-driver","harness":"allen","version":"$sha","allen_ref":"$ALLEN_SHA","repo":"$ALLEN_REPO_URL","rustc":"$(rustc --version)","libsqlite3_sys":"$sqlite","sqlite":"bundled"}
EOF
echo "allen-driver built at allen $sha ($(rustc --version))" >&2
