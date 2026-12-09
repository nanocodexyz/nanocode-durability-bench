#!/usr/bin/env bash
# prof_resume.sh SHA ITERS: build a 6400-turn sqlite-process store, then perf-record ITERS fresh-process resumes of it
set -euo pipefail
S=$1; IT=${2:-100}
BIN=$HOME/bins/prof-$S; P=/var/tmp/ndb/prof/$S
rm -rf $P; mkdir -p $P
A="--arm nc-gatelog-sqlite-process --turns 6400 --workload W --compact-every 200"
$BIN $A --mode run --dir $P/run > $P/run.json 2>$P/run.err
cat > $P/loop.sh <<EOF
for i in \$(seq $IT); do rm -rf $P/r; cp -r $P/run $P/r; $BIN $A --mode resume --dir $P/r | grep '^{' >> $P/resume.jsonl; done
EOF
perf record -q -F 4999 --call-graph dwarf,32768 -o $P/perf.data -- bash $P/loop.sh 2>$P/perf.err
python3 - $P/resume.jsonl <<'PY'
import json,sys,statistics as st
rs=[json.loads(l) for l in open(sys.argv[1])]
for k in ("resume_ms","resume_store_open_ms","resume_session_open_ms","resume_first_request_ms","resume_sql_bytes_read","resume_rows_read"):
    v=[r.get(k) for r in rs if r.get(k) is not None]
    if v: print(k, "median", round(st.median(v),3), "n", len(v))
PY
