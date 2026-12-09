#!/usr/bin/env bash
# build.sh: build the nanocode driver against nanocode NC_SHA (top-level pins.env; default master head).
#   Clones https://github.com/nanocodexyz/nanocode under $BENCH_SRC (default /var/tmp/ndb/src), generates the driver's
#   Cargo.toml in $NC_BUILD (default /var/tmp/ndb/build/nanocode-driver: path deps into that checkout, its
#   [patch.crates-io], [profile.release*] and [profile.dist*] sections and Cargo.lock, matching the standalone h2h Cargo build), builds it with --profile dist (the shipped profile: opt-level z,
#   fat LTO, codegen-units 1, panic abort), links bin/nanocode-driver here and writes $BENCH_OUT/pins-nanocode.json.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
[ -f "$HERE/../pins.env" ] && . "$HERE/../pins.env"
NC_SHA=${NC_SHA:-master}
SRC=${BENCH_SRC:-/var/tmp/ndb/src}; OUT=${BENCH_OUT:-/var/tmp/ndb/out}; B=${NC_BUILD:-/var/tmp/ndb/build/nanocode-driver}
export PATH="$HOME/.cargo/bin:$PATH"
mkdir -p "$SRC" "$OUT" "$B"
NC="$SRC/nanocode"
[ -e "$NC/.git" ] || git clone -q https://github.com/nanocodexyz/nanocode "$NC"
git -C "$NC" fetch -q origin
case "$NC_SHA" in master|main|HEAD|"") REF=origin/master ;; *) REF=$NC_SHA ;; esac
git -C "$NC" checkout -q --detach "$REF"
FULL=$(git -C "$NC" rev-parse HEAD)
# Since fb6f3b794 nanocode-code-mode is behind the code-mode feature (default on); the facade needs it unless
# built with --cfg nanocode_gates_only, so enable it where it exists (earlier SHAs always linked it).
NC_FEATURES=""; grep -q '^code-mode *=' "$NC/crates/nanocode/Cargo.toml" && NC_FEATURES=', features = ["code-mode"]'
# nanocode's binaries allocate through nanocode_sys::alloc::Heap (bin/nanocode/src/main.rs); the driver does the same
# where the checkout has it (feature "heap"), so peak RSS is the shipped allocator's, not glibc's.
HEAP_DEP=""; HEAP_FEATURE=""; ALLOCATOR=system
if grep -q '^pub struct Heap;' "$NC/crates/core/sys/src/alloc/mod.rs" 2>/dev/null; then
  HEAP_DEP="nanocode-sys = { path = \"$NC/crates/core/sys\" }
"
  HEAP_FEATURE='"heap"'; ALLOCATOR=nanocode-heap
fi
FEATURES=$(printf '%s\n' "$HEAP_FEATURE" | grep -v '^$' | paste -sd, - || true)
{
cat <<TOML
[package]
name = "nanocode-driver"
version = "0.1.0"
edition = "2024"
publish = false

[workspace]

[[bin]]
name = "nanocode-driver"
path = "$HERE/src/main.rs"

[dependencies]
nanocode = { path = "$NC/crates/nanocode", default-features = false$NC_FEATURES }
nanocode-agent = { path = "$NC/crates/runtime/agent" }
nanocode-durability-core = { path = "$NC/crates/core/durability" }
nanocode-gatelog = { path = "$NC/crates/core/gatelog" }
nanocode-gates = { path = "$NC/crates/runtime/gates" }
nanocode-store-sql = { path = "$NC/crates/integrations/store-sql" }
nanocode-store-sqlite = { path = "$NC/crates/integrations/store-sqlite" }
${HEAP_DEP}nanocode-executor = { path = "$NC/crates/core/executor" }
nanocode-http = { path = "$NC/crates/core/http" }
nanocode-sync = { path = "$NC/crates/core/sync" }
nanocode-platform = { path = "$NC/crates/core/platform" }
nanocode-tool-host = { path = "$NC/crates/runtime/tool-host" }
serde_json = { version = "1", features = ["float_roundtrip", "raw_value"] }

[features]
default = [$FEATURES]
heap = []

TOML
awk '/^\[profile\.(release|dist)/{on=1} /^\[profile\.(fast|lite|profiling|bench|wasm|ci|dev)/{on=0} on' "$NC/Cargo.toml"
echo
echo "[patch.crates-io]"
awk '/^\[patch\.crates-io\]/{on=1;next} /^\[/{on=0} on && NF' "$NC/Cargo.toml" | sed -E "s#path = \"#path = \"$NC/#"
} > "$B/Cargo.toml"
mkdir -p "$B/.cargo" && awk '/^\[env\]/{on=1;print;next} /^\[/{on=0} on' "$NC/.cargo/config.toml" > "$B/.cargo/config.toml"
[ -f "$B/.nc" ] && [ "$(cat "$B/.nc")" = "$FULL:dist" ] || cp "$NC/Cargo.lock" "$B/Cargo.lock"
(cd "$B" && NANOCODE_COMMIT=$FULL cargo build --profile dist -q)
echo "$FULL:dist" > "$B/.nc"
mkdir -p "$HERE/bin" && ln -sfn "$B/target/dist/nanocode-driver" "$HERE/bin/nanocode-driver"
cat > "$OUT/pins-nanocode.json" <<EOF
{"harness": "nanocode", "version": "$FULL", "nanocode": "$FULL", "nanocode_ref": "$NC_SHA",
 "bench": "$(git -C "$HERE" rev-parse HEAD 2>/dev/null || echo unknown)", "rustc": "$(cd "$NC" && rustc --version)",
 "profile": "dist", "allocator": "$ALLOCATOR", "sqlite": "rusqlite 0.38 bundled", "postgres": "$( (/usr/lib/postgresql/18/bin/postgres --version || psql --version) 2>/dev/null | head -1)"}
EOF
cat "$OUT/pins-nanocode.json"
