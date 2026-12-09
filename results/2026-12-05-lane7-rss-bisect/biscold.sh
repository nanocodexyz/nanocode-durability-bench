#!/usr/bin/env bash
# cold resume N=6400 worker-cold, e34a59f fixed; REP repeats; THR ms threshold (bad if median > THR)
set -uo pipefail
export PATH="$HOME/.cargo/bin:/opt/node/bin:$PATH"
TS=e34a59f60c7e351723af2c94783a2171dcd123e5
cd ~/benchgit
c=$(git rev-parse --short HEAD)
rm -rf ts-driver/do/node_modules ts-driver/vercel/node_modules
NANOCODE_TS_SHA=$TS ./bench.sh --no-setup --drivers ts-driver --arms ts-cf-worker-cold --modes resume --turns 6400 --repeats ${REP:-1} --timeout 2400 --work /var/tmp/ndb/workbis --out ~/bis/cold-$c > ~/bis/cold-$c.log 2>&1
git checkout -q -- . ; git clean -qfd -e node_modules -e results >/dev/null 2>&1
m=$(python3 -c "
import json,statistics as s
v=[json.loads(l).get('resume_ms') for l in open('$HOME/bis/cold-$c/results.jsonl') if l.strip()]
v=[x for x in v if isinstance(x,(int,float))]
print(round(s.median(v),1) if v else 'NA')" 2>/dev/null || echo NA)
echo "cold $c $m $(git log -1 --format=%s)" >> ~/bis/summary.txt
[ "$m" = NA ] && exit 125
[ -z "${THR:-}" ] && exit 0
python3 -c "import sys; sys.exit(1 if $m>${THR} else 0)"
