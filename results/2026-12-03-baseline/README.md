# Hand-run baseline 2026-12-03 (pre-SPEC)

Produced by the old top-level run.sh (kept here as run.sh) and summarize.py before bench.sh replaced them; the drivers' CLIs it calls are the pre-SPEC ones (git history before the core lane's SPEC allen-driver). README text as it stood on main at 87f3f97:

## nanocode-driver commands

| metric | command |
|---|---|
| 1,000-turn run (ms/turn, written/turn, fsyncs, peak RSS, main_to_ready_ms) | `nanocode-driver --config mem\|durable\|jsonl\|gatelog --turns 1000 --dir D [--sqlite-synchronous NORMAL\|FULL] [--gatelog-layout sole\|fenced]` |
| resume (cold: drop caches first) | `nanocode-driver --config C --resume D` |
| resume that continues the session | `nanocode-driver --config C --resume D --verify` (one more turn; checks every prior prompt is in the first request) |
| read-only resume (viewer, no turn) | `nanocode-driver --config C --resume D --read-only [--cold] [--sqlite-ro auto\|plain\|immutable] [--render facts\|spliced]` |
| idle sessions, main to first session ready | `nanocode-driver --idle-sessions 1000 [--config mem\|gatelog] --dir D` |
| Allen read-only | `allen-driver --resume D/w.sqlite --read-only [--no-lease] [--cold]` |

gatelog = facts-only Claude session: `GateFacts` over `SqlGates` on the driver's rusqlite host (binary rows; `SqlGates::sole`, the Durable Object layout, by default; `SqlGates::log`, the append-only gatelog_log layout, runs only on Postgres), `GateStateStore` as the runtime's durability via `nanocode::session_store`, `Policy { Plain, AtRisk none, Window::Turns(5), Session }` and `ClaudeExtract` as in nanocode-sim's real_runtime.rs, and `nanocode_agent::GateLog` submit/start/finish around each turn. Resume reads the gate log once (`GateSession::read` -> `into_resumed` -> `GateFactLog::task_resumed`), spawns the session and opens `GateLog::open_resumed`. Read-only renders the conversation from that one read (`read_facts` + `resumed_wire`) over a read-only SQLite connection; `--sqlite-ro auto` adds `immutable=1` when no `-wal` exists (no writer has the file open), since a plain read-only open of a WAL database creates `-wal` and `-shm`.

## Baseline 2026-12-03 (this Hand: AMD EPYC 9555, 5 vCPU, 14 GB, shared with ~5 agents building; medians of 3)

Allen 76b955c, nanocode 86d51be91 (origin/master), lines in results/2026-12-03-allen-76b955c-vs-nc-86d51be91.jsonl. Overhead = durable minus own in-memory run (means). Timings are noisy on this shared Hand (load 3-4); counts, bytes and memory are load-independent. Cold = page cache dropped, driver binaries read back in, and for read-only (`--cold`) the store files evicted after hashing.

| | Allen SQLite FULL | nc RowStore NORMAL | nc RowStore FULL | nc JSONL | nc gatelog NORMAL | nc gatelog FULL |
|---|---|---|---|---|---|---|
| overhead/turn (mean, durable - own mem) | 0.415 ms | 0.614 ms | 2.493 ms | 1.685 ms | 4.769 ms | 5.802 ms |
| turn mean / p50 / p99 ms | 2.56 / 1.89 / 10.33 | 8.78 / 7.73 / 24.84 | 10.66 / 10.43 / 28.00 | 9.85 / 8.96 / 28.01 | 12.94 / 12.21 / 34.54 | 13.97 / 13.62 / 37.37 |
| own mem turn mean ms | 2.14 | 8.17 | 8.17 | 8.17 | 8.17 | 8.17 |
| written/turn (write_bytes) | 223.3 KiB | 117.0 KiB | 132.9 KiB | 50.6 KiB | 10.3 KiB | 14.2 KiB |
| fsyncs / 1K turns | 6,143 | 86 | 4,095 | 4,002 | 14 | 1,018 |
| disk after close | 6.20 MB | 8.11 MB | 8.11 MB | 35.39 MB | 2.10 MB | 2.10 MB |
| peak RSS, 1K-turn run (VmHWM) | 21.3 MB | 39.6 MB | 39.8 MB | 36.5 MB | 52.8 MB | 53.4 MB |
| main to ready (run) | - | 5.50 ms | 8.55 ms | 2.42 ms | 3.55 ms | 5.99 ms |
| resume cold ms | 125.0 ms | 29.4 ms | 36.3 ms | 38.2 ms | 38.7 ms | 36.1 ms |
| resume warm ms | 26.7 ms | 7.3 ms | 7.6 ms | 32.1 ms | 28.8 ms | 29.3 ms |
| resume cold read_bytes / rchar | 5.74 MB / 10.92 MB | 1.67 MB / 1.13 MB | 1.67 MB / 1.13 MB | 35.39 MB / 35.44 MB | 2.10 MB / 2.11 MB | 2.10 MB / 2.11 MB |
| resume writes / fsyncs (warm) | - / - | 45,056 B / 2 | 45,056 B / 2 | 4,096 B / 0 | 32,768 B / 0 | 32,768 B / 0 |
| read-only resume cold ms | 170.6 ms | 151.9 ms | - | 86.4 ms | 60.8 ms | - |
| read-only writes (write_bytes / wchar) | 73,728 B / 32,912 B | 0 B / 112 B | - | 0 B / 128 B | 0 B / 16 B | - |
| read-only fsyncs | 5 | 0 | - | 0 | 0 | - |
| read-only files byte-identical | false | true | - | true | true | - |
| read-only rchar / cold read_bytes | 10.88 MB / 5.71 MB | 23.25 MB / 8.11 MB | - | 38.18 MB / 35.39 MB | 2.11 MB / 2.10 MB | - |

| idle, 1,000 sessions | KiB/session | main to first session ready | writes | fsyncs |
|---|---|---|---|---|
| Allen mem | 17.7 | 0.49 ms | - | - |
| nc mem | 40.5 | 2.07 ms | 0 B | 0 |
| nc gatelog | 53.6 | 4.89 ms | 5,697,536 B | 9 |

| other read-only opens | ms | write_bytes | fsyncs | identical | rchar |
|---|---|---|---|---|---|
| Allen read-only, no lease | 187.8 | 32,768 | 0 | true | 10.86 MB |
| nc gatelog read-only, --sqlite-ro plain | 51.9 | 32,768 | 0 | false | 2.11 MB |
| nc gatelog read-only, --render spliced | 53.1 | 0 | 0 | true | 4.17 MB |
| nc RowStore read-only warm | 63.6 | 0 | 0 | true | 23.25 MB |
| nc gatelog read-only warm | 74.6 | 0 | 0 | true | 2.11 MB |

| strace -f -c cross-check | fsync-family calls (strace) | in-process count |
|---|---|---|
| allen-full | 6143 | 6143 |
| allen-ro-lease | 5 | 5 |
| allen-ro-nolease | 0 | 0 |
| nc-full | 4095 | 4095 |
| nc-gatelog-full | 1018 | 1018 |
| nc-gatelog-normal | 14 | 14 |
| nc-jsonl | 4002 | 4002 |
| nc-normal | 86 | 86 |
| nc-ro-gn | 0 | 0 |
| nc-ro-nj | 0 | 0 |
| nc-ro-nn | 0 | 0 |

Findings: gatelog writes 11x less per turn than RowStore NORMAL (10.3 vs 117 KiB) with 14 fsyncs per 1K turns, and its read-only open writes nothing and leaves the db byte-identical (Allen's takes a lease: 5 fsyncs, 72 KiB written, db changed). But gatelog costs +4.8 ms/turn of CPU over mem (RowStore +0.6) growing with history, its 1K-turn peak RSS is 53 MB (RowStore 40, Allen 21), warm resume is 29 ms (RowStore 7, it refolds 1,000 turns of facts), each idle gatelog session costs 53.6 KiB and writes one claim row at spawn, and `claude::durability::spliced_session` declines this session shape, so `--render spliced` falls back to `resumed` and reads the log twice.

Previous baseline (2026-12-02, EPYC 9354 4 vCPU, nanocode 9e987b558) is in results/2026-12-02-*; its peak RSS came from getrusage ru_maxrss, which can carry the parent's peak across execve; VmHWM now (the 1K-turn values agree within 1 MB).
