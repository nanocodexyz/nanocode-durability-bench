#!/usr/bin/env bash
# gc.sh: after exp.sh, force a full V8 collection after every turn (inspector HeapProfiler.collectGarbage) on P and E
set -uo pipefail
until grep -q EXP-DONE ~/x/summary.txt 2>/dev/null; do sleep 10; done
cd ~/benchgit
for v in Pgc:41269ef Egc:edbf9e7; do n=${v%%:*}; c=${v##*:}; rm -rf ~/mx-$n; git worktree add -f --detach ~/mx-$n $c >/dev/null 2>&1
  python3 - ~/mx-$n/ts-driver/do/run.mjs <<'EOF'
import sys
p=sys.argv[1]; s=open(p).read()
old="\t\t\tconst u = await heap.usage();"
assert s.count(old)==1
s=s.replace(old,"\t\t\tif (process.env.FORCE_GC) await heap.retained(() => call(server, \"/stats\"));\n"+old)
open(p,'w').write(s)
EOF
done
export FORCE_GC=1
sed "/^mk /d;/^(cd ~\/mx-/d;s/^echo EXP-DONE.*/echo GC-DONE >> ~\/x\/summary.txt/" ~/exp.sh > ~/exp-gc.sh
ROUNDS=4 VARIANTS="Pgc Egc" bash ~/exp-gc.sh
