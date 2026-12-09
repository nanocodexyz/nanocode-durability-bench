#!/usr/bin/env bash
# usage: rsstest.sh DIR LABEL ; worker-warm N=1000 x3 peak RSS, nanocode-ts e34a59f
set -uo pipefail
export PATH="$HOME/.cargo/bin:/opt/node/bin:$PATH"
cd "$1"
rm -rf ts-driver/do/node_modules ts-driver/vercel/node_modules
NANOCODE_TS_SHA=e34a59f60c7e351723af2c94783a2171dcd123e5 ./bench.sh --no-setup --drivers ts-driver --arms ts-cf-worker-warm --modes run --turns 1000 --repeats 3 --timeout 1200 --work /var/tmp/ndb/workmech --out ~/mech/$2 > ~/mech/$2.log 2>&1
python3 -c "
import json,statistics as s
r=[json.loads(l) for l in open('$HOME/mech/$2/results.jsonl') if l.strip()]
f=lambda k:round(s.median([x[k] for x in r if isinstance(x.get(k),(int,float))]),2)
print('$2', 'rss',f('peak_rss_mb'),'heap_total',f('heap_total_peak_mib'),'heap',f('heap_peak_mib'))" >> ~/mech/summary.txt 2>&1 || echo "$2 NA" >> ~/mech/summary.txt

