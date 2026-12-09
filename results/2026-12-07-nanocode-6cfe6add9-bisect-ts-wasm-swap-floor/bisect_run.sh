#!/usr/bin/env bash
# bisect_run.sh SHA...: run 6400-turn run+resume x3 on the two sqlite arms for each built SHA, serially
set -uo pipefail
cd ~/ndb
for S in "$@"; do
  rm -rf /var/tmp/ndb/work-bis-$S ~/bis/$S
  rm -f nanocode-driver/bin/nanocode-driver; cp ~/bins/$S nanocode-driver/bin/nanocode-driver
  ./bench.sh --drivers nanocode-driver --turns 6400 --repeats 3 --modes run,resume \
    --arms nc-gatelog-sqlite-strict,nc-gatelog-sqlite-process --no-setup --no-build \
    --out ~/bis/$S --work /var/tmp/ndb/work-bis-$S > ~/bis-$S.log 2>&1
  rm -rf /var/tmp/ndb/work-bis-$S
  python3 - ~/bis/$S/results.jsonl "$S" <<'PY'
import json,sys,statistics as st
rows=[json.loads(l) for l in open(sys.argv[1]) if l.strip()]
for arm in ("nc-gatelog-sqlite-strict","nc-gatelog-sqlite-process"):
    rs=[r for r in rows if r.get("arm")==arm and r.get("mode")=="resume" and not r.get("dnf")]
    ru=[r for r in rows if r.get("arm")==arm and r.get("mode")=="run" and not r.get("dnf")]
    f=lambda k:[r.get(k) for r in rs]
    print(sys.argv[2], arm, "ver", (rs or ru or [{}])[0].get("version"), "resume_ms", f("resume_ms"), "session_open", f("resume_session_open_ms"), "sqlbytes", f("resume_sql_bytes_read"), "turn_mean", [r.get("turn_ms_mean") for r in ru])
PY
done
