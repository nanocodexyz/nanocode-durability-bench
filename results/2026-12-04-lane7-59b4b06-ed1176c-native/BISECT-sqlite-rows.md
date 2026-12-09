# SQLite gate log: 1 → 2 rows per turn (bisect)

Machine: shared Linux VM, AMD EPYC 9554, 5 vCPU, 30 GB, ext4. Driver: bench 7316ca1 nanocode-driver (the last
driver that builds against b02fb1ef9; the current one needs crates/integrations/store-block, added in fd8efc01b), built
with CARGO_PROFILE_DIST_LTO=off, CODEGEN_UNITS=16, OPT_LEVEL=1 for bisect speed (row counts do not depend on the profile).
Probe: `run.sh --arm nc-gatelog-sqlite-strict --mode run --turns 100`, rows_written (connection.total_changes delta).

| nanocode | rows_written | sql_writes | write_bytes |
|---|---|---|---|
| b02fb1ef9 (good) | 102 | 101 | 659,456 |
| 033765f3e | 102 | 101 | 655,360 |
| 4ab03948d | 102 | 101 | 655,360 |
| b596b4263 | 102 | 101 | 655,360 |
| 9b4b64055 | 102 | 101 | 655,360 |
| 9d76bc739 | does not compile (nanocode-agent-core E0597/E0505 in handle.rs; fixed by the next commit) | | |
| e41c068dd | 202 | 201 | 1,294,336 |
| e41c068dd with the new `self.facts.ack()` in `State::started()` disabled | 102 | 101 | 655,360 |
| 0e27861bf | 202 | 201 | 1,294,336 |
| 773efe57d (bad) | 202 | 201 | 1,294,336 |

First bad: 9d76bc739 "fix(durability): open existing session instead of rejecting in prepare_new" (only buildable together
with e41c068dd). It adds `self.facts.ack()` right after the prompt Input fact is put in
crates/runtime/agent/src/gate_log.rs `State::started()`, so the prompt is durable before the turn is acknowledged. That
ack is a second SQL commit per turn; disabling just that line at e41c068dd restores 1 row/turn and halves write_bytes.
At 59b4b06a0 this is the ~2x in SQLite strict written/turn (13 KB vs 7.34 KB at the 12-03 baseline).

