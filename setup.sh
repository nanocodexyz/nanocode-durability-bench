#!/usr/bin/env bash
# setup.sh: provision a fresh Ubuntu 24.04 bare-metal box (reference: AMD EPYC 4484PX, 24 vCPUs) for the durability bench.
# Idempotent: rerunning it only fixes what is missing. Needs no GitHub credentials (public downloads only).
# Installs build tools, strace, python3, sqlite3, Node 24 (+pnpm), Bun 1.4.4, Rust stable + wasm32-unknown-unknown, Postgres 18
# (pgdg) with its data on a free NVMe (xfs, /pg), and starts the bench cluster on 127.0.0.1:5544 (role h2h, trust) with
# standard durability WAL settings: logical, full-page writes, wal_log_hints, lz4,
# data checksums, 5 min checkpoints, 1 GB shared_buffers.
# Env: NODE_VERSION, RUST_TOOLCHAIN (default stable), PG_DEV (force the Postgres disk), SETUP_LAZYFS=1 (also build
# LazyFS for power-loss tests; bench.sh does not need it).
set -euo pipefail
NODE_VERSION=${NODE_VERSION:-v24.23.0}
RUST_TOOLCHAIN=${RUST_TOOLCHAIN:-stable}
LAZYFS_REV=${LAZYFS_REV:-0.3.1}
PGBIN=/usr/lib/postgresql/18/bin
PGPORT=${PGPORT:-5544}
SOCK=/var/tmp/ndb/pg
export DEBIAN_FRONTEND=noninteractive

need_apt=0
for c in clang strace cmake jq python3 git curl mkfs.xfs sqlite3 lscpu unzip rsync; do command -v $c >/dev/null || need_apt=1; done
if [ $need_apt = 1 ]; then
  sudo apt-get update -qq
  sudo -E apt-get install -y -qq build-essential clang lld cmake pkg-config git curl jq python3 strace bpftrace xfsprogs \
    sqlite3 util-linux time unzip rsync fuse3 libfuse3-dev libssl-dev >/dev/null
fi

if [ ! -x /opt/node/bin/node ] || [ "$(/opt/node/bin/node --version)" != "$NODE_VERSION" ]; then
  curl -fsSL "https://nodejs.org/dist/$NODE_VERSION/node-$NODE_VERSION-linux-x64.tar.xz" -o /tmp/node.tar.xz
  sudo rm -rf /opt/node && sudo mkdir -p /opt/node && sudo tar -xJf /tmp/node.tar.xz -C /opt/node --strip-components 1
fi
[ -e /opt/node/bin/pnpm ] || sudo env PATH="/opt/node/bin:$PATH" /opt/node/bin/npm install -g --silent pnpm >/dev/null
for b in node npm npx corepack pnpm; do if [ -e /opt/node/bin/$b ]; then sudo ln -sf /opt/node/bin/$b /usr/local/bin/$b; fi; done

BUN_VERSION=${BUN_VERSION:-1.4.4}
if [ ! -x "$HOME/.bun/bin/bun" ] || [ "$("$HOME/.bun/bin/bun" --version)" != "$BUN_VERSION" ]; then
  curl -fsSL https://bun.sh/install | bash -s "bun-v$BUN_VERSION" >/dev/null
fi
sudo ln -sf "$HOME/.bun/bin/bun" /usr/local/bin/bun

if [ ! -x "$HOME/.cargo/bin/rustup" ]; then
  curl -fsSL https://sh.rustup.rs | sh -s -- -y -q --default-toolchain "$RUST_TOOLCHAIN" --profile minimal
fi
export PATH="$HOME/.cargo/bin:$PATH"
rustup toolchain install "$RUST_TOOLCHAIN" --profile minimal -t wasm32-unknown-unknown >/dev/null 2>&1
rustup default "$RUST_TOOLCHAIN" >/dev/null

if [ ! -x $PGBIN/postgres ]; then
  sudo install -d /usr/share/postgresql-common/pgdg
  sudo curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt noble-pgdg main" | sudo tee /etc/apt/sources.list.d/pgdg.list >/dev/null
  sudo apt-get update -qq
  sudo -E apt-get install -y -qq postgresql-18 postgresql-client-18 >/dev/null
  sudo systemctl stop postgresql || true
  sudo systemctl disable postgresql >/dev/null 2>&1 || true
fi

if ! mountpoint -q /pg; then
  # The first whole disk over 100 GB that has no partitions and that nothing mounts.
  DEV=${PG_DEV:-$(lsblk -dbnpo NAME,SIZE,TYPE | awk '$3 == "disk" && $2 > 1e11 {print $1}' | while read -r d; do [ "$(lsblk -no NAME "$d" | wc -l)" = 1 ] && ! grep -q "^$d" /proc/mounts && echo "$d"; done | sed -n 1p || true)}
  # Reuse the disk an earlier run formatted (it holds /pg/h2h): the label survives a reboot, the mount may not.
  LABELED=$(sudo blkid -L ndb-pg 2>/dev/null || true)
  if [ -n "$LABELED" ]; then
    DEV=$LABELED
  else
    [ -n "$DEV" ] || { echo "setup.sh: no free disk for Postgres (set PG_DEV)" >&2; exit 1; }
    # Never format a disk that already carries a filesystem or partition table.
    if sudo blkid -p "$DEV" >/dev/null 2>&1; then
      echo "setup.sh: $DEV already has a signature ($(sudo blkid -po value -s TYPE "$DEV" 2>/dev/null)); not formatting it (set PG_DEV or label it ndb-pg)" >&2
      exit 1
    fi
    sudo mkfs.xfs -f -L ndb-pg "$DEV" >/dev/null
  fi
  sudo mkdir -p /pg && sudo mount -o noatime "$DEV" /pg
  grep -q 'LABEL=ndb-pg' /etc/fstab || echo 'LABEL=ndb-pg /pg xfs noatime,nofail 0 0' | sudo tee -a /etc/fstab >/dev/null
fi
sudo chown "$(id -u):$(id -g)" /pg
sudo mkdir -p /var/tmp/ndb && sudo chown "$(id -u):$(id -g)" /var/tmp/ndb
mkdir -p $SOCK

DATA=/pg/h2h
if [ ! -f $DATA/PG_VERSION ]; then
  $PGBIN/initdb -D $DATA -U h2h --data-checksums -A trust >/dev/null
  cat >> $DATA/postgresql.conf <<EOF
port = $PGPORT
listen_addresses = '127.0.0.1'
unix_socket_directories = '$SOCK'
shared_buffers = '1GB'
wal_level = logical
full_page_writes = on
wal_log_hints = on
wal_compression = lz4
checkpoint_timeout = '5min'
max_wal_size = '4GB'
max_connections = 200
track_io_timing = on
EOF
fi
$PGBIN/pg_ctl -D $DATA status >/dev/null 2>&1 || $PGBIN/pg_ctl -D $DATA -l /var/tmp/ndb/pg.log -w start >/dev/null
$PGBIN/psql -h 127.0.0.1 -p $PGPORT -U h2h -d postgres -Atqc 'select 1' >/dev/null

# bench.sh drops the page cache before cold resumes.
sudo -n true 2>/dev/null || echo "setup.sh: warning: no passwordless sudo; cold resumes cannot drop caches" >&2

if [ "${SETUP_LAZYFS:-0}" = 1 ]; then
  LZ=/var/tmp/ndb/lazyfs-src
  grep -q '^user_allow_other' /etc/fuse.conf || echo user_allow_other | sudo tee -a /etc/fuse.conf >/dev/null
  if [ ! -x $LZ/lazyfs/build/lazyfs ]; then
    rm -rf $LZ && git clone -q https://github.com/dsrhaslab/lazyfs $LZ
    git -C $LZ checkout -q "$LAZYFS_REV"
    (cd $LZ/libs/libpcache && ./build.sh >/var/tmp/ndb/lazyfs-build.log 2>&1) && (cd $LZ/lazyfs && ./build.sh >>/var/tmp/ndb/lazyfs-build.log 2>&1)
  fi
fi

echo "setup ok: node $(node --version), bun $(bun --version), $(rustc --version), $($PGBIN/postgres --version), $(nproc) cpus, $(lscpu | sed -n 's/^Model name: *//p'), $(uname -r)"
