# Lane 7: nanocode 18a9bd82a + nanocode-ts 2f753392c at head (2026-12-04)

Combined scoreboard for the GateLog durability cost lane, every arm at head on one host.

- Host: AMD EPYC 9554, 5 vCPU, 30 GiB, kernel 6.18.56 (hosted-epyc-03, hosted, shared).
- Native arms: nanocode 18a9bd82a52da247d2b31ae7f83a21cc88f58f45, bench 98c3ed6 (driver allocates through nanocode's Heap allocator, #144: native peak RSS reads about 2 MB higher than the earlier glibc runs, e.g. sqlite-strict N=1000 27.3 -> 29.2 MB). Directory `2026-12-04-lane7-18a9bd8-native`.
- TS / Vercel arms: nanocode-ts 2f753392cdde715efb06ee08f06ff5a812fc7f49, sdk c1b90d997b0a. Directory `2026-12-04-lane7-fec6c5c-2f75339-ts`.
- Block arms (`nc-gatelog-block-*`) were retired in #145; their rows here are a final reference taken from the nanocode fec6c5c run (`2026-12-04-lane7-fec6c5c-2f75339-native`, filtered into `block-ref.jsonl`). The rest of that run is superseded by the 18a9bd8 run.
- The fec6c5c build predates the Heap allocator (#144) and ran on glibc malloc, so the block arms' peak RSS reads about 2 MB lower than it would on 18a9bd8. Compare their memory against the other native arms with that offset in mind; written, fsync and resume columns are unaffected.
- N = 1, 100, 1000, 3200, 6400, 3 repeats.

Regenerate:

```
python3 scoreboard.py results/2026-12-04-lane7-18a9bd8-native/results.jsonl \
  results/2026-12-04-lane7-fec6c5c-2f75339-ts/results.jsonl \
  results/2026-12-04-lane7-18a9bd8-2f75339-combined/block-ref.jsonl \
  --out results/2026-12-04-lane7-18a9bd8-2f75339-combined/SCOREBOARD.md \
  --json results/2026-12-04-lane7-18a9bd8-2f75339-combined/scoreboard.json
```

## Written bar: written÷floor

floor = max(raw, 4,096 B x fsyncs/turn); raw = 1,700 B/turn + 600 B/compaction. fs pages/fsync = device B/turn ÷ 4,096 ÷ fsyncs/turn. SQLite's own reference is 1.457 pages per fdatasync (WAL frame + header + db page); Postgres writes 8 KiB WAL pages, so pg arms sit near 2x the 4 KiB floor by engine design. written÷raw is kept as a column.

N = 1000 (written/turn | ÷raw | fs pages/fsync | ÷floor | fsyncs/turn | resume cold ms):

| arm | written/turn | ÷raw | pages/fsync | ÷floor | fsyncs/turn | resume cold ms |
|---|---|---|---|---|---|---|
| nc-gatelog-sqlite-strict | 6.58 KB | 3.87x | 1.60 | 1.60x | 1 | 35.2 |
| nc-gatelog-sqlite-strict-nosnap | 6.44 KB | 3.79x | 1.57 | 1.57x | 1 | 97.4 |
| nc-gatelog-sqlite-process | 2.49 KB | 1.46x | - | 1.46x | 0 | 52.2 |
| nc-gatelog-pg-strict | 10.1 KB | 5.93x | 2.46 | 2.46x | 1 | 134 |
| nc-gatelog-pg-process | 1.88 KB | 1.10x | - | 1.10x | 0.008 | 121 |
| nc-gatelog-block-strict (ref) | 4.60 KB | 2.70x | 1.12 | 1.12x | 1 | 98 |
| ts-do-gatelog | 9.63 KB | 5.67x | 2.30 | 2.30x | 1.02 | 294 |
| ts-cf-worker-warm | 23.5 KB | 13.8x | 2.83 | 2.83x | 2.03 | 319 |
| ts-cf-worker-cold | 93.2 KB | 54.8x | - | 5.61x | 4.06 | 182 |
| ts-vercel-gatelog | 163 KB | 95.9x | - | - | 0.114 | 404 |
| vercel-nc-gatelog | 162 KB | 95.6x | - | - | - | 688 |
| vercel-nc-gatelog-nolive | 140 KB | 82.1x | - | - | - | 683 |

## DNFs and caveats

- ts-do-mem: run cells N=100 r3 and N=1000 r3 hung after open and were killed; idle N=1 DNF because /stats calls the SQL API on the non-SQLite memory DO (bench bug).
- Vercel arms DNF at N=3200 and 6400 (arm max_turns cap).
- ts-cf-worker-{warm,cold,shards}: retained heap not read at any N (tree ran the first #140 patch, which tolerates the missing read; merged #140 would DNF these cells). ts-do-gatelog / ts-do-mem: retained heap not read at N=1 only.
- shared Linux VM is shared: resume timings carry contention noise (see the resume lane); the DO reopen bisect below ran on a dedicated box.

## Durable Object cold resume bisect (dedicated box, N=1000, ms)

DO written bytes match head at the 12-03 pins (9,634 B/turn, 1.02 fsyncs/turn), but cold resume was 126.0 ms there vs 164.9 at head (+31%); read bytes are identical (430 KB), so the gap is reopen CPU.

| nanocode-ts | resume cold ms |
|---|---|
| 052dfb5 (12-03) | 126.0 |
| 14840b1 | 124.6 |
| 58ec577 | 132.7 |
| 6abb0ca | 131.0 |
| ec8d7f6 | 126.1 |
| 734f99f | 140.9 |
| e1ed113 | 135.2 |
| a3072c8 (sdk ffa9d0a7d, cut DO reopen heap below 8 MiB) | 152.9 |
| 53abbb0 | 155.9 |
| 7549298 (sdk 1f0ee9d93, cold fold zstd / 1 MiB wire chunks) | 273.6 |
| a83e8ff | 272.0 |
| 6e18e21 | 270.4 |
| 5073739 (sdk 8a19f27a6) | 174.0 |
| ed1176c | 168.0 |
| 2f75339 (head) | 164.9 |

