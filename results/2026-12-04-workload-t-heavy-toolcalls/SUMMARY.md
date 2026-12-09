# Workload T (Heavy Parallel Tool-Calling Durability) Summary

Host: `aws-epyc-02` (all 144 rows verified on single host)

Written / turn reports device-level bytes across every backend (device_write_bytes for Postgres WAL + flushed relation pages; block_write_bytes for DO/Worker; /proc block write_bytes for native stores). ʷ marks pre-#139 Postgres runs with WAL page writes only (without flushed relation pages).

## N = 1 turns (24 tool calls)

| Arm | Guarantee | Exec mode | Turn ms | Tool ms | Harness ms | Cold resume ms | Peak mem | Written / turn | Disk | Rows / turn | Max DO val | Retention | Status |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `claude-code-jsonl` | process | shell_spawn | 362.48 | 1.97 | 360.51 | 281.6 | 273.0 MB | 2.16 MB | 1.40 MB | - | - | 25.1% | OK |
| `codex-jsonl` | process | shell_spawn | 539.41 | 1.73 | 537.68 | 149.6 | 159.9 MB | 5.39 MB | 11.22 MB | - | - | 32.5% | OK |
| `nc-gatelog-pg-process` | process | in_process | 26.15 | 1.30 | 24.85 | 79.7 | 14.1 MB | 696.0 KB ʷ | 544.0 KB | 36.0 | - | 57.0% | OK |
| `nc-gatelog-pg-strict` | strict | in_process | 29.95 | 1.32 | 28.63 | 81.4 | 14.0 MB | 736.0 KB ʷ | 544.0 KB | 36.0 | - | 57.0% | OK |
| `nc-gatelog-sqlite-process` | process | in_process | 23.10 | 1.29 | 21.80 | 12.6 | 14.7 MB | 528.0 KB | 255.0 KB | 6.0 | - | 57.0% | OK |
| `nc-gatelog-sqlite-strict` | strict | in_process | 36.01 | 1.33 | 34.67 | 21.8 | 13.8 MB | 544.0 KB | 255.0 KB | 6.0 | - | 57.0% | OK |
| `nc-mem` | none | in_process | 10.16 | 1.40 | 8.76 | - | 10.7 MB | 0 B | 0 B | - | - | - | OK |
| `pi-do` | strict | in_process | 186.68 | - | - | 126.1 | 110.2 MB | 3.41 MB | 788.0 KB | 1132.0 | 129.7 KB | 100.0% | OK |
| `pi-do-mem` | none | in_process | 56.49 | - | - | - | 106.2 MB | 44.0 KB | - | - | 0 B | - | OK |
| `pi-mem` | none | in_process | 65.56 | 21.81 | 43.75 | - | 87.5 MB | 0 B | - | - | - | - | OK |
| `pi-sqlite-process` | process | in_process | 90.07 | 21.11 | 68.96 | 92.4 | 88.8 MB | 4.05 MB | 780.0 KB | 358.0 | 129.7 KB | 100.0% | OK |
| `pi-sqlite-strict` | strict | in_process | 209.02 | 20.46 | 188.56 | 102.8 | 89.9 MB | 4.26 MB | 780.0 KB | 358.0 | 129.7 KB | 100.0% | OK |
| `ts-cf-worker-warm` | strict | in_process | 201.81 | - | - | 164.4 | 12.1 MiB (iso) | 368.0 KB | 276.0 KB | 11.0 | 77.2 KB | 57.0% | OK |
| `ts-do-gatelog` | strict | in_process | 216.05 | - | - | 154.3 | 11.7 MiB (iso) | 372.0 KB | 284.0 KB | 19.0 | 77.2 KB | 57.0% | OK |
| `ts-do-mem` | none | in_process | 184.25 | - | - | - | 11.9 MiB (iso) | 0 B | 0 B | 0.0 | 0 B | - | OK |

## N = 10 turns (240 tool calls)

| Arm | Guarantee | Exec mode | Turn ms | Tool ms | Harness ms | Cold resume ms | Peak mem | Written / turn | Disk | Rows / turn | Max DO val | Retention | Status |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `claude-code-jsonl` | process | shell_spawn | 266.86 | 2.56 | 264.30 | 477.4 | 360.3 MB | 2.42 MB | 14.47 MB | - | - | 17.5% | OK |
| `codex-jsonl` | process | shell_spawn | 195.84 | 2.50 | 193.34 | 711.4 | 247.7 MB | 14.22 MB | 105.03 MB | - | - | 22.6% | OK |
| `nc-gatelog-pg-process` | process | in_process | 36.57 | 1.89 | 34.69 | 258.0 | 34.2 MB | 428.8 KB ʷ | 4.25 MB | 48.7 | - | 4.0% | OK |
| `nc-gatelog-pg-strict` | strict | in_process | 41.26 | 1.88 | 39.38 | 256.6 | 34.5 MB | 461.6 KB ʷ | 4.25 MB | 48.7 | - | 4.0% | OK |
| `nc-gatelog-sqlite-process` | process | in_process | 35.76 | 1.92 | 33.84 | 211.4 | 36.0 MB | 586.8 KB | 3.57 MB | 4.2 | - | 4.0% | OK |
| `nc-gatelog-sqlite-strict` | strict | in_process | 45.71 | 1.91 | 43.80 | 212.6 | 35.4 MB | 769.6 KB | 3.57 MB | 4.2 | - | 4.0% | OK |
| `nc-mem` | none | in_process | 15.62 | 1.88 | 13.74 | - | 16.6 MB | 0 B | 0 B | - | - | - | OK |
| `pi-do` | strict | in_process | DNF | - | - | - | - | - | - | - | 2.43 MB | - | DNF: SQLITE_TOOBIG |
| `pi-do-mem` | none | in_process | 34.53 | - | - | - | 184.0 MB | 4.4 KB | - | - | 0 B | - | OK |
| `pi-mem` | none | in_process | 44.77 | 22.82 | 21.95 | - | 177.5 MB | 0 B | - | - | - | - | OK |
| `pi-sqlite-process` | process | in_process | 77.17 | 22.45 | 54.72 | 440.6 | 190.7 MB | 4.42 MB | 9.27 MB | 336.4 | 2.43 MB | 100.0% | OK |
| `pi-sqlite-strict` | strict | in_process | 238.12 | 22.10 | 216.01 | 408.6 | 191.4 MB | 4.63 MB | 9.27 MB | 336.4 | 2.43 MB | 100.0% | OK |
| `ts-cf-worker-warm` | strict | in_process | 102.27 | - | - | 514.8 | 75.7 MiB (iso) | 419.2 KB | 3.61 MB | 3.8 | 1.04 MB | 4.0% | OK |
| `ts-do-gatelog` | strict | in_process | 95.06 | - | - | 540.6 | 72.8 MiB (iso) | 411.2 KB | 3.59 MB | 4.6 | 1.04 MB | 4.0% | OK |
| `ts-do-mem` | none | in_process | 88.73 | - | - | - | 70.4 MiB (iso) | 0 B | 0 B | 0.0 | 0 B | - | OK |

## N = 50 turns (1,200 tool calls)

| Arm | Guarantee | Exec mode | Turn ms | Tool ms | Harness ms | Cold resume ms | Peak mem | Written / turn | Disk | Rows / turn | Max DO val | Retention | Status |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `claude-code-jsonl` | process | shell_spawn | 310.70 | 2.59 | 308.12 | 793.1 | 544.3 MB | 2.40 MB | 71.41 MB | - | - | 17.5% | OK |
| `codex-jsonl` | process | shell_spawn | 237.09 | 2.50 | 234.59 | 5058.2 | 521.7 MB | 7.02 MB | 156.55 MB | - | - | 22.6% | OK |
| `nc-gatelog-pg-process` | process | in_process | 37.37 | 1.78 | 35.59 | 1093.3 | 53.2 MB | 394.4 KB ʷ | 19.98 MB | 48.1 | - | 0.8% | OK |
| `nc-gatelog-pg-strict` | strict | in_process | 41.46 | 1.79 | 39.67 | 1076.9 | 52.8 MB | 425.8 KB ʷ | 19.98 MB | 48.1 | - | 0.8% | OK |
| `nc-gatelog-sqlite-process` | process | in_process | 36.98 | 1.79 | 35.19 | 1089.1 | 93.2 MB | 420.8 KB | 17.79 MB | 4.0 | - | 0.8% | OK |
| `nc-gatelog-sqlite-strict` | strict | in_process | 42.46 | 1.80 | 40.66 | 1122.1 | 92.8 MB | 768.6 KB | 17.79 MB | 4.0 | - | 0.8% | OK |
| `nc-mem` | none | in_process | 14.29 | 1.77 | 12.52 | - | 23.2 MB | 0 B | 0 B | - | - | - | OK |
| `pi-do` | - | in_process | DNF | - | - | - | - | - | - | - | - | - | DNF: skipped (DNF at N=10: SQLITE_TOOBIG) |
| `pi-do-mem` | none | in_process | 27.95 | - | - | - | 283.3 MB | 901 B | - | - | 0 B | - | OK |
| `pi-mem` | none | in_process | 37.47 | 21.86 | 15.61 | - | 326.9 MB | 0 B | - | - | - | - | OK |
| `pi-sqlite-process` | process | in_process | 65.78 | 20.94 | 44.84 | 2033.4 | 337.3 MB | 4.57 MB | 45.99 MB | 334.5 | 2.43 MB | 100.0% | OK |
| `pi-sqlite-strict` | strict | in_process | 227.56 | 21.09 | 206.47 | 1894.0 | 324.4 MB | 4.79 MB | 45.99 MB | 334.5 | 2.43 MB | 100.0% | OK |
| `ts-cf-worker-warm` | strict | in_process | DNF | - | - | - | - | - | - | - | 1.05 MB | - | DNF: exceeded 128 MiB Cloudflare isolate memory limit (130.562 MiB at turn 49) |
| `ts-do-gatelog` | strict | in_process | 80.92 | - | - | 2141.6 | 96.5 MiB (iso) | 706.8 KB | 17.77 MB | 3.3 | 1.05 MB | 0.8% | OK |
| `ts-do-mem` | none | in_process | 76.27 | - | - | - | 97.4 MiB (iso) | 0 B | 0 B | 0.0 | 0 B | - | OK |

## N = 100 turns (2,400 tool calls)

| Arm | Guarantee | Exec mode | Turn ms | Tool ms | Harness ms | Cold resume ms | Peak mem | Written / turn | Disk | Rows / turn | Max DO val | Retention | Status |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `claude-code-jsonl` | process | shell_spawn | 393.53 | 2.59 | 390.94 | 1176.6 | 635.6 MB | 2.40 MB | 142.59 MB | - | - | 17.5% | OK |
| `codex-jsonl` | process | shell_spawn | 339.76 | 2.53 | 337.24 | 15621.5 | 881.0 MB | 6.07 MB | 213.45 MB | - | - | 22.6% | OK |
| `nc-gatelog-pg-process` | process | in_process | 37.46 | 1.77 | 35.70 | 2117.6 | 75.3 MB | 390.1 KB ʷ | 39.65 MB | 48.1 | - | 0.4% | OK |
| `nc-gatelog-pg-strict` | strict | in_process | 41.63 | 1.77 | 39.87 | 2109.8 | 75.1 MB | 421.1 KB ʷ | 39.65 MB | 48.1 | - | 0.4% | OK |
| `nc-gatelog-sqlite-process` | process | in_process | 36.89 | 1.78 | 35.10 | 2266.4 | 169.7 MB | 392.5 KB | 35.58 MB | 4.0 | - | 0.4% | OK |
| `nc-gatelog-sqlite-strict` | strict | in_process | 42.13 | 1.76 | 40.37 | 2278.6 | 168.1 MB | 768.9 KB | 35.58 MB | 4.0 | - | 0.4% | OK |
| `nc-mem` | none | in_process | 14.12 | 1.77 | 12.35 | - | 33.1 MB | 0 B | 0 B | - | - | - | OK |
| `pi-do` | - | in_process | DNF | - | - | - | - | - | - | - | - | - | DNF: skipped (DNF at N=10: SQLITE_TOOBIG) |
| `pi-do-mem` | none | in_process | 26.94 | - | - | - | 363.1 MB | 450 B | - | - | 0 B | - | OK |
| `pi-mem` | none | in_process | 36.34 | 21.94 | 14.40 | - | 430.7 MB | 0 B | - | - | - | - | OK |
| `pi-sqlite-process` | process | in_process | 65.75 | 20.75 | 45.00 | 3946.7 | 454.5 MB | 4.63 MB | 91.92 MB | 334.2 | 2.43 MB | 100.0% | OK |
| `pi-sqlite-strict` | strict | in_process | 228.22 | 20.63 | 207.59 | 3768.7 | 419.4 MB | 4.84 MB | 91.92 MB | 334.2 | 2.43 MB | 100.0% | OK |
| `ts-cf-worker-warm` | - | in_process | DNF | - | - | - | - | - | - | - | - | - | DNF: skipped (DNF at N=50: exceeded 128 MiB Cloudflare isolate memory limit (130.562 MiB at turn 49)) |
| `ts-do-gatelog` | strict | in_process | DNF | - | - | - | - | - | - | - | 1.05 MB | - | DNF: exceeded 128 MiB Cloudflare isolate memory limit (138.379 MiB at turn 99) |
| `ts-do-mem` | none | in_process | 74.67 | - | - | - | 146.6 MiB (iso) | 0 B | 0 B | 0.0 | 0 B | - | OK |

## N = 250 turns (6,000 tool calls)

| Arm | Guarantee | Exec mode | Turn ms | Tool ms | Harness ms | Cold resume ms | Peak mem | Written / turn | Disk | Rows / turn | Max DO val | Retention | Status |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `claude-code-jsonl` | process | shell_spawn | 721.15 | 2.61 | 718.53 | 2205.1 | 941.9 MB | 2.39 MB | 356.15 MB | - | - | 17.5% | OK |
| `codex-jsonl` | process | shell_spawn | 693.36 | 2.52 | 690.84 | 88337.3 | 1859.7 MB | 5.56 MB | 375.12 MB | - | - | 22.6% | OK |
| `nc-gatelog-pg-process` | process | in_process | 38.14 | 1.76 | 36.38 | 5831.4 | 143.7 MB | 388.4 KB ʷ | 98.63 MB | 48.0 | - | 0.2% | OK |
| `nc-gatelog-pg-strict` | strict | in_process | 42.17 | 1.77 | 40.40 | 5770.3 | 142.0 MB | 617.0 KB ʷ | 98.62 MB | 48.0 | - | 0.2% | OK |
| `nc-gatelog-sqlite-process` | process | in_process | 37.80 | 1.78 | 36.01 | 5711.2 | 390.2 MB | 375.6 KB | 88.94 MB | 4.0 | - | 0.2% | OK |
| `nc-gatelog-sqlite-strict` | strict | in_process | 42.37 | 1.79 | 40.58 | 5760.7 | 394.8 MB | 769.3 KB | 88.94 MB | 4.0 | - | 0.2% | OK |
| `nc-mem` | none | in_process | 14.40 | 1.76 | 12.64 | - | 61.8 MB | 0 B | 0 B | - | - | - | OK |
| `pi-do` | - | in_process | DNF | - | - | - | - | - | - | - | - | - | DNF: skipped (DNF at N=10: SQLITE_TOOBIG) |
| `pi-do-mem` | none | in_process | 26.45 | - | - | - | 665.4 MB | 180 B | - | - | 0 B | - | OK |
| `pi-mem` | none | in_process | 36.22 | 21.28 | 14.94 | - | 740.0 MB | 0 B | - | - | - | - | OK |
| `pi-sqlite-process` | process | in_process | 65.23 | 20.57 | 44.66 | 9859.9 | 716.1 MB | 4.67 MB | 229.59 MB | 334.1 | 2.43 MB | 100.0% | OK |
| `pi-sqlite-strict` | strict | in_process | 224.36 | 20.91 | 203.45 | 9512.8 | 768.7 MB | 4.88 MB | 229.59 MB | 334.1 | 2.43 MB | 100.0% | OK |
| `ts-cf-worker-warm` | - | in_process | DNF | - | - | - | - | - | - | - | - | - | DNF: skipped (DNF at N=50: exceeded 128 MiB Cloudflare isolate memory limit (130.562 MiB at turn 49)) |
| `ts-do-gatelog` | - | in_process | DNF | - | - | - | - | - | - | - | - | - | DNF: skipped (DNF at N=100: exceeded 128 MiB Cloudflare isolate memory limit (138.379 MiB at turn 99)) |
| `ts-do-mem` | none | in_process | 74.79 | - | - | - | 201.5 MiB (iso) | 0 B | 0 B | 0.0 | 0 B | - | OK |

## Matched Tool-Exec Control (24x bash -c wt_emit / turn)

| Arm | N | Exec mode | Turn ms | Tool ms (WT_TIMING_LOG) | Spawn wall ms | Harness ms | Max par | Peak mem |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| `nc-gatelog-sqlite-strict` | 10 | wt_emit | 73.07 | 2.49 | 27.62 | 70.58 | 1 | 36.3 MB |
| `pi-sqlite-strict` | 10 | wt_emit | 204.13 | 5.98 | 119.94 | 198.15 | 1 | 165.6 MB |
| `nc-gatelog-sqlite-strict` | 100 | wt_emit | 67.56 | 2.40 | 27.09 | 65.17 | 1 | 163.6 MB |
| `pi-sqlite-strict` | 100 | wt_emit | 262.24 | 7.66 | 157.28 | 254.59 | 1 | 405.4 MB |
| `nc-gatelog-sqlite-strict` | 250 | wt_emit | 69.16 | 2.40 | 27.07 | 66.76 | 1 | 392.3 MB |
| `pi-sqlite-strict` | 250 | wt_emit | 272.33 | 7.44 | 167.65 | 264.89 | 1 | 591.3 MB |

## Mid-Turn Crash Recovery (kill/evict after Round 1 of 3, post-edit)

| Arm | Pending on reopen | Dup tools | Dup external | State parity | Retention | Behavior |
|---|---:|---:|---:|---|---:|---|
| `nc-gatelog-sqlite-strict` | 1 | 1 | 0 | True | 0.0% | mid_turn_resume_replayed_safe_tools |
| `nc-gatelog-pg-strict` | 1 | 1 | 0 | True | 0.0% | mid_turn_resume_replayed_safe_tools |
| `ts-do-gatelog` | 1 | 1 | 0 | True | 0.0% | mid_turn_resume_replayed_safe_tools |
| `ts-cf-worker-warm` | 1 | 1 | 0 | True | 0.0% | mid_turn_resume_replayed_safe_tools |
| `pi-sqlite-strict` | - | 0 | 0 | True | 100.0% | exact_mid_turn_resume_zero_dupes |
| `pi-do` | - | 0 | 0 | True | 100.0% | exact_mid_turn_resume_zero_dupes |
| `claude-code-jsonl` | - | 0 | 0 | False | 25.1% | abandoned_inflight_turn_idle_on_resume |
| `codex-jsonl` | - | 0 | 0 | False | 32.5% | abandoned_inflight_turn_idle_on_resume |
