#!/bin/bash
# shard.sh BOX_NAME EXPIRY_EPOCH "MINLEFT|bench.sh args" ...: runs each bench.sh stage in order, skipping a stage when
# fewer than MINLEFT minutes remain before the box expires. Versions are pinned in the environment by the caller.
set -u
cd ~/ndb
export BOX_NAME=$1 EXP=$2; shift 2
for st in "$@"; do
  need=${st%%|*}; args=${st#*|}
  left=$(( (EXP - $(date +%s)) / 60 ))
  if [ $left -lt $need ]; then echo "[shard] $(date -u +%T) skip ($left min left < $need): $args"; continue; fi
  echo "[shard] $(date -u +%T) start ($left min left): $args"
  ./bench.sh $args
  echo "[shard] $(date -u +%T) rc=$?"
done
echo "[shard] $(date -u +%T) SHARD-DONE"
