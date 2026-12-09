#!/usr/bin/env bash
# Side file: bench.sh runs it once after the matrix as extra.sh OUTDIR. Drops the ndb_nc_* Postgres databases the
# Postgres arms' run cells keep for their resumes.
set -euo pipefail
cd "$(dirname "$0")"
./run.sh --mode gc
echo "dropped ndb_nc_* databases" >&2
