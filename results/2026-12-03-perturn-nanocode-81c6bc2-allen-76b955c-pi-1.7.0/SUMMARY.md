# Per-turn re-measurement at nanocode 81c6bc24 (master)

Box: m4-metal-small baremetal-epyc-01 (AMD EPYC 4245P 6-Core, 12 vCPU, governor powersave)
Note: scoreboard #48 used f4-metal-small (AMD EPYC 4484PX 12-Core, 24 vCPU); this is m4-metal-small (6-Core, 12 vCPU) due to stock.

## Per-turn medians (5 interleaved repeats)

| arm | N=1 | N=100 | N=1000 | N=6400 |
|-----|-----|-------|--------|--------|
| nc-gatelog-pg-strict | 2.38 | 0.707 | 1.06 | 3.52 |
| nc-gatelog-pg-process | 2.34 | 0.672 | 1.03 | 3.50 |
| nc-mem | 0.697 | 0.177 | 0.451 | 2.21 |
| allen-sqlite-strict | 0.887 | 0.612 | 1.01 | 6.41 |
| pi-do | 17.1 | 5.07 | 4.22 | 4.45 |
| pi-sqlite-process | 14.9 | 3.56 | 2.67 | 4.26 |

## Scoreboard #48 (f4-metal-small) vs this run (m4-metal-small)

N=6400 strict: nc 3.52 vs pi-do 4.45 → WIN (was 7.79 vs 5.47 = loss)
N=6400 process: nc 3.50 vs pi-sqlite 4.26 → WIN (was 7.70 vs 5.88 = loss)
N=1000 strict: nc 1.06 vs allen 1.01 → still losing 1.05x (was 1.67 vs 1.50 = 1.11x loss)
N=1000 process: nc 1.03 vs pi-sqlite 2.67 → WIN

## 0306da912 nc-mem N=6400 regression check

Before (2137d14, parent): median 4.687 ms (4.597–4.783)
After (0306da912):        median 4.727 ms (4.657–4.780)
Delta: +0.040 ms (+0.85%) — within noise, NO regression.
Current master (81c6bc2): 2.21 ms — 2.1x faster than both.
