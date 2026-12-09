#!/usr/bin/env bash
set -uo pipefail
export PATH="$HOME/.cargo/bin:/opt/node/bin:$PATH"
TS=e34a59f60c7e351723af2c94783a2171dcd123e5
cd ~/benchgit
c=$(git rev-parse --short HEAD)
rm -rf ts-driver/do/node_modules ts-driver/vercel/node_modules
NANOCODE_TS_SHA=$TS ./bench.sh --no-setup --drivers ts-driver --arms ts-cf-worker-warm --modes run --turns 1000 --repeats 3 --timeout 1200 --work /var/tmp/ndb/workbis --out ~/bis/$c > ~/bis/$c.log 2>&1
git checkout -q -- . ; git clean -qfd -e node_modules -e results >/dev/null 2>&1
m=$(python3 -c "
import json,statistics as s
v=[json.loads(l).get('peak_rss_mb') for l in open('$HOME/bis/$c/results.jsonl') if l.strip()]
v=[x for x in v if isinstance(x,(int,float))]
print(round(s.median(v),1) if v else 'NA')" 2>/dev/null || echo NA)
echo "rss $c $m $(git log -1 --format=%s)" >> ~/bis/summary.txt
[ "$m" = NA ] && exit 125
python3 -c "import sys; sys.exit(1 if $m>312 else 0)"
