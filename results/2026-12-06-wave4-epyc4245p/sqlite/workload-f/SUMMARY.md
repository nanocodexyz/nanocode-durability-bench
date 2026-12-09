# Workload F (Failure, Crash-Recovery & Parallel Tool-Call Tradeoffs) Summary

Host: `baremetal-epyc-59` (AMD EPYC 4245P 6-Core Processor; all 18 rows verified on single bare-metal host)

## Harness Versions & Guarantees

| Arm | Harness | Version | Guarantee | Storage |
|---|---|---|---|---|
| `nc-gatelog-sqlite-strict` | nanocode | `57037b79eaad3744e0124e0d0fa9ccc09839c527` | strict | gatelog |
| `nc-gatelog-sqlite-process` | nanocode | `57037b79eaad3744e0124e0d0fa9ccc09839c527` | process | gatelog |

## F1: Mid-Parallel-Read-Batch SIGKILL (8 parallel reads; SIGKILL after 5/8 complete)

| Arm | Auto-resumed | Pre-crash done | Completed re-executed | Remaining done | Wasted work | Turn 1 done | Recovery ms | Post-rec T2 ms | Consistent | Behavior |
|---|---|---:|---:|---:|---:|---|---:|---:|---|---|
| `nc-gatelog-sqlite-strict` | False | 5/5 | 5/5 | 3/3 | 100% | True | 46.0 | 1.1 | True | `round_coalesced_replayed_completed_reads` |
| `nc-gatelog-sqlite-process` | False | 5/5 | 5/5 | 3/3 | 100% | True | 46.1 | 1.0 | True | `round_coalesced_replayed_completed_reads` |

## F2: Long Multi-Round Read Chain SIGKILL (6 consecutive read rounds; SIGKILL after round 5)

| Arm | Auto-resumed | Pre-crash rounds | Surviving rounds | Re-executed rounds | Re-executed tools | Wasted work | Turn 1 done | Recovery ms | Post-rec T2 ms | Behavior |
|---|---|---:|---:|---:|---:|---:|---|---:|---:|---|
| `nc-gatelog-sqlite-strict` | True | 5/5 | 3/5 | 2 | 4 | 40% | True | 17.5 | 1.1 | `partial_round_checkpoint_survived` |
| `nc-gatelog-sqlite-process` | True | 5/5 | 3/5 | 2 | 4 | 40% | True | 17.3 | 1.0 | `partial_round_checkpoint_survived` |

## F3: Mid-External-Side-Effect SIGKILL (Payment ledger write -> SIGKILL before reply commits)

| Arm | Dup side effects (reopen) | Dup side effects (retry) | Orphaned on reopen | Reconciled receipt | Turn 1 done on reopen | Strict idempotency | Recovery ms | Post-rec T2 ms | Behavior |
|---|---:|---:|---:|---|---|---|---:|---:|---|
| `nc-gatelog-sqlite-strict` | 0 | 0 | 0 | True | True | True | 2.3 | 1.1 | `turngate_reconciled_receipt_zero_dupes` |
| `nc-gatelog-sqlite-process` | 0 | 0 | 0 | True | True | True | 2.4 | 0.9 | `turngate_reconciled_receipt_zero_dupes` |

## F4: Mid-Stream Partial-Token SIGKILL (F4a) & Truncated Tail Frame Corruption (F4b)

| Arm | F4a Surviving partial tokens | F4a Clean recovery | F4b Corrupted target | F4b Clean reopen (no repair) | F4b Prior turns intact | F4b Zero corrupt | F4b Recovery ms | F4b Post-rec T2 ms |
|---|---:|---|---|---|---:|---|---:|---:|
| `nc-gatelog-sqlite-strict` | 0/26 | True | `nanocode.sqlite-wal` | True | 2/2 | True | 1.3 | 1.9 |
| `nc-gatelog-sqlite-process` | 0/26 | True | `nanocode.sqlite-wal` | True | 2/2 | True | 1.2 | 1.8 |

## Matched Cost-of-Durability: Fast Composite (N=10 turns, 19 tools/turn, 0 ms stream delay)

| Arm | Guarantee | Tool mode | Turn ms | Tool exec ms/turn | Harness ms/turn | Written / turn | Fsyncs / turn | Total fsyncs | Disk after close | Rows / turn | Peak RSS |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `nc-gatelog-sqlite-strict` | strict | `in_process` | 8.10 | 0.00 | 8.10 | 152.0 KB | 3.4 | 34 | 146.0 KB | 3.2 | 53.7 MB |
| `nc-gatelog-sqlite-process` | process | `in_process` | 7.76 | 0.00 | 7.76 | 139.6 KB | 0.0 | 0 | 146.0 KB | 3.2 | 53.5 MB |

## Matched Cost-of-Durability: Streaming Composite (N=5 turns, 19 tools/turn, 1,250 ms streamed reply)

| Arm | Guarantee | Tool mode | Turn ms | Tool exec ms/turn | Harness ms/turn | Written / turn | Fsyncs / turn | Total fsyncs | Disk after close | Rows / turn | Peak RSS |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `nc-gatelog-sqlite-strict` | strict | `in_process` | 1257.93 | 0.00 | 7.93 | 131.2 KB | 3.8 | 19 | 76.0 KB | 3.4 | 27.7 MB |
| `nc-gatelog-sqlite-process` | process | `in_process` | 1257.45 | 0.00 | 7.46 | 128.8 KB | 0.0 | 0 | 76.0 KB | 3.4 | 27.7 MB |
