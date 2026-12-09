#!/usr/bin/env bash
# build.sh: install pinned @openai/codex, smoke-verify, and write pins-codex-driver.json.
set -euo pipefail
DRIVER="$(cd "$(dirname "$0")" && pwd)"
cd "$DRIVER"
BENCH_OUT="${BENCH_OUT:-/var/tmp/ndb/out}"
CODEX_VERSION="${CODEX_VERSION:-}"

if [ -n "$CODEX_VERSION" ]; then
  npm install --no-audit --no-fund --save-exact "@openai/codex@$CODEX_VERSION" >&2
else
  npm install --no-audit --no-fund >&2
fi

CODEX_BIN="$DRIVER/node_modules/.bin/codex"
[ -x "$CODEX_BIN" ] || { echo "build.sh: codex binary missing at $CODEX_BIN" >&2; exit 1; }
echo "build.sh: codex $("$CODEX_BIN" --version)" >&2
command -v strace >/dev/null || echo "build.sh: warning: strace missing (fsync mode needs it)" >&2
if [ -f ../workload-t/wt_emit.c ] && command -v cc >/dev/null; then
  cc -O2 -o ./wt_emit ../workload-t/wt_emit.c
fi

# Quick 2-turn run + resume smoke check
WARM="$(mktemp -d)"
./run.sh --arm codex-sqlite-jsonl --mode run --turns 2 --work "$WARM/a" >/dev/null
./run.sh --arm codex-sqlite-jsonl --mode resume --turns 2 --work "$WARM/a" >/dev/null
rm -rf "$WARM"

mkdir -p "$BENCH_OUT"
node -e '
  const fs = require("node:fs");
  const { execFileSync } = require("node:child_process");
  const pkg = JSON.parse(fs.readFileSync("node_modules/@openai/codex/package.json", "utf8"));
  const cliVer = execFileSync("./node_modules/.bin/codex", ["--version"], { encoding: "utf8" }).trim();
  const pins = {
    harness: "codex",
    version: pkg.version,
    package: "@openai/codex",
    cli_version: cliVer,
    node: process.version,
  };
  fs.writeFileSync(process.argv[1], JSON.stringify(pins, null, 2) + "\n");
  console.error("build.sh: wrote " + process.argv[1]);
' "$BENCH_OUT/pins-codex-driver.json"
