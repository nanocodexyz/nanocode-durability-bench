#!/bin/bash
# Serial medians-of-3 baseline: Allen vs nanocode mem/durable(RowStore)/jsonl/gatelog.
# Every invocation prints one JSON line; tag() adds _tag (and _strace_syncs for strace-wrapped runs).
# Env: A, N (driver binaries), O (output jsonl), R (scratch dir), REPS (default 3), TURNS (default 1000),
# SECTIONS (default "1 2 3 4 5"; without 1, R must hold a previous run's stores and O is appended to).
set -u
SECTIONS=${SECTIONS:-1 2 3 4 5}
want(){ case " $SECTIONS " in *" $1 "*) return 0;; *) return 1;; esac; }
A=${A:-$HOME/cmp/bench/allen-driver/target/release/allen-driver}
N=${N:-$HOME/cmp/bench/target-nc/release/nanocode-driver}
O=${O:-$HOME/cmp/bench/results.jsonl}
R=${R:-/workspace/cmp/bench/run}
if want 1; then : > "$O"; rm -rf "$R"; fi; mkdir -p "$R"
REPS=${REPS:-3}; T=${TURNS:-1000}
ST="strace -f -qq -c -e trace=fsync,fdatasync,sync_file_range,msync,syncfs"
# Cold = page cache dropped, then the driver binaries read back in, so read_bytes counts the store, not the executable.
dc(){ sync; echo 3 | sudo -n tee /proc/sys/vm/drop_caches >/dev/null 2>&1; cat "$A" "$N" > /dev/null; }
tag(){ python3 -c "
import sys,json,re
st=sys.argv[2] if len(sys.argv)>2 else ''
n=None
if st:
    n=0
    for l in open(st):
        m=re.match(r'\s*[\d.]+\s+[\d.]+\s+\d+\s+(\d+)\s+(?:\d+\s+)?(fsync|fdatasync|sync_file_range|msync|syncfs)\s*$',l)
        if m: n+=int(m.group(1))
for l in sys.stdin:
    if l.strip().startswith('{'):
        d=json.loads(l); d['_tag']=sys.argv[1]
        if n is not None: d['_strace_syncs']=n
        print(json.dumps(d))
" "$@" >> "$O"; }
st(){ local t=$1; shift; local out; out=$($ST -o "$R/st-$t.txt" "$@"); echo "$out" | tag "$t" "$R/st-$t.txt"; }

# 1. 1,000-turn runs (peak RSS, ms/turn, written/turn, fsyncs counted in-process).
want 1 && for i in $(seq 1 $REPS); do
  $A --config mem --turns $T | tag allen-mem
  mkdir -p $R/a$i; $A --config durable --turns $T --db $R/a$i/w.sqlite --keep | tag allen-full
  $N --config mem --turns $T --dir $R/nm$i | tag nc-mem
  $N --config durable --turns $T --dir $R/nn$i | tag nc-normal
  $N --config durable --sqlite-synchronous FULL --turns $T --dir $R/nf$i | tag nc-full
  $N --config jsonl --turns $T --dir $R/nj$i | tag nc-jsonl
  $N --config gatelog --turns $T --dir $R/gn$i | tag nc-gatelog-normal
  $N --config gatelog --sqlite-synchronous FULL --turns $T --dir $R/gf$i | tag nc-gatelog-full
done

# 2. Resume: cold (caches dropped) then warm on the same copy; verify continues the session once per config.
want 2 && for i in $(seq 1 $REPS); do
  cp -r $R/a1 $R/ar$i; dc; $A --resume $R/ar$i/w.sqlite | tag allen-resume-cold
  $A --resume $R/ar$i/w.sqlite | tag allen-resume-warm
  for c in durable:nn durable:nf jsonl:nj gatelog:gn gatelog:gf; do
    cfg=${c%%:*}; s=${c##*:}; cp -r $R/${s}1 $R/${s}r$i
    dc; $N --config $cfg --resume $R/${s}r$i | tag nc-resume-cold-$s
    $N --config $cfg --resume $R/${s}r$i | tag nc-resume-warm-$s
  done
done
want 2 && for c in durable:nn jsonl:nj gatelog:gn gatelog:gf; do
  cfg=${c%%:*}; s=${c##*:}; rm -rf $R/${s}v; cp -r $R/${s}1 $R/${s}v; $N --config $cfg --resume $R/${s}v --verify | tag nc-resume-verify-$s
done

# 3. Read-only resume (viewer open, no turn): cold, writes/fsyncs in-process, files sha256 before/after
# (--cold: the drivers evict each file from the page cache after hashing it, so cold stays cold).
if want 3; then
rm -rf $R/aro* $R/arn* $R/*ro[0-9]* $R/gnrp* $R/gnrs* $R/as1 $R/as2 $R/nns $R/njs $R/gns
for i in $(seq 1 $REPS); do
  cp -r $R/a1 $R/aro$i; dc; $A --resume $R/aro$i/w.sqlite --read-only --cold | tag allen-ro-lease
  cp -r $R/a1 $R/arn$i; dc; $A --resume $R/arn$i/w.sqlite --read-only --no-lease --cold | tag allen-ro-nolease
  for c in durable:nn jsonl:nj gatelog:gn; do
    cfg=${c%%:*}; s=${c##*:}; cp -r $R/${s}1 $R/${s}ro$i
    dc; $N --config $cfg --resume $R/${s}ro$i --read-only --cold | tag nc-ro-$s
    $N --config $cfg --resume $R/${s}ro$i --read-only | tag nc-ro-warm-$s
  done
  cp -r $R/gn1 $R/gnrp$i; dc; $N --config gatelog --resume $R/gnrp$i --read-only --cold --sqlite-ro plain | tag nc-ro-gn-plain
  cp -r $R/gn1 $R/gnrs$i; dc; $N --config gatelog --resume $R/gnrs$i --read-only --cold --render spliced | tag nc-ro-gn-spliced
done
# strace -f -c cross-check of the read-only resumes.
cp -r $R/a1 $R/as1; st strace-allen-ro-lease $A --resume $R/as1/w.sqlite --read-only
cp -r $R/a1 $R/as2; st strace-allen-ro-nolease $A --resume $R/as2/w.sqlite --read-only --no-lease
for c in durable:nn jsonl:nj gatelog:gn; do
  cfg=${c%%:*}; s=${c##*:}; cp -r $R/${s}1 $R/${s}s; st strace-nc-ro-$s $N --config $cfg --resume $R/${s}s --read-only
done
fi

# 4. Idle sessions (KiB/session, main to first session ready).
want 4 && for i in $(seq 1 $REPS); do
  $A --idle-sessions 1000 | tag allen-idle
  $N --idle-sessions 1000 --dir $R/ni$i | tag nc-idle-mem
  $N --config gatelog --idle-sessions 1000 --dir $R/gi$i | tag nc-idle-gatelog
done

# 5. strace -f -c cross-check of the run fsync counts.
if want 5; then
rm -rf $R/sa $R/sn $R/sf $R/sj $R/sgn $R/sgf
mkdir -p $R/sa; st strace-allen-full $A --config durable --turns $T --db $R/sa/w.sqlite
st strace-nc-normal $N --config durable --turns $T --dir $R/sn
st strace-nc-full $N --config durable --sqlite-synchronous FULL --turns $T --dir $R/sf
st strace-nc-jsonl $N --config jsonl --turns $T --dir $R/sj
st strace-nc-gatelog-normal $N --config gatelog --turns $T --dir $R/sgn
st strace-nc-gatelog-full $N --config gatelog --sqlite-synchronous FULL --turns $T --dir $R/sgf
fi

if [ "${ALLEN_BENCH:-0}" = 1 ]; then
  (cd ~/cmp/allen && ./tools/allen-bench/target/release/allen-bench --scenario all --json > $R/allen-bench.json 2>$R/allen-bench.err)
fi
echo DONE
