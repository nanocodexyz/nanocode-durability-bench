#!/usr/bin/env bash
# box_bench.sh REPS N... : interleaved resume medians on this box (cold = page cache dropped, program files re-read)
set -u
cd ~/bench
export PGHOST=127.0.0.1 PGPORT=5544 PGUSER=h2h BENCH_IDLE_K=1000
R=$1; shift
W=~/work; mkdir -p $W ~/out
SPECS="nc-base:strict nc-base:process nc-after:strict nc-after:process allen:strict pi:strict pi:process"
cmd() { # label guarantee mode turns dir
  case $1 in
    nc-*) echo "$HOME/bin/drv-${1#nc-} --arm nc-gatelog-sqlite-$2 --mode $3 --turns $4 --dir $5" ;;
    allen) echo "$HOME/bench/allen-driver/run.sh --arm allen-sqlite-strict --mode $3 --turns $4 --work $5" ;;
    pi) echo "$HOME/bench/pi-driver/run.sh --arm pi-sqlite-$2 --mode $3 --turns $4 --work $5" ;;
  esac
}
rewarm() {
  case $1 in
    nc-*) cat $HOME/bin/drv-${1#nc-} > /dev/null ;;
    allen) cat ~/bench/allen-driver/target/release/allen-driver > /dev/null ;;
    pi) cat /opt/node/bin/node /usr/local/bin/node 2>/dev/null > /dev/null; find ~/bench/pi-driver -name '*.mjs' -o -path '*node_modules*' -type f 2>/dev/null | xargs cat > /dev/null 2>&1 ;;
  esac
}
for N in "$@"; do
  for spec in $SPECS; do
    IFS=: read -r l g <<< "$spec"
    d=$W/$l-$g-$N
    [ -d $d ] && continue
    $(cmd $l $g run $N $d) | tail -1 > ~/out/run-$l-$g-$N.json
  done
done
for N in "$@"; do
  for rep in $(seq 1 $R); do
    set -- $SPECS; specs=$(echo $SPECS | tr ' ' '\n' | awk -v r=$rep 'BEGIN{} {a[NR]=$0} END{for(i=0;i<NR;i++) print a[(i+r)%NR+1]}')
    for spec in $specs; do
      IFS=: read -r l g <<< "$spec"
      rm -rf /tmp/rr; cp -a $W/$l-$g-$N /tmp/rr; sync; echo 3 | sudo tee /proc/sys/vm/drop_caches > /dev/null; rewarm $l
      out=$($(cmd $l $g resume $N /tmp/rr) 2>/dev/null | tail -1)
      echo "$N $rep $l-$g $out" >> ~/out/resume.log
    done
  done
done
echo BOXDONE >> ~/out/resume.log
