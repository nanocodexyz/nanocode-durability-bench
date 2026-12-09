#!/usr/bin/env bash
# Side file: Allen's own benchmark (tools/allen-bench --scenario all --json) at the built commit. bench.sh runs it
# once after the matrix as extra.sh OUTDIR.
set -euo pipefail
cd "$(dirname "$0")"
out=${1:?usage: extra.sh OUTDIR}
mkdir -p "$out"
bin=../.src/allen/tools/allen-bench/target/release/allen-bench
(cd ../.src/allen && "$OLDPWD/$bin" --scenario all --json) > "$out/allen-bench.json" 2> "$out/allen-bench.err"
echo "wrote $out/allen-bench.json" >&2
