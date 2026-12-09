#!/bin/bash
set -e
. ~/.cargo/env
cd ~/nanocode && /usr/bin/git fetch -q && /usr/bin/git checkout -q --detach c43917f1540ee6d4a0287084ecc54a7d2b4a9a0a
for v in base after flip p512 flip512; do
  rm -rf ~/v/$v; /usr/bin/git -C ~/nanocode worktree add -q --detach ~/v/$v c43917f1540ee6d4a0287084ecc54a7d2b4a9a0a
  if [ $v != base ]; then (cd ~/v/$v && /usr/bin/git apply ~/work.patch); fi
done
for v in flip flip512; do
  sed -i 's/^pub const DEFAULT_TEMPLATE: Option<u8> = None;/pub const DEFAULT_TEMPLATE: Option<u8> = Some(TEMPLATE_VERSION);/' ~/v/$v/crates/core/gatelog/src/formats.rs
  python3 - ~/v/$v/crates/core/gatelog/src/formats.rs <<'EOF'
import sys
p=sys.argv[1]; s=open(p).read()
s=s.replace('.any(|(format, release)| *format == default && release.is_some())),','.any(|(format, _)| *format == default)),')
open(p,'w').write(s)
EOF
  grep -n "DEFAULT_TEMPLATE\|format == default" ~/v/$v/crates/core/gatelog/src/formats.rs
done
for v in p512 flip512; do
  sed -i 's/^const PAGE_SIZE: &str = "PRAGMA page_size = 1024";/const PAGE_SIZE: \&str = "PRAGMA page_size = 512";/' ~/v/$v/crates/integrations/store-sqlite/src/lib.rs
  grep -n "PAGE_SIZE: " ~/v/$v/crates/integrations/store-sqlite/src/lib.rs
done
