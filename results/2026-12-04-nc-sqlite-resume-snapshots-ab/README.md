# nanocode SQLite resume regression: same-box A/B and bisect (2026-12-04)

Box: f4-metal-small FRA2 (EPYC 4484PX, 24 vCPU, governor powersave), the same box as results/2026-12-04-nanocode-b02fb1e-ts-e60586f, bench 7316ca1, `--modes resume --repeats 1`, two rounds alternating builds.

## Finding

sqlite gatelog resume at nanocode b02fb1ef9 is about 1.7x slower than at 4d55509c4 on the same box (6.4K warm 227.6 vs 132.5 ms), which is the same as pg. pg is unchanged. The cause is the code, not the box.

The first-parent bisect over 4d55509c4..b02fb1ef9 (79 commits; nc-gatelog-sqlite-strict, 6.4K warm resume, threshold 180 ms) finds **8fccedaf5** "fix(gatelog): keep fold snapshots on a sole-writer SQL store only when its host opts in" (parent cb4982f20: 101.4 ms, 8fccedaf5: 221.5 ms).

Since 8fccedaf5, `SqlGates::sole` keeps fold snapshots only after `.with_snapshots()`. `nanocode_store_sqlite::open` (the local CLI store) and `agent-host` `home_gates` opt in. The bench driver's gatelog SQLite arms open their store through `Host::Lite` (nanocode-driver/src/main.rs, the `SqlGates::sole(Arc::clone(lite))` line). That store does not opt in, so resume replays the whole log.

When `.with_snapshots()` is added to the `Host::Lite` and `Host::Sqlite` lines (patch2.py), resume comes back and beats 4d55509c4: 6.4K warm is 103.1 ms (strict) and 103.5 ms (process). Adding it only to `Host::Sqlite` (patch.py) changes nothing, because the gatelog arms do not use that host.

The published scoreboard is **not** changed by this: it still uses the unpatched driver, which is what the bench measured at b02fb1ef9. Whether the driver should opt in like the CLI store is open.

## Medians

| arm | N | build | cold resume ms | warm resume ms | n |
|---|---|---|---|---|---|
| nc-gatelog-sqlite-strict | 1000 | 4d55509c4 | 24.5 | 15.3 | 2 |
| nc-gatelog-sqlite-strict | 1000 | b02fb1ef9 | 41.3 | 32.7 | 2 |
| nc-gatelog-sqlite-strict | 1000 | b02fb1ef9 + with_snapshots on Host::Sqlite only | 39.6 | 31.2 | 2 |
| nc-gatelog-sqlite-strict | 1000 | b02fb1ef9 + with_snapshots on Host::Sqlite and Host::Lite | 21.1 | 13.8 | 2 |
| nc-gatelog-sqlite-strict | 6400 | 4d55509c4 | 157.4 | 132.5 | 2 |
| nc-gatelog-sqlite-strict | 6400 | b02fb1ef9 | 254.6 | 227.6 | 2 |
| nc-gatelog-sqlite-strict | 6400 | b02fb1ef9 + with_snapshots on Host::Sqlite only | 253.6 | 229.0 | 2 |
| nc-gatelog-sqlite-strict | 6400 | b02fb1ef9 + with_snapshots on Host::Sqlite and Host::Lite | 136.0 | 103.1 | 2 |
| nc-gatelog-sqlite-process | 1000 | 4d55509c4 | 24.1 | 15.3 | 2 |
| nc-gatelog-sqlite-process | 1000 | b02fb1ef9 | 43.1 | 33.6 | 2 |
| nc-gatelog-sqlite-process | 1000 | b02fb1ef9 + with_snapshots on Host::Sqlite only | 43.4 | 34.3 | 2 |
| nc-gatelog-sqlite-process | 1000 | b02fb1ef9 + with_snapshots on Host::Sqlite and Host::Lite | 21.6 | 15.7 | 2 |
| nc-gatelog-sqlite-process | 6400 | 4d55509c4 | 158.7 | 131.4 | 2 |
| nc-gatelog-sqlite-process | 6400 | b02fb1ef9 | 256.3 | 228.4 | 2 |
| nc-gatelog-sqlite-process | 6400 | b02fb1ef9 + with_snapshots on Host::Sqlite only | 254.1 | 222.8 | 2 |
| nc-gatelog-sqlite-process | 6400 | b02fb1ef9 + with_snapshots on Host::Sqlite and Host::Lite | 140.5 | 103.5 | 2 |
| nc-gatelog-pg-strict | 1000 | 4d55509c4 | 50.9 | 34.6 | 2 |
| nc-gatelog-pg-strict | 1000 | b02fb1ef9 | 48.9 | 31.9 | 2 |
| nc-gatelog-pg-strict | 6400 | 4d55509c4 | 267.2 | 235.7 | 2 |
| nc-gatelog-pg-strict | 6400 | b02fb1ef9 | 263.8 | 225.2 | 2 |
[bis] 03:39:31 38 172b44d658fba8c5e38ed133eb0de6876ae0fa1c warm=223.9
[bis] 03:40:53 18 d1d861435759512e15e5fb5a15f3f831de59393e warm=137.0
[bis] 03:42:14 28 ca3ddd3e7d913a1b24b7c09dc873a7214364c6e4 warm=122.4
[bis] 03:43:34 33 7b7e1fc1c566d307de28e2839ade14e93122e5bd warm=103.2
[bis] 03:44:46 35 8fccedaf55085d9276aaed4664ed2f5517b9965d warm=221.5
[bis] 03:45:58 34 cb4982f20ad285e9751a0d048decb9a0a8e8d748 warm=101.4

## Bisect (nc-gatelog-sqlite-strict 6.4K warm resume, 1 run each)

| index | commit | warm ms |
|---|---|---|
| 18 | d1d861435 | 137.0 |
| 28 | ca3ddd3e7 | 122.4 |
| 33 | 7b7e1fc1c | 103.2 |
| 34 | cb4982f20 | 101.4 |
| 35 | 8fccedaf5 | 221.5 |
| 38 | 172b44d65 | 223.9 |

## Files

- `ab/{4d5,b02,b02snap,b02snap2}-{0,1}/`: bench outputs (`b02snap` = patch.py, `b02snap2` = patch2.py)
- `bis/r-<index>/`: bisect outputs; `bis.log` is the log
- `ab.sh`, `ab2.sh`, `ab3.sh`, `bis.sh`, `patch.py`, `patch2.py`: the scripts that ran them

