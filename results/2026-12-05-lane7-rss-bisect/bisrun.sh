#!/usr/bin/env bash
cd ~/benchgit && git checkout -qf -- . && git bisect reset -q 2>/dev/null
echo "== restart $(date -u)" >> ~/bis/summary.txt
git checkout -qf 169aa60 && bash ~/bistest.sh; echo "rss bad-endpoint rc=$?" >> ~/bis/summary.txt
git bisect start --first-parent 169aa60 c19b480 && git bisect run bash ~/bistest.sh > ~/bis/bisect.log 2>&1
git bisect log >> ~/bis/bisect.log; grep -m1 'is the first bad commit' -B0 ~/bis/bisect.log >> ~/bis/summary.txt; git bisect reset -q
echo "RSS-BIS-DONE $(date -u)" >> ~/bis/summary.txt
# cold endpoints
for c in c19b480 169aa60; do git checkout -qf $c && REP=2 bash ~/biscold.sh; done
g=$(awk '/^cold c19b480/{print $3}' ~/bis/summary.txt | tail -1); b=$(awk '/^cold 169aa60/{print $3}' ~/bis/summary.txt | tail -1)
echo "cold endpoints good=$g bad=$b" >> ~/bis/summary.txt
if python3 -c "import sys; sys.exit(0 if $b > $g*1.05 else 1)"; then
  thr=$(python3 -c "print(round(($g+$b)/2,1))")
  git checkout -qf 169aa60 && git bisect start --first-parent 169aa60 c19b480 && THR=$thr REP=1 git bisect run bash ~/biscold.sh > ~/bis/bisect-cold.log 2>&1
  git bisect log >> ~/bis/bisect-cold.log; grep -m1 'is the first bad commit' ~/bis/bisect-cold.log | sed 's/^/cold: /' >> ~/bis/summary.txt; git bisect reset -q
else echo "cold: no bench-side regression on box" >> ~/bis/summary.txt; fi
echo BIS-DONE $(date -u) >> ~/bis/summary.txt
