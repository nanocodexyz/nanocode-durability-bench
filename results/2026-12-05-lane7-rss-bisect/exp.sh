#!/usr/bin/env bash
# exp.sh: interleaved worker-warm N=1000 RSS experiments, 1 rep per variant per round
set -uo pipefail
export PATH="$HOME/.cargo/bin:/opt/node/bin:$PATH"
TS=e34a59f60c7e351723af2c94783a2171dcd123e5
cd ~/benchgit
mk(){ rm -rf ~/mx-$1; git worktree add -f --detach ~/mx-$1 $2 >/dev/null 2>&1; }
mk P 41269ef; mk E edbf9e7; mk Ewr edbf9e7; mk Pmock 41269ef; mk Pmeter 41269ef; mk Prun 41269ef
(cd ~/mx-Ewr && git show 41269ef:ts-driver/do/worker-runner.mjs > ts-driver/do/worker-runner.mjs)
(cd ~/mx-Pmock && for f in common/claude-mock.mjs common/workload.mjs common/workload-t.mjs; do git show edbf9e7:ts-driver/$f > ts-driver/$f; done)
(cd ~/mx-Pmeter && git show edbf9e7:ts-driver/do/meter.mjs > ts-driver/do/meter.mjs)
(cd ~/mx-Prun && for f in do/run.mjs common/workload.mjs common/workload-t.mjs; do git show edbf9e7:ts-driver/$f > ts-driver/$f; done)
mkdir -p ~/x
for r in $(seq 1 ${ROUNDS:-5}); do
  for v in ${VARIANTS:-P E Ewr Pmock Pmeter Prun}; do
    cd ~/mx-$v
    rm -rf ts-driver/do/node_modules ts-driver/vercel/node_modules
    python3 ~/watch.py ~/x/$v-r$r.smaps.json &
    W=$!
    NANOCODE_TS_SHA=$TS ./bench.sh --no-setup --drivers ts-driver --arms ts-cf-worker-warm --modes run --turns 1000 --repeats 1 --timeout 1200 --work /var/tmp/ndb/workx --out ~/x/$v-r$r > ~/x/$v-r$r.log 2>&1
    kill $W
    wait $W 2>/dev/null
    git checkout -q -- SCOREBOARD.md 2>/dev/null
    python3 ~/summ.py "$v" "$r" >> ~/x/summary.txt
  done
done
echo EXP-DONE >> ~/x/summary.txt
