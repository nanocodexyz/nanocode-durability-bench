#!/bin/bash
set -u
cd ~/ndb
export PATH="$HOME/.cargo/bin:$PATH"
cp -L nanocode-driver/bin/nanocode-driver ~/nc-b02
echo "[ab] $(date -u +%T) build 4d55509"
NC_SHA=4d55509c443bc4c5b399991d928f97996edf61ca ./nanocode-driver/build.sh > ~/ab-build.log 2>&1 || { echo "[ab] build failed"; exit 1; }
cp -L nanocode-driver/bin/nanocode-driver ~/nc-4d5
echo "[ab] $(date -u +%T) built"
for k in 0 1; do for v in b02 4d5; do
  ln -sf ~/nc-$v nanocode-driver/bin/nanocode-driver
  ./bench.sh --no-setup --no-build --drivers nanocode-driver --arms nc-gatelog-sqlite-strict,nc-gatelog-sqlite-process,nc-gatelog-pg-strict --turns 1000,6400 --modes resume --repeats 1 --repeat-offset $k --out ~/ab/$v-$k > ~/ab/$v-$k.log 2>&1
  echo "[ab] $(date -u +%T) done $v-$k rc=$?"
done; done
echo "[ab] AB-DONE"

