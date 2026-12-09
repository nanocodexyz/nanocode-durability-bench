#!/bin/bash
# Interleaved head-to-head on world-local: pi-durable vs nanocode-ts/vercel (journal = today's default, gates = gate log).
# NANOCODE_TS: a nanocode-ts checkout with dist/ built (npm run build:ts) and dist/nanocode_wasm*.wasm in place.
# PI: vercel-driver/pi after npm ci. OUT: the JSONL to write.
set -u
D=$(cd "$(dirname "$0")" && pwd)
export NANOCODE_TS=${NANOCODE_TS:-$HOME/cmp/nanocode-ts}
PI=${PI:-$D/pi}
O=${OUT:-$D/results.jsonl}; : > $O
R=${RUN:-/tmp/vercel-bench}; rm -rf $R; mkdir -p $R
POINTS=${POINTS:-100 1000}
tag(){ python3 -c "import sys,json,os;[print(json.dumps({**json.loads(l),'_tag':sys.argv[1],'_load':os.getloadavg()[0]})) for l in sys.stdin if l.strip().startswith('{')]" "$1" >> $O; }
nc(){ node --disable-warning=ExperimentalWarning $D/nanocode/nc.ts "$@" 2>/dev/null | tail -1; }
pi(){ (cd $PI && timeout ${PI_TIMEOUT:-1800} node pi.ts "$@" 2>/dev/null | tail -1); }
J="--wasm dist/nanocode_wasm.wasm"
G="--gates --wasm dist/nanocode_wasm_gates.wasm"
GF="--gates --wasm dist/nanocode_wasm.wasm"
for N in $POINTS; do
  reps=3; [ $N -ge 1000 ] && reps=1
  for i in $(seq 1 $reps); do
    pi run --turns $N --dir $R/pi$N-$i | tag pi-run-$N
    nc run $J --turns $N --dir $R/nj$N-$i | tag nc-journal-run-$N
    nc run $G --turns $N --dir $R/ng$N-$i | tag nc-gates-run-$N
    nc run $GF --turns $N --dir $R/ngf$N-$i | tag nc-gates-full-run-$N
  done
  S=$(python3 -c "import json;r=[json.loads(l) for l in open('$O') if json.loads(l)['_tag']=='pi-run-$N'];print(r[0]['session_id'] if r else '')")
  for i in 1 2 3; do
    if [ -n "$S" ]; then rm -rf $R/pr; cp -a $R/pi$N-1 $R/pr; pi resume --dir $R/pr --session $S | tag pi-resume-$N; fi
    rm -rf $R/jr; cp -a $R/nj$N-1 $R/jr; nc resume $J --dir $R/jr | tag nc-journal-resume-$N
    rm -rf $R/gr; cp -a $R/ng$N-1 $R/gr; nc resume $G --dir $R/gr | tag nc-gates-resume-$N
    rm -rf $R/gfr; cp -a $R/ngf$N-1 $R/gfr; nc resume $GF --dir $R/gfr | tag nc-gates-full-resume-$N
  done
done
echo ALL-DONE