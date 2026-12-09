#!/usr/bin/env bash
# patch-world.sh DIR: apply patches/world-local-5.1.2-listing.patch to DIR/node_modules/@workflow/world-local (5.1.2 only),
# once. The patch changes three read paths of the file store (README "world-local listing patch"): a slot-numbered run this
# process has drawn for lists its event files from the slot watermark plus one forward stat instead of a readdir, a
# listing checks the run directory once instead of once per file, and an event file a listing reads fills the event cache.
set -euo pipefail
W="$(cd "$1" && pwd)/node_modules/@workflow/world-local"
P="$(cd "$(dirname "$0")" && pwd)/patches/world-local-5.1.2-listing.patch"
V=$(node -e 'console.log(require(process.argv[1] + "/package.json").version)' "$W")
[ "$V" = 5.1.2 ] || { echo "patch-world.sh: $W is $V, the patch is for 5.1.2" >&2; exit 1; }
if patch -d "$W" -p1 --dry-run -R -s -f < "$P" >/dev/null 2>&1; then echo "patch-world.sh: $W already patched" >&2; exit 0; fi
patch -d "$W" -p1 -s < "$P"
echo "patch-world.sh: patched $W" >&2
