## Multi-Dimensional Regression Gate: **FAIL**

- **Baseline:** `results/2026-12-06-wave11-epyc` (CPU: AMD EPYC 4484PX 12-Core Processor, DNFs: 0)
- **Candidate:** `results/2026-12-07-wave12-epyc` (CPU: AMD EPYC 4484PX 12-Core Processor, DNFs: 0)
- **Summary:** 596 passed, 126 regressed (>+10.0%), 0 waived, 0 skipped (schema diff), 0 hard failures (DNF / OOM / invariant).

### Regressions & Waivers

| Status | Arm | Workload | N | Metric | Baseline | Candidate | Delta | Note |
|---|---|---|---:|---|---:|---:|---:|---|
| **FAIL** | `nc-gatelog-pg-process` | H | 1000 | `rows_written_per_turn` | 1.01 | 1.96 | +94.1% | +94.1% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | H | 1000 | `resume_ms` | 15.83 ms | 26.84 ms | +69.6% | +69.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | H | 1000 | `resume_warm_ms` | 5.734 ms | 6.412 ms | +11.8% | +11.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | H | 10000 | `rows_written_per_turn` | 1.01 | 1.99 | +97.6% | +97.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | T | 1 | `resume_ms` | 13.97 ms | 21.70 ms | +55.3% | +55.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | T | 10 | `rows_written_per_turn` | 8.20 | 15.20 | +85.4% | +85.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | T | 10 | `resume_ms` | 14.33 ms | 22.65 ms | +58.0% | +58.0% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | T | 10 | `resume_warm_ms` | 3.952 ms | 4.464 ms | +13.0% | +13.0% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | T | 50 | `durable_log_bytes_per_turn` | 335.55 KB/t | 374.66 KB/t | +11.7% | +11.7% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | T | 50 | `rows_written_per_turn` | 8.04 | 15.84 | +97.0% | +97.0% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | T | 50 | `resume_ms` | 14.62 ms | 22.93 ms | +56.8% | +56.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | T | 100 | `rows_written_per_turn` | 8.02 | 15.92 | +98.5% | +98.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | T | 100 | `resume_ms` | 15.07 ms | 22.62 ms | +50.1% | +50.1% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | T | 250 | `rows_written_per_turn` | 8.01 | 15.97 | +99.4% | +99.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | T | 250 | `resume_ms` | 16.02 ms | 23.73 ms | +48.1% | +48.1% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 1 | `resume_ms` | 9.808 ms | 17.64 ms | +79.8% | +79.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 10 | `resume_ms` | 10.01 ms | 18.31 ms | +82.9% | +82.9% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 100 | `resume_ms` | 15.14 ms | 23.55 ms | +55.5% | +55.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 1000 | `durable_log_bytes_per_turn` | 581 B/t | 682 B/t | +17.4% | +17.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 1000 | `rows_written_per_turn` | 1.01 | 1.97 | +94.9% | +94.9% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 1000 | `resume_ms` | 13.96 ms | 21.90 ms | +57.0% | +57.0% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 1000 | `resume_read_bytes` | 184.0 KB | 328.0 KB | +78.3% | +78.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 6400 | `durable_log_bytes_per_turn` | 574 B/t | 663 B/t | +15.6% | +15.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 6400 | `rows_written_per_turn` | 1.01 | 2.01 | +99.3% | +99.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 6400 | `resume_ms` | 21.07 ms | 25.52 ms | +21.1% | +21.1% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 10000 | `durable_log_bytes_per_turn` | 664 B/t | 756 B/t | +13.9% | +13.9% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.5% | +98.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 1000 | `durable_log_bytes_per_turn` | 581 B/t | 649 B/t | +11.7% | +11.7% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 1000 | `rows_written_per_turn` | 1.01 | 1.82 | +79.7% | +79.7% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 1000 | `resume_ms` | 20.33 ms | 27.50 ms | +35.3% | +35.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 5000 | `durable_log_bytes_per_turn` | 616 B/t | 698 B/t | +13.2% | +13.2% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 5000 | `rows_written_per_turn` | 1.01 | 1.98 | +95.9% | +95.9% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 5000 | `resume_ms` | 26.02 ms | 32.12 ms | +23.4% | +23.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 10000 | `durable_log_bytes_per_turn` | 834 B/t | 930 B/t | +11.5% | +11.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.0% | +98.0% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | H | 1000 | `rows_written_per_turn` | 1.01 | 1.96 | +94.1% | +94.1% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | H | 1000 | `resume_ms` | 15.29 ms | 26.82 ms | +75.4% | +75.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | H | 1000 | `resume_warm_ms` | 5.711 ms | 6.965 ms | +22.0% | +22.0% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | H | 10000 | `rows_written_per_turn` | 1.01 | 1.99 | +97.6% | +97.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 1 | `resume_ms` | 14.29 ms | 22.87 ms | +60.1% | +60.1% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 10 | `rows_written_per_turn` | 8.20 | 15.20 | +85.4% | +85.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 10 | `resume_ms` | 14.50 ms | 22.67 ms | +56.3% | +56.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 50 | `rows_written_per_turn` | 8.04 | 15.84 | +97.0% | +97.0% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 50 | `resume_ms` | 14.35 ms | 23.28 ms | +62.3% | +62.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 50 | `resume_warm_ms` | 3.704 ms | 4.269 ms | +15.3% | +15.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 100 | `rows_written_per_turn` | 8.02 | 15.92 | +98.5% | +98.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 100 | `resume_ms` | 14.60 ms | 23.90 ms | +63.7% | +63.7% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 100 | `resume_warm_ms` | 3.879 ms | 4.480 ms | +15.5% | +15.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 250 | `rows_written_per_turn` | 8.01 | 15.97 | +99.4% | +99.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 250 | `resume_ms` | 15.86 ms | 23.08 ms | +45.5% | +45.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 250 | `resume_warm_ms` | 4.041 ms | 4.569 ms | +13.1% | +13.1% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 1 | `resume_ms` | 9.773 ms | 17.67 ms | +80.8% | +80.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 10 | `resume_ms` | 10.47 ms | 17.49 ms | +67.2% | +67.2% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 100 | `resume_ms` | 14.99 ms | 23.39 ms | +56.0% | +56.0% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 1000 | `durable_log_bytes_per_turn` | 581 B/t | 682 B/t | +17.4% | +17.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 1000 | `rows_written_per_turn` | 1.01 | 1.97 | +94.9% | +94.9% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 1000 | `resume_ms` | 13.91 ms | 23.17 ms | +66.6% | +66.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 1000 | `resume_read_bytes` | 184.0 KB | 328.0 KB | +78.3% | +78.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 6400 | `durable_log_bytes_per_turn` | 570 B/t | 664 B/t | +16.4% | +16.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 6400 | `rows_written_per_turn` | 1.01 | 2.01 | +99.3% | +99.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 6400 | `resume_ms` | 21.98 ms | 24.52 ms | +11.5% | +11.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 6400 | `resume_warm_ms` | 1.774 ms | 3.158 ms | +78.0% | +78.0% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.5% | +98.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 1000 | `durable_log_bytes_per_turn` | 581 B/t | 649 B/t | +11.7% | +11.7% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 1000 | `rows_written_per_turn` | 1.01 | 1.82 | +79.7% | +79.7% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 1000 | `resume_ms` | 21.26 ms | 27.30 ms | +28.4% | +28.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 1000 | `resume_read_bytes` | 216.0 KB | 336.0 KB | +55.6% | +55.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 5000 | `durable_log_bytes_per_turn` | 643 B/t | 714 B/t | +11.1% | +11.1% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 5000 | `rows_written_per_turn` | 1.01 | 1.98 | +95.9% | +95.9% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 5000 | `resume_ms` | 25.61 ms | 31.56 ms | +23.2% | +23.2% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 10000 | `durable_log_bytes_per_turn` | 831 B/t | 932 B/t | +12.1% | +12.1% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.0% | +98.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 1000 | `disk_bytes_after_close` | 215.0 KB | 598.5 KB | +178.4% | +178.4% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 10000 | `disk_bytes_after_close` | 527.5 KB | 5.94 MB | +1052.6% | +1052.6% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 10 | `resume_ms` | 6.239 ms | 12.92 ms | +107.0% | +107.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 10 | `resume_read_bytes` | 396.0 KB | 1.36 MB | +252.5% | +252.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 50 | `resume_ms` | 7.148 ms | 14.54 ms | +103.5% | +103.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 50 | `resume_read_bytes` | 424.0 KB | 1.44 MB | +247.2% | +247.2% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 100 | `resume_ms` | 7.668 ms | 21.66 ms | +182.5% | +182.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 100 | `resume_read_bytes` | 492.0 KB | 1.39 MB | +189.4% | +189.4% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 250 | `resume_ms` | 7.825 ms | 16.42 ms | +109.9% | +109.9% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 250 | `resume_read_bytes` | 524.0 KB | 1.48 MB | +188.5% | +188.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 1000 | `disk_bytes_after_close` | 92.5 KB | 204.5 KB | +121.1% | +121.1% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 1000 | `resume_ms` | 4.761 ms | 5.474 ms | +15.0% | +15.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 1000 | `resume_read_bytes` | 80.0 KB | 96.0 KB | +20.0% | +20.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 6400 | `disk_bytes_after_close` | 284.5 KB | 1.32 MB | +376.8% | +376.8% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 10000 | `disk_bytes_after_close` | 409.5 KB | 2.05 MB | +413.2% | +413.2% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 1000 | `disk_bytes_after_close` | 67.0 KB | 198.0 KB | +195.5% | +195.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 1000 | `resume_read_bytes` | 68.0 KB | 116.0 KB | +70.6% | +70.6% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 5000 | `disk_bytes_after_close` | 209.0 KB | 1.00 MB | +392.1% | +392.1% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 5000 | `resume_read_bytes` | 212.0 KB | 244.0 KB | +15.1% | +15.1% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 10000 | `disk_bytes_after_close` | 386.5 KB | 2.05 MB | +442.4% | +442.4% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 10000 | `resume_read_bytes` | 388.0 KB | 812.0 KB | +109.3% | +109.3% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 1000 | `disk_bytes_after_close` | 215.0 KB | 598.5 KB | +178.4% | +178.4% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 1000 | `resume_ms` | 7.232 ms | 8.353 ms | +15.5% | +15.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 10000 | `disk_bytes_after_close` | 528.0 KB | 5.94 MB | +1051.5% | +1051.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 10 | `resume_ms` | 6.379 ms | 13.24 ms | +107.6% | +107.6% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 10 | `resume_read_bytes` | 396.0 KB | 1.36 MB | +252.5% | +252.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 50 | `resume_ms` | 7.342 ms | 15.29 ms | +108.2% | +108.2% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 50 | `resume_read_bytes` | 424.0 KB | 1.44 MB | +247.2% | +247.2% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 100 | `resume_ms` | 7.781 ms | 22.10 ms | +184.0% | +184.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 100 | `resume_read_bytes` | 492.0 KB | 1.36 MB | +183.7% | +183.7% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 250 | `resume_ms` | 8.493 ms | 16.40 ms | +93.1% | +93.1% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 250 | `resume_read_bytes` | 524.0 KB | 1.48 MB | +188.5% | +188.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1 | `resume_ms` | 1.713 ms | 2.076 ms | +21.2% | +21.2% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 10 | `resume_ms` | 1.991 ms | 2.302 ms | +15.6% | +15.6% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1000 | `disk_bytes_after_close` | 92.5 KB | 204.5 KB | +121.1% | +121.1% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1000 | `resume_ms` | 4.987 ms | 5.626 ms | +12.8% | +12.8% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1000 | `resume_read_bytes` | 80.0 KB | 96.0 KB | +20.0% | +20.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 6400 | `disk_bytes_after_close` | 284.5 KB | 1.32 MB | +376.8% | +376.8% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 10000 | `disk_bytes_after_close` | 409.5 KB | 2.05 MB | +413.2% | +413.2% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 1000 | `disk_bytes_after_close` | 67.0 KB | 198.0 KB | +195.5% | +195.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 1000 | `resume_read_bytes` | 68.0 KB | 116.0 KB | +70.6% | +70.6% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 5000 | `disk_bytes_after_close` | 209.0 KB | 1.00 MB | +392.1% | +392.1% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 5000 | `resume_read_bytes` | 212.0 KB | 244.0 KB | +15.1% | +15.1% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 10000 | `disk_bytes_after_close` | 386.5 KB | 2.05 MB | +442.4% | +442.4% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 10000 | `resume_read_bytes` | 388.0 KB | 812.0 KB | +109.3% | +109.3% > +10.0% |
| **FAIL** | `ts-do-gatelog` | T | 100 | `resume_ms` | 83.18 ms | 101.0 ms | +21.5% | +21.5% > +10.0% |
| **FAIL** | `ts-do-gatelog` | W | 10 | `resume_warm_ms` | 8.539 ms | 10.02 ms | +17.3% | +17.3% > +10.0% |
| **FAIL** | `ts-do-gatelog` | W | 1000 | `disk_bytes_after_close` | 124.0 KB | 260.0 KB | +109.7% | +109.7% > +10.0% |
| **FAIL** | `ts-do-gatelog` | W | 6400 | `disk_bytes_after_close` | 308.0 KB | 1.52 MB | +405.2% | +405.2% > +10.0% |
| **FAIL** | `ts-do-gatelog` | W | 6400 | `resume_warm_ms` | 15.32 ms | 18.21 ms | +18.9% | +18.9% > +10.0% |
| **FAIL** | `ts-do-gatelog` | W | 10000 | `disk_bytes_after_close` | 432.0 KB | 2.38 MB | +464.8% | +464.8% > +10.0% |
| **FAIL** | `ts-do-gatelog` | compact | 1000 | `disk_bytes_after_close` | 100.0 KB | 268.0 KB | +168.0% | +168.0% > +10.0% |
| **FAIL** | `ts-do-gatelog` | compact | 5000 | `disk_bytes_after_close` | 240.0 KB | 1.21 MB | +415.0% | +415.0% > +10.0% |
| **FAIL** | `ts-do-gatelog` | compact | 10000 | `disk_bytes_after_close` | 416.0 KB | 2.44 MB | +500.0% | +500.0% > +10.0% |
