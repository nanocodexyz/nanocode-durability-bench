#!/usr/bin/env bash
# build.sh: install Bun (if missing) and the pinned omp packages, warm Bun's transpiler cache, write pins-omp-driver.json.
set -euo pipefail
DRIVER="$(cd "$(dirname "$0")" && pwd)"
cd "$DRIVER"
BENCH_OUT="${BENCH_OUT:-/var/tmp/ndb/out}"
BUN_VERSION="${BUN_VERSION:-1.4.4}"   # omp 19.4.1 needs bun >= 1.4.4
OMP_VERSION="${OMP_VERSION:-}"       # optional override of @oh-my-pi/* (default: the versions package.json pins)

ver_ge() { [ "$(printf '%s\n%s\n' "$2" "$1" | sort -V | head -n1)" = "$2" ]; }
BUN="$(command -v bun || true)"
if [ -z "$BUN" ] && [ -x "$HOME/.bun/bin/bun" ]; then BUN="$HOME/.bun/bin/bun"; fi
if [ -z "$BUN" ] || ! ver_ge "$("$BUN" --version)" "$BUN_VERSION"; then
  echo "build.sh: installing bun $BUN_VERSION into ~/.bun" >&2
  curl -fsSL https://bun.sh/install | bash -s "bun-v$BUN_VERSION" >&2
  BUN="$HOME/.bun/bin/bun"
fi
echo "build.sh: bun $("$BUN" --version) at $BUN" >&2
command -v strace >/dev/null || echo "build.sh: warning: strace missing (fsync mode needs it)" >&2

if [ -n "$OMP_VERSION" ]; then
  "$BUN" add --exact "@oh-my-pi/pi-coding-agent@$OMP_VERSION" "@oh-my-pi/pi-ai@$OMP_VERSION" "@oh-my-pi/pi-utils@$OMP_VERSION" >&2
else
  "$BUN" install --frozen-lockfile >&2
fi

# Warm Bun's transpiler cache (run.sh points every run at it) so start/resume timings never pay a cold transpile.
rm -rf "$DRIVER/.bun-transpiler-cache"
WARM="$(mktemp -d)"
BUN="$BUN" ./run.sh --arm omp-jsonl --mode run --turns 2 --work "$WARM/a" >/dev/null
BUN="$BUN" ./run.sh --arm omp-jsonl --mode resume --turns 2 --work "$WARM/a" >/dev/null
rm -rf "$WARM"

mkdir -p "$BENCH_OUT"
"$BUN" -e '
  const fs = require("node:fs");
  const pkgs = {};
  for (const d of fs.readdirSync("node_modules/@oh-my-pi")) {
    try { pkgs["@oh-my-pi/" + d] = JSON.parse(fs.readFileSync("node_modules/@oh-my-pi/" + d + "/package.json", "utf8")).version; } catch {}
  }
  let node; try { node = require("node:child_process").execSync("node --version").toString().trim(); } catch {}
  const pins = {
    harness: "omp", version: pkgs["@oh-my-pi/pi-coding-agent"], package: "@oh-my-pi/pi-coding-agent",
    bun: Bun.version, bun_revision: Bun.revision, node_on_path: node, packages: pkgs,
    bun_lock_sha256: new Bun.CryptoHasher("sha256").update(fs.readFileSync("bun.lock")).digest("hex"),
  };
  fs.writeFileSync(process.argv[1], JSON.stringify(pins, null, 2) + "\n");
  console.error("build.sh: wrote " + process.argv[1]);
' "$BENCH_OUT/pins-omp-driver.json"
