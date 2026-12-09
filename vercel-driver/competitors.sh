#!/bin/bash
# Interleaved Vercel row with the competitors: pi-durable and nanocode-ts/vercel gates (nc.ts --gates, gates wasm) on
# world-local, fx (libfx durable-local, the local twin of libfx/durable-vercel) on world-local, and Oh My Pi on Bun with
# its SqlSessionStorage in Postgres (omp/omp.ts). Allen has no store that outlives a function instance (README).
# NANOCODE_TS: a nanocode-ts checkout with dist/ built and dist/nanocode_wasm_gates.wasm. OMP_PG_URL: a Postgres the
# omp arm may create tables in. NC2_TS + NC2_ARGS: a second nanocode-ts tree and its nc.ts flags (arm nc2), NC3_TS + NC3_ARGS the same for arm nc3. PI2: a copy of pi/ whose
# world-local carries patches/world-local-5.1.2-listing.patch (arm pi2). LOCK: every timed process runs under flock on it (shared machine). PRIO=1: and at nice
# -10 (prio.sh), so nice-0 builds on a shared machine take less of its CPU. OUT: the JSONL.
set -u
D=$(cd "$(dirname "$0")" && pwd)
export NANOCODE_TS=${NANOCODE_TS:?NANOCODE_TS}
export OMP_PG_URL=${OMP_PG_URL:-postgres://postgres@127.0.0.1:54329/postgres}
O=${OUT:-$D/results-competitors.jsonl}; : > $O
R=${RUN:-/tmp/vercel-competitors}; rm -rf $R; mkdir -p $R
POINTS=${POINTS:-100}
ARMS=${ARMS:-pi nc fx omp}
LOCK=${LOCK:-/tmp/nanocode-durability-bench.lock}
L="flock $LOCK ${PRIO:+bash $D/prio.sh}"
TO=${TIMEOUT:-1500}
export BUN_RUNTIME_TRANSPILER_CACHE_PATH=$D/omp/.bun-transpiler-cache NO_COLOR=1
tag(){ python3 -c "import sys,json,os;[print(json.dumps({**json.loads(l),'_tag':sys.argv[1],'_load':os.getloadavg()[0]})) for l in sys.stdin if l.strip().startswith('{')]" "$1" >> $O; }
dnf(){ echo "{\"_tag\": \"$1\", \"dnf\": true, \"timeout_s\": $TO}" >> $O; }
pi(){ (cd $D/pi && $L timeout $TO node --disable-warning=ExperimentalWarning pi.ts "$@" 2>/dev/null | tail -1); }
nc(){ $L timeout $TO node --disable-warning=ExperimentalWarning $D/nanocode/nc.ts "$@" --gates --wasm dist/nanocode_wasm_gates.wasm ${NC_ROTATE:+--rotate-events $NC_ROTATE} 2>/dev/null | tail -1; }
nc2(){ NANOCODE_TS=$NC2_TS $L timeout $TO node --disable-warning=ExperimentalWarning $D/nanocode/nc.ts "$@" --gates --wasm dist/nanocode_wasm_gates.wasm $NC2_ARGS 2>/dev/null | tail -1; }
nc3(){ NANOCODE_TS=$NC3_TS $L timeout $TO node --disable-warning=ExperimentalWarning $D/nanocode/nc.ts "$@" --gates --wasm dist/nanocode_wasm_gates.wasm $NC3_ARGS 2>/dev/null | tail -1; }
pi2(){ (cd $PI2 && $L timeout $TO node --disable-warning=ExperimentalWarning pi.ts "$@" 2>/dev/null | tail -1); }
fx(){ (cd $D/fx && $L timeout $TO node --disable-warning=ExperimentalWarning fx.ts "$@" 2>/dev/null | tail -1); }
omp(){ local dir=$3; (cd $D/omp && HOME=$dir.home $L timeout $TO bun omp.ts "$@" 2>/dev/null | tail -1); }
psqlc(){ psql "$OMP_PG_URL" -qtAc "$1"; }
one(){ local t=$1; shift; local line; line=$("$@"); if [ -n "$line" ]; then echo "$line" | tag $t; else dnf $t; fi; }
has(){ case " $ARMS " in *" $1 "*) return 0;; esac; return 1; }
# warm the bun transpiler cache outside the measurement
mkdir -p $R/warm.home; (cd $D/omp && HOME=$R/warm.home bun omp.ts run --turns 1 --dir $R/warm --table warm_$$ >/dev/null 2>&1) || true
for N in $POINTS; do
  reps=${REPS:-3}; [ $N -ge 1000 ] && reps=${REPS_LONG:-1}
  for i in $(seq 1 $reps); do
    has pi && one pi-run-$N pi run --turns $N --dir $R/pi$N-$i
    has nc && one nc-gates-run-$N nc run --turns $N --dir $R/ng$N-$i
    has nc2 && one nc2-gates-run-$N nc2 run --turns $N --dir $R/n2$N-$i
    has nc3 && one nc3-gates-run-$N nc3 run --turns $N --dir $R/n3$N-$i
    has pi2 && one pi2-run-$N pi2 run --turns $N --dir $R/p2$N-$i
    has fx && one fx-run-$N fx run --turns $N --dir $R/fx$N-$i
    has omp && mkdir -p $R/omp$N-$i.home && one omp-pg-run-$N omp run --dir $R/omp$N-$i --turns $N --table r${N}_${i}_$$
  done
  S=$(python3 -c "import json;r=[json.loads(l) for l in open('$O')];r=[x for x in r if x['_tag']=='pi-run-$N' and 'session_id' in x];print(r[0]['session_id'] if r else '')")
  for i in 1 2 3; do
    if has pi && [ -n "$S" ]; then rm -rf $R/pr; cp -a $R/pi$N-1 $R/pr; one pi-resume-$N pi resume --dir $R/pr --session $S; fi
    if has nc && [ -f $R/ng$N-1/session ]; then rm -rf $R/gr; cp -a $R/ng$N-1 $R/gr; one nc-gates-resume-$N nc resume --dir $R/gr; fi
    if has nc2 && [ -f $R/n2$N-1/session ]; then rm -rf $R/g2; cp -a $R/n2$N-1 $R/g2; one nc2-gates-resume-$N nc2 resume --dir $R/g2; fi
    if has nc3 && [ -f $R/n3$N-1/session ]; then rm -rf $R/g3; cp -a $R/n3$N-1 $R/g3; one nc3-gates-resume-$N nc3 resume --dir $R/g3; fi
    S2=$(python3 -c "import json;r=[json.loads(l) for l in open('$O')];r=[x for x in r if x['_tag']=='pi2-run-$N' and 'session_id' in x];print(r[0]['session_id'] if r else '')")
    if has pi2 && [ -n "$S2" ]; then rm -rf $R/p2r; cp -a $R/p2$N-1 $R/p2r; one pi2-resume-$N pi2 resume --dir $R/p2r --session $S2; fi
    if has fx && [ -s $R/fx$N-1/session ]; then rm -rf $R/fr; cp -a $R/fx$N-1 $R/fr; one fx-resume-$N fx resume --dir $R/fr; fi
    if has omp && [ -s $R/omp$N-1/session ]; then
      rm -rf $R/or $R/or.home; cp -a $R/omp$N-1 $R/or; cp -a $R/omp$N-1.home $R/or.home
      src=$(cat $R/omp$N-1/table); dst=${src}_r$i
      psqlc "drop table if exists $dst; create table $dst (like $src including all); insert into $dst select * from $src;"
      printf %s $dst > $R/or/table
      one omp-pg-resume-$N omp resume --dir $R/or --turns $N
    fi
  done
done
echo ALL-DONE-----
