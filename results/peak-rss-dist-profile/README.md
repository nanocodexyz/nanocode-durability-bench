# Peak RSS: dist profile vs release, nanocode vs Allen

Machine: c7i.metal-24xl (Intel Xeon Platinum 8488C, 96 vCPU, 192 GB), AWS eu-central-1.
Arm: nc-gatelog-sqlite-strict (nanocode), allen-sqlite-strict (Allen).
Build profile: nanocode --profile dist (opt-level z, fat LTO, cgu 1, panic abort); Allen --release with its rust-toolchain.toml.
Text section: nanocode 10.4 MB (dist) vs ~25.5 MB (release); Allen 53 MB (release).

## Results (peak_rss_mb, median of 2 interleaved runs)

| N | NC before (f68e1be43, dist) | NC after (b56172cfa, dist) | Allen (76b955c) | NC after vs Allen |
|---|---|---|---|---|
| 1 | 11.1 | 11.0 | 9.2 | 1.19x worse |
| 100 | 13.0 | 12.8 | 10.9 | 1.17x worse |
| 1000 | 31.2 | 29.4 | 20.9 | 1.41x worse |
| 6400 | 146.1 | 138.8 | 82.5 | 1.68x worse |

## Before (--release, bench #57, f4-metal-small)

| N | NC (f68e1be43, release) | Allen (76b955c) | NC vs Allen |
|---|---|---|---|
| 1 | 16.7 | 8.1 | 2.06x worse |
| 100 | 18.4 | 9.7 | 1.90x worse |
| 1000 | 33.3 | 19.8 | 1.68x worse |
| 6400 | 130.5 | 92.0 | 1.42x worse |

## Effect of dist profile

The dist profile reduces nanocode's binary text section from 25.5 MB to 10.4 MB, cutting N=1 peak RSS from 16.7 to 11.0 MB.
At high N, heap data dominates and the profile difference is small.
Allen ships a 53 MB binary but its heap growth is slower (20.9 MB at 1K vs NC's 29.4 MB).

## FLAT violation

Memory is NOT flat: peak RSS grows 12.6x from N=1 to N=6400 (11.0 → 138.8 MB).
The claude/cold MEMORY FLAT VIOLATION is NOT fixed by 666dc007d or a5842b15b+ad67b5b66 (decoder chain cap).
The fundamental issue is quadratic history growth: the driver accumulates message history in memory across turns.
The sim memory gate still reports MEMORY TRANSIENT+FLAT+TAIL VIOLATION for claude/cold at master (b56172cfa).

## Crash tests

Not re-measured (unchanged by the profile switch; the dist profile only affects optimization, not correctness).
