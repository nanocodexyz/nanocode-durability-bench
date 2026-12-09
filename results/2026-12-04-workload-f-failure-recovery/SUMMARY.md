# Workload F (Failure, Crash-Recovery & Parallel Tool-Call Tradeoffs) Summary

Host: `baremetal-epyc-72` (AMD EPYC 4484PX 12-Core Processor; all 54 rows verified on single bare-metal host)

## Harness Versions & Guarantees

| Arm | Harness | Version | Guarantee | Storage |
|---|---|---|---|---|
| `nc-gatelog-sqlite-strict` | nanocode | `6228340bdc448834f27ad5a5bf7139315e9b3308` | strict | gatelog |
| `nc-gatelog-sqlite-process` | nanocode | `6228340bdc448834f27ad5a5bf7139315e9b3308` | process | gatelog |
| `pi-sqlite-strict` | pi-durable | `1.8.0` | strict | pi-durable sqlite (WAL, synchronous=FULL) |
| `pi-sqlite-process` | pi-durable | `1.8.0` | process | pi-durable sqlite (WAL, synchronous=NORMAL) |
| `claude-code-jsonl` | claude-code | `2.1.336` | none | jsonl-async |
| `codex-jsonl` | codex | `0.174.0` | process-crash | jsonl+sqlite-normal |

## F1: Mid-Parallel-Read-Batch SIGKILL (8 parallel reads; SIGKILL after 5/8 complete)

| Arm | Auto-resumed | Pre-crash done | Completed re-executed | Remaining done | Wasted work | Turn 1 done | Recovery ms | Post-rec T2 ms | Consistent | Behavior |
|---|---|---:|---:|---:|---:|---|---:|---:|---|---|
| `nc-gatelog-sqlite-strict` | False | 5/5 | 5/5 | 3/3 | 100% | True | 49.1 | 1.2 | True | `round_coalesced_replayed_completed_reads` |
| `nc-gatelog-sqlite-process` | False | 5/5 | 5/5 | 3/3 | 100% | True | 48.8 | 1.0 | True | `round_coalesced_replayed_completed_reads` |
| `pi-sqlite-strict` | True | 5/5 | 0/5 | 3/3 | 0% | True | 32.7 | 9.9 | True | `per_task_resume_zero_replay` |
| `pi-sqlite-process` | True | 5/5 | 0/5 | 3/3 | 0% | True | 31.7 | 8.0 | True | `per_task_resume_zero_replay` |
| `claude-code-jsonl` | False | 5/5 | 5/5 | 3/3 | 100% | True | 324.2 | 28.0 | True | `round_coalesced_replayed_completed_reads` |
| `codex-jsonl` | False | 5/5 | 5/5 | 3/3 | 100% | True | 128.8 | 37.0 | True | `round_coalesced_replayed_completed_reads` |

## F2: Long Multi-Round Read Chain SIGKILL (6 consecutive read rounds; SIGKILL after round 5)

| Arm | Auto-resumed | Pre-crash rounds | Surviving rounds | Re-executed rounds | Re-executed tools | Wasted work | Turn 1 done | Recovery ms | Post-rec T2 ms | Behavior |
|---|---|---:|---:|---:|---:|---:|---|---:|---:|---|
| `nc-gatelog-sqlite-strict` | True | 5/5 | 3/5 | 2 | 4 | 40% | True | 21.0 | 1.2 | `partial_round_checkpoint_survived` |
| `nc-gatelog-sqlite-process` | True | 5/5 | 3/5 | 2 | 4 | 40% | True | 20.5 | 1.1 | `partial_round_checkpoint_survived` |
| `pi-sqlite-strict` | True | 5/5 | 5/5 | 0 | 0 | 0% | True | 2034.8 | 8.8 | `every_round_persisted_zero_replay` |
| `pi-sqlite-process` | True | 5/5 | 5/5 | 0 | 0 | 0% | True | 2033.9 | 6.9 | `every_round_persisted_zero_replay` |
| `claude-code-jsonl` | False | 5/5 | 0/5 | 5 | 10 | 100% | True | 373.1 | 29.5 | `replayed_entire_read_chain` |
| `codex-jsonl` | False | 5/5 | 0/5 | 5 | 10 | 100% | True | 214.8 | 37.0 | `replayed_entire_read_chain` |

## F3: Mid-External-Side-Effect SIGKILL (Payment ledger write -> SIGKILL before reply commits)

| Arm | Dup side effects (reopen) | Dup side effects (retry) | Orphaned on reopen | Reconciled receipt | Turn 1 done on reopen | Strict idempotency | Recovery ms | Post-rec T2 ms | Behavior |
|---|---:|---:|---:|---|---|---|---:|---:|---|
| `nc-gatelog-sqlite-strict` | 0 | 0 | 0 | True | True | True | 4.2 | 1.0 | `turngate_reconciled_receipt_zero_dupes` |
| `nc-gatelog-sqlite-process` | 0 | 0 | 0 | True | True | True | 4.0 | 1.0 | `turngate_reconciled_receipt_zero_dupes` |
| `pi-sqlite-strict` | 0 | 0 | 0 | False | True | False | 25.3 | 12.5 | `unsafe_replay_refused_unreconciled_zero_dupes` |
| `pi-sqlite-process` | 0 | 0 | 0 | False | True | False | 25.2 | 10.9 | `unsafe_replay_refused_unreconciled_zero_dupes` |
| `claude-code-jsonl` | 0 | 1 | 1 | False | False | False | 174.0 | 59.2 | `abandoned_orphaned_and_duped_on_retry` |
| `codex-jsonl` | 0 | 1 | 1 | False | False | False | 51.3 | 47.3 | `abandoned_orphaned_and_duped_on_retry` |

## F4: Mid-Stream Partial-Token SIGKILL (F4a) & Truncated Tail Frame Corruption (F4b)

| Arm | F4a Surviving partial tokens | F4a Clean recovery | F4b Corrupted target | F4b Clean reopen (no repair) | F4b Prior turns intact | F4b Zero corrupt | F4b Recovery ms | F4b Post-rec T2 ms |
|---|---:|---|---|---|---:|---|---:|---:|
| `nc-gatelog-sqlite-strict` | 0/26 | True | `nanocode.sqlite-wal` | True | 2/2 | True | 1.8 | 2.7 |
| `nc-gatelog-sqlite-process` | 0/26 | True | `nanocode.sqlite-wal` | True | 2/2 | True | 1.8 | 2.6 |
| `pi-sqlite-strict` | 17/26 | True | `pi.sqlite-wal` | True | 2/2 | True | 8.5 | 2022.1 |
| `pi-sqlite-process` | 17/26 | True | `pi.sqlite-wal` | True | 2/2 | True | 8.1 | 2020.4 |
| `claude-code-jsonl` | 0/26 | True | `8ccd1981-9fd8-4f9b-bdf3-4f79b1f1b776.jsonl` | True | 2/2 | True | 168.7 | 59.3 |
| `codex-jsonl` | 0/26 | True | `rollout-2026-12-05T01-39-27-01a243db-2dde-7a32-bde9-bcc280c2de7e.jsonl` | True | 2/2 | True | 54.3 | 49.2 |

## Matched Cost-of-Durability: Fast Composite (N=10 turns, 19 tools/turn, 0 ms stream delay)

| Arm | Guarantee | Tool mode | Turn ms | Tool exec ms/turn | Harness ms/turn | Written / turn | Fsyncs / turn | Total fsyncs | Disk after close | Rows / turn | Peak RSS |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `nc-gatelog-sqlite-strict` | strict | `in_process` | 12.62 | 0.00 | 12.62 | 49.2 KB | 3.3 | 33 | 151.0 KB | 3.2 | 26.7 MB |
| `nc-gatelog-sqlite-process` | process | `in_process` | 12.20 | 0.00 | 12.20 | 37.2 KB | 0.0 | 0 | 151.0 KB | 3.2 | 27.1 MB |
| `pi-sqlite-strict` | strict | `in_process` | 45.41 | 0.00 | 45.41 | 3.72 MB | 82.4 | 824 | 1.11 MB | 325.1 | 164.3 MB |
| `pi-sqlite-process` | process | `in_process` | 37.08 | 0.00 | 37.08 | 3.41 MB | 3.2 | 32 | 1.11 MB | 325.1 | 167.8 MB |
| `claude-code-jsonl` | none | `shell_spawn` | 222.81 | 0.70 | 222.12 | 453.2 KB | 0.8 | 8 | 2.88 MB | - | 349.2 MB |
| `codex-jsonl` | process-crash | `shell_spawn` | 177.79 | 0.48 | 177.31 | 5.71 MB | 10.5 | 105 | 97.85 MB | - | 197.9 MB |

## Matched Cost-of-Durability: Streaming Composite (N=5 turns, 19 tools/turn, 1,250 ms streamed reply)

| Arm | Guarantee | Tool mode | Turn ms | Tool exec ms/turn | Harness ms/turn | Written / turn | Fsyncs / turn | Total fsyncs | Disk after close | Rows / turn | Peak RSS |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `nc-gatelog-sqlite-strict` | strict | `in_process` | 1261.53 | 0.00 | 11.53 | 56.0 KB | 3.6 | 18 | 81.0 KB | 3.4 | 20.1 MB |
| `nc-gatelog-sqlite-process` | process | `in_process` | 1260.41 | 0.00 | 10.41 | 48.0 KB | 0.0 | 0 | 81.0 KB | 3.4 | 20.2 MB |
| `pi-sqlite-strict` | strict | `in_process` | 1303.81 | 0.00 | 53.82 | 3.71 MB | 84.4 | 422 | 624.0 KB | 327.2 | 118.6 MB |
| `pi-sqlite-process` | process | `in_process` | 1295.62 | 0.00 | 45.62 | 3.40 MB | 4.0 | 20 | 624.0 KB | 327.2 | 120.1 MB |
| `claude-code-jsonl` | none | `shell_spawn` | 1486.71 | 0.70 | 236.02 | 473.6 KB | 1.6 | 8 | 1.51 MB | - | 281.3 MB |
| `codex-jsonl` | process-crash | `shell_spawn` | 1433.56 | 0.50 | 183.06 | 22.17 MB | 17.6 | 88 | 94.34 MB | - | 171.6 MB |
