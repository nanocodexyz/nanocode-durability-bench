#!/bin/bash
set -u
cd ~/ndb
export PATH="$HOME/.cargo/bin:$PATH"
until grep -q 'AB-DONE\|build failed' ~/ab.log; do sleep 5; done
cp nanocode-driver/src/main.rs ~/main.rs.orig
python3 ~/patch.py || exit 1
grep -c with_snapshots nanocode-driver/src/main.rs
echo "[ab2] $(date -u +%T) build b02+snapshots"
NC_SHA=b02fb1ef9822be0c0bf2fa1720135f928136634d ./nanocode-driver/build.sh > ~/ab2-build.log 2>&1 || { echo "[ab2] build failed"; cp ~/main.rs.orig nanocode-driver/src/main.rs; exit 1; }
cp -L nanocode-driver/bin/nanocode-driver ~/nc-b02snap
cp ~/main.rs.orig nanocode-driver/src/main.rs
echo "[ab2] $(date -u +%T) built"
for k in 0 1; do
  ln -sf ~/nc-b02snap nanocode-driver/bin/nanocode-driver
  ./bench.sh --no-setup --no-build --drivers nanocode-driver --arms nc-gatelog-sqlite-strict,nc-gatelog-sqlite-process --turns 1000,6400 --modes resume --repeats 1 --repeat-offset $k --out ~/ab/b02snap-$k > ~/ab/b02snap-$k.log 2>&1
  echo "[ab2] $(date -u +%T) done b02snap-$k rc=$?"
done
echo "[ab2] AB2-DONE"

