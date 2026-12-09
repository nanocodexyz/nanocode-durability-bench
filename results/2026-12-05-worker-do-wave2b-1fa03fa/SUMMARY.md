# Durability Wave 2B — Cloudflare Worker + DO (`ts-cf-worker-warm`) Verification

- **Hardware**: bare-metal AMD EPYC 4484PX (f4-metal-small / FRA2, 12C/24T, Linux 6.8.0-155-generic)
- **Commits**: nanocodexyz/nanocode-ts@1fa03fa3befc927ac9e66be88b6784a84accdb6e + nanocodexyz/nanocode@fac505567199d79117b963b666b8bbc3f47bf960
- **DST gate**: npm run dst -- --seeds 500 passed all 9 seams (4,500 runs, 86,733 ops, including new seam9-chunked-snapshots.ts locking multi-batch cleared=true staging, bounded snapshotRowsPage RPC bytes, zero Workload-T eviction thrashing, doWasmInstantiations === 0, and doModelFetches === 0).

## Key Changes
1. **Zero-copy Worker model-body streaming**: removed FixedLengthStream wrapping in WorkerRunner.ts and SessionOptions.modelBody, lowered AgentRuntime.ts streaming threshold/coalescing to 64 KiB so cached chunks enqueue directly without 256 KiB memcpy, and streamed request.body into head/tail edges in worker-runner.mjs (matching native nanocode-driver Edges::of while preserving full retention decode up to 150 MiB).
2. **Paged v8 chunked snapshots & snapshot turns**: implemented put_snapshot_rows, stageSnapshotRows (12 MiB batches, clearing old chunks only on the first stage batch), snapshot_rows, snapshot_rows_and_tip, and snapshotRowsPage across WASM, AgentRuntime, WorkerRunner, and GateStore, eliminating the 2 MiB SQLite value violation (9.38 MB -> 1.10 MB max) and the 32 MiB workerd DO RPC cliff between T@100 and T@250.
3. **Eliminated Workload T eviction thrashing & per-turn overhead**: raised WorkerRunner defaultRetireBytes from 24 MiB to 48 MiB (below 64 MiB cap), cached sessionIdentifier SHA-256, streamlined driveTurn() fast path, and cached static configKey.

## Workload W (N = 1 -> 10,000) — Slate v25 vs Wave 2B (EPYC 4484PX)

| N | Turn ms (v25) | **Turn ms (v26)** | p50 ms | Cold Resume (v25) | **Cold Resume (v26)** | Warm Resume | Rows W/t | Rows R/t | wchar KB/t | blk KB/t | Isolate Peak MiB | DO Wall ms/t |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 81.00 | **80.74** | 80.74 | 85.2 | **129.2** | 10.4 | 9.000 | 7.000 | 37.81 | 53.25 | 3.92 | 4.000 |
| 10 | 13.90 | **13.51** | 6.25 | 83.2 | **133.4** | 12.6 | 1.800 | 1.600 | 9.58 | 13.93 | 4.69 | 0.800 |
| 100 | 4.34 | **4.27** | 3.18 | 89.2 | **129.8** | 11.7 | 1.080 | 1.060 | 6.04 | 9.58 | 7.62 | 0.490 |
| 1,000 | 3.60 | **2.96** | 2.68 | 121.6 | **142.6** | 16.6 | 1.008 | 1.006 | 6.09 | 9.57 | 11.51 | 0.331 |
| 5,000 | 7.84 | **3.15** | 2.93 | 212.2 | **179.1** | 37.6 | 1.002 | 1.001 | 6.13 | 9.60 | 11.55 | 0.305 |
| 10,000 | 12.65 | **3.76** | 3.44 | 346.9 | **223.2** | 65.2 | 1.001 | 1.001 | 6.14 | 9.61 | 13.49 | 0.321 |

## Workload T (N = 1 -> 250, 24 tool calls/turn) — Slate v25 vs Wave 2B (EPYC 4484PX)

| N | Turn ms (v25) | **Turn ms (v26)** | p50 ms | p99 ms | Cold Resume (v25) | **Cold Resume (v26)** | Warm Resume | Resume Rows | DO RPCs/t | 2 MiB Violations | Retention |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 146.0 | **141.3** | 141.3 | 141.3 | 91.2 | **141.2** | 17.3 | 11 (662 KB) | 8.00 | 0 | 0.8542 |
| 10 | 93.3 | **73.6** | 55.9 | 148.6 | 180.9 | **162.6** | 44.1 | 21 (2,649 KB) | 3.50 | 0 | 0.5953 |
| 50 | 109.2 | **61.8** | 52.4 | 145.2 | 1431.7 | **309.3** | 165.1 | 39 (11,467 KB) | 3.10 | 0 | 0.5953 |
| 100 | 131.8 | **61.5** | 52.0 | 150.9 | 2797.7 | **474.0** | 322.9 | 66 (22,490 KB) | 3.05 | 0 | 0.5953 |
| 250 | 257.4 | **67.4** | 59.9 | 141.5 | 6807.2 | **980.7** | 723.3 | 135 (55,556 KB) | 3.02 | 0 | 0.5953 |

## Write Amplification Diagnosis (workerd DO SQLite)
- ts-cf-worker-warm writes 1.001 rows/turn (bound_bytes_per_turn = 438 B, zero extra metadata/lease rows — identical to monolithic ts-do-gatelog).
- Logical syscall writes (wchar) are 6.14 KB/t, while physical block writes (block_write_bytes) are 9.61 KB/t because workerd hardcodes PRAGMA page_size = 4096, journal_mode = WAL, synchronous = 2 (FULL) (blocking all PRAGMAs with SQLITE_AUTH), so every 4,120-byte WAL frame straddles two 4 KiB ext4 pages on fdatasync() (8.19 KB floor + amortized WAL checkpoint).

## Remaining Upstream nanocode Opportunities (for Wave 2A coordination)
- GATELOG_COLD (55.6 MB at T@250) is not yet in sections.rs:1257 pageable (matches!(kind, FOLD_COLD | WIRE_BODY)), so T@250 resume still reads 55.6 MB of GATELOG_COLD before LiveContext::from_sections externalizes it back to HostChunkStore. Paging/lazy-fetching GATELOG_COLD in nanocode will cut T@250 cold resume from 981 ms to < 300 ms and isolate RAM below 35 MiB.
- On W@10K cold resume when >= 1 unsnapshotted tail gate exists after snapshot_seq, nanocode triggers ~99.5K ExternalStore::get calls during replay (clean snapshot at tip reads 9 rows / 660 KB in 65 ms warm / 223 ms cold).
