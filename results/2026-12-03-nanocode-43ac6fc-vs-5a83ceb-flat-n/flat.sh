#!/usr/bin/env bash
# flat.sh OUT REPEATS "N1 N2" "label:driver:arm[:bin] ...": run mode cells, cell order rotated per repeat,
# CPU = user+sys of run.sh's process tree from /usr/bin/time, one JSON line per cell in OUT/results.jsonl.
set -u
OUT=$1; R=$2; NS=$3; shift 3; CELLS=("$@")
mkdir -p "$OUT/logs"; B=$HOME/bench
export PGHOST=127.0.0.1 PGPORT=5544 PGUSER=h2h BENCH_IDLE_K=1000 PATH=$HOME/.cargo/bin:$PATH
for r in $(seq 1 "$R"); do
  for n in $NS; do
    k=${#CELLS[@]}; off=$(( (r-1) % k ))
    for i in $(seq 0 $((k-1))); do
      c=${CELLS[$(( (i+off) % k ))]}; IFS=: read -r label drv arm bin <<<"$c"
      w=$(mktemp -d /var/tmp/ndb/flat.XXXX)
      if [ -n "${bin:-}" ]; then export NC_DRIVER_BIN=$bin; else unset NC_DRIVER_BIN; fi
      log="$OUT/logs/$label-$arm-$n-r$r.log"
      line=$( cd "$B/$drv" && /usr/bin/time -f "TIME %e %U %S" -o "$w.time" ./run.sh --arm "$arm" --mode run --turns "$n" --work "$w" 2>"$log" | tail -1 )
      read -r _ el us sy < "$w.time"
      python3 -c 'import json,sys; d=json.loads(sys.argv[1]) if sys.argv[1].startswith("{") else {"error":"no json"}; d.update(label=sys.argv[2],arm=sys.argv[3],turns=int(sys.argv[4]),repeat=int(sys.argv[5]),proc_wall_s=float(sys.argv[6]),cpu_s=float(sys.argv[7])+float(sys.argv[8])); d["cpu_ms_per_turn"]=round(d["cpu_s"]*1000/d["turns"],3); print(json.dumps(d))' "$line" "$label" "$arm" "$n" "$r" "$el" "$us" "$sy" >> "$OUT/results.jsonl"
      rm -rf "$w" "$w.time"
    done
  done
done
echo FLATDONE
