# Wave 4C + #209 Bare-Metal Verification (AMD EPYC 4484PX)

- **Date**: 2026-12-06
- **Hardware**: Bare-metal AMD EPYC 4484PX 12-Core (`f4-metal-small`), NVMe, 64 GB RAM (one box per lane: FRA2 for `nanocode DO`, NYC for SQLite + Postgres sequential; both boxes torn down immediately after tarball `sha256` verification)
- **Pinned commits**:
  - `nanocodexyz/nanocode`: `690196a0a`
  - `nanocodexyz/nanocode-ts`: `8f9426f60`
  - `t/workspace/nanocode-durability-bench`: `804bf7641` (#209: unified request-sized `bytes / 4` usage against 200k-token context window so auto-compaction engages on long sessions; Workload T swept across `N = 1, 10, 50, 100, 250` + crash recovery)
- **Verified rows**: `609` total (`sqlite`: 210 W/W-compact/H + 28 T + 18 F; `postgres`: 210 W/W-compact/H + 28 T; `do`: 98 W/W-compact + 17 T).

## Per-Box Scoreboards (#205)

- [`SCOREBOARD-sqlite.md`](./SCOREBOARD-sqlite.md) — SQLite (`nc-gatelog-sqlite-strict` / `process` / `nc-mem`)
- [`SCOREBOARD-postgres.md`](./SCOREBOARD-postgres.md) — Postgres (`nc-gatelog-pg-strict` / `process` / `nc-mem`)
- [`SCOREBOARD-do.md`](./SCOREBOARD-do.md) — `nanocode DO` (`ts-do-gatelog` / `ts-do-mem`)

## Highlights

- **SQLite (`nc-gatelog-sqlite-strict`)**: W@10K `1.41 ms/turn`, `9.91 ms` resume, `10.6 MB` peak memory, `2.08 MB` disk, `$0.38/10M`; W-compact@10K `0.738 ms/turn`, `13.5 ms` resume, `10.7 MB`; H@10K `1.49 ms/turn`, `22.0 ms` resume, `10.8 MB`; T@250 `27.8 ms/turn`, `26.6 ms` resume, `42.8 MB`, `89.0 MB` disk, T-crash PASS (`11.64 ms` resume); F1 `48.2 ms`, F2 `19.4 ms`, F3 `3.73 ms`, F4a `1.68 ms`, F4b `1.83 ms` (`0` losses, `0` dupes, `0` partial writes).
- **Postgres (`nc-gatelog-pg-strict`)**: W@10K `1.44 ms/turn`, `23.0 ms` resume, `9.72 + 5.25 MB` client+server memory, `2.45 MB` disk, `$1.00/10M`; W-compact@10K `0.770 ms/turn`, `25.1 ms` resume, `9.87 + 5.31 MB`; H@10K `1.52 ms/turn`, `35.3 ms` resume, `9.87 + 5.32 MB`; T@250 `25.7 ms/turn`, `39.9 ms` resume, `39.1 MB` client, `99.8 MB` disk, T-crash PASS (`24.30 ms` resume).
- **`nanocode DO` (`ts-do-gatelog`)**: W@10K `2.75 ms/turn`, `128 ms` resume, `11.5 MiB` isolate (`116.5 MiB` headroom under 128 MiB cap), `2.36 MB` disk, `$17.9/10M`; **W-compact PASSES across 1K/5K/10K** (`2.54 ms/turn`, `124 ms` resume, `11.0 MiB` isolate, `$17.8/10M` at 10K); **T@250**: `65.7 ms/turn` (**11.4x faster** than Wave 4A+4B's `748 ms/turn`), `121.4 ms` resume (**4.65x faster**), `85.0 MiB` peak isolate (`33.9 MiB` retained, `43.0 MiB` headroom), `90.2 MB` disk, T-crash PASS (`100.4 ms` resume).

## Known Issues Observed

- **`ts-do-mem` DNF on compaction**: Fails on `W` (`N >= 1000`, when `#209` auto-compaction triggers) and `W-compact` (`1K/5K/10K`) with `Error: /compact: Error: agent runtime is not ready` (`ts-driver/do/run.mjs:192`).
- **`nc-mem` vs durable `W-compact@10K`**: Because `nc-mem` runs without compaction persistence (`1.01 ms/turn`, `42.1 MB` on SQLite box; `0.992 ms/turn`, `42.5 MB` on Postgres box), durable arms run faster (`0.738 ms` SQLite / `0.770 ms` Postgres) and durability overhead is reported as unmeasured per `#205`.
