#!/bin/bash
set -u
cd ~/ndb
export PATH="$HOME/.cargo/bin:$PATH"
cp ~/main.rs.orig nanocode-driver/src/main.rs
python3 ~/patch2.py || exit 1
echo "[ab3] $(date -u +%T) build b02+snapshots(sqlite+lite)"
NC_SHA=b02fb1ef9822be0c0bf2fa1720135f928136634d ./nanocode-driver/build.sh > ~/ab3-build.log 2>&1 || { echo "[ab3] build failed"; cp ~/main.rs.orig nanocode-driver/src/main.rs; exit 1; }
cp -L nanocode-driver/bin/nanocode-driver ~/nc-b02snap2
cp ~/main.rs.orig nanocode-driver/src/main.rs
ln -sf ~/nc-b02snap2 nanocode-driver/bin/nanocode-driver
for k in 0 1; do
./bench.sh --no-setup --no-build --drivers nanocode-driver --arms nc-gatelog-sqlite-strict,nc-gatelog-sqlite-process --turns 1000,6400 --modes resume --repeats 1 --repeat-offset $k --out ~/ab/b02snap2-$k > ~/ab/b02snap2-$k.log 2>&1
echo "[ab3] $(date -u +%T) done b02snap2-$k rc=$?"
done
echo "[ab3] AB3-DONE"
