## Multi-Dimensional Regression Gate: **FAIL**

- **Baseline:** `results/2026-12-07-wave12-aws-pair/w11-9cd3ce154` (CPU: AMD EPYC 7R13 48-Core Processor, DNFs: 0)
- **Candidate:** `results/2026-12-07-wave12-aws-pair/w12-head-52d03f9e9` (CPU: AMD EPYC 7R13 48-Core Processor, DNFs: 0)
- **Summary:** 510 passed, 86 regressed (>+10.0%), 0 waived, 0 skipped (schema diff), 0 hard failures (DNF / OOM / invariant).

### All Evaluated Cells

| Status | Arm | Workload | N | Metric | Baseline | Candidate | Delta | Note |
|---|---|---|---:|---|---:|---:|---:|---|
| PASS | `nc-gatelog-pg-process` | H | 1000 | `turn_ms_p50` | 1.536 ms | 1.553 ms | +1.1% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `turn_ms_mean` | 1.554 ms | 1.583 ms | +1.9% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `disk_bytes_after_close` | 840.0 KB | 816.0 KB | -2.9% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `durable_log_bytes_per_turn` | 932 B/t | 1013 B/t | +8.7% |  |
| **FAIL** | `nc-gatelog-pg-process` | H | 1000 | `rows_written_per_turn` | 1.01 | 1.96 | +94.1% | +94.1% > +10.0% |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `resume_ms` | 78.80 ms | 79.41 ms | +0.8% |  |
| **FAIL** | `nc-gatelog-pg-process` | H | 1000 | `resume_warm_ms` | 8.189 ms | 9.692 ms | +18.4% | +18.4% > +10.0% |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `resume_read_bytes` | 216.0 KB | 200.0 KB | -7.4% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `peak_mem` | 9.37 MB | 9.37 MB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `turn_ms_p50` | 1.517 ms | 1.542 ms | +1.6% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `turn_ms_mean` | 1.574 ms | 1.571 ms | -0.2% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `disk_bytes_after_close` | 8.57 MB | 8.01 MB | -6.6% |  |
| **FAIL** | `nc-gatelog-pg-process` | H | 10000 | `durable_log_bytes_per_turn` | 1018 B/t | 1.43 KB/t | +44.2% | +44.2% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | H | 10000 | `rows_written_per_turn` | 1.01 | 1.99 | +97.6% | +97.6% > +10.0% |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `resume_ms` | 137.1 ms | 119.0 ms | -13.2% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `resume_warm_ms` | 8.017 ms | 7.838 ms | -2.2% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `resume_read_bytes` | 480.0 KB | 472.0 KB | -1.7% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `peak_mem` | 9.88 MB | 10.74 MB | +8.7% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `turn_ms_p50` | 34.69 ms | 35.58 ms | +2.6% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `turn_ms_mean` | 34.69 ms | 35.58 ms | +2.6% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `disk_bytes_after_close` | 848.0 KB | 848.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `durable_log_bytes_per_turn` | 797.29 KB/t | 797.77 KB/t | +0.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `rows_written_per_turn` | 10.00 | 10.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `resume_ms` | 66.36 ms | 66.96 ms | +0.9% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `resume_warm_ms` | 5.525 ms | 5.449 ms | -1.4% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `resume_read_bytes` | 464.0 KB | 464.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `peak_mem` | 10.68 MB | 10.76 MB | +0.8% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `turn_ms_p50` | 34.72 ms | 34.99 ms | +0.8% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `turn_ms_mean` | 39.93 ms | 40.32 ms | +1.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `disk_bytes_after_close` | 3.75 MB | 3.87 MB | +3.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `durable_log_bytes_per_turn` | 382.66 KB/t | 394.74 KB/t | +3.2% |  |
| **FAIL** | `nc-gatelog-pg-process` | T | 10 | `rows_written_per_turn` | 8.20 | 15.20 | +85.4% | +85.4% > +10.0% |
| PASS | `nc-gatelog-pg-process` | T | 10 | `resume_ms` | 67.64 ms | 53.52 ms | -20.9% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `resume_warm_ms` | 5.445 ms | 5.704 ms | +4.8% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `resume_read_bytes` | 480.0 KB | 464.0 KB | -3.3% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `peak_mem` | 20.60 MB | 20.43 MB | -0.9% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `turn_ms_p50` | 34.81 ms | 34.79 ms | -0.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `turn_ms_mean` | 40.15 ms | 40.05 ms | -0.3% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `disk_bytes_after_close` | 16.11 MB | 16.14 MB | +0.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `durable_log_bytes_per_turn` | 563.63 KB/t | 359.43 KB/t | -36.2% |  |
| **FAIL** | `nc-gatelog-pg-process` | T | 50 | `rows_written_per_turn` | 8.04 | 15.84 | +97.0% | +97.0% > +10.0% |
| PASS | `nc-gatelog-pg-process` | T | 50 | `resume_ms` | 69.84 ms | 50.72 ms | -27.4% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `resume_warm_ms` | 5.499 ms | 5.818 ms | +5.8% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `resume_read_bytes` | 496.0 KB | 528.0 KB | +6.5% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `peak_mem` | 25.67 MB | 25.30 MB | -1.4% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `turn_ms_p50` | 34.96 ms | 35.15 ms | +0.5% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `turn_ms_mean` | 40.18 ms | 40.15 ms | -0.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `disk_bytes_after_close` | 31.60 MB | 31.52 MB | -0.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `durable_log_bytes_per_turn` | 333.23 KB/t | 358.02 KB/t | +7.4% |  |
| **FAIL** | `nc-gatelog-pg-process` | T | 100 | `rows_written_per_turn` | 8.02 | 15.92 | +98.5% | +98.5% > +10.0% |
| PASS | `nc-gatelog-pg-process` | T | 100 | `resume_ms` | 66.19 ms | 56.98 ms | -13.9% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `resume_warm_ms` | 5.793 ms | 6.074 ms | +4.9% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `resume_read_bytes` | 512.0 KB | 504.0 KB | -1.6% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `peak_mem` | 25.28 MB | 25.47 MB | +0.8% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `turn_ms_p50` | 34.89 ms | 35.13 ms | +0.7% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `turn_ms_mean` | 39.99 ms | 40.08 ms | +0.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `disk_bytes_after_close` | 78.55 MB | 63.14 MB | -19.6% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `durable_log_bytes_per_turn` | 327.86 KB/t | 344.86 KB/t | +5.2% |  |
| **FAIL** | `nc-gatelog-pg-process` | T | 250 | `rows_written_per_turn` | 8.01 | 15.97 | +99.4% | +99.4% > +10.0% |
| PASS | `nc-gatelog-pg-process` | T | 250 | `resume_ms` | 59.41 ms | 63.20 ms | +6.4% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `resume_warm_ms` | 6.017 ms | 6.226 ms | +3.5% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `resume_read_bytes` | 544.0 KB | 536.0 KB | -1.5% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `peak_mem` | 26.65 MB | 25.97 MB | -2.5% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `turn_ms_p50` | 3.902 ms | 3.934 ms | +0.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `turn_ms_mean` | 3.902 ms | 3.934 ms | +0.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `durable_log_bytes_per_turn` | 206.10 KB/t | 207.87 KB/t | +0.9% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `rows_written_per_turn` | 4.00 | 4.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `resume_ms` | 58.16 ms | 59.23 ms | +1.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `resume_warm_ms` | 1.018 ms | 1.016 ms | -0.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `peak_mem` | 7.90 MB | 8.00 MB | +1.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `turn_ms_p50` | 1.043 ms | 1.050 ms | +0.7% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `turn_ms_mean` | 1.333 ms | 1.338 ms | +0.4% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `durable_log_bytes_per_turn` | 20.92 KB/t | 21.10 KB/t | +0.9% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `rows_written_per_turn` | 1.30 | 1.30 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `resume_ms` | 58.97 ms | 58.49 ms | -0.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `resume_warm_ms` | 1.340 ms | 1.437 ms | +7.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `peak_mem` | 8.07 MB | 8.14 MB | +0.9% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `turn_ms_p50` | 0.946 ms | 0.970 ms | +2.5% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `turn_ms_mean` | 0.992 ms | 1.019 ms | +2.7% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `disk_bytes_after_close` | 208.0 KB | 208.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `durable_log_bytes_per_turn` | 2.38 KB/t | 2.59 KB/t | +8.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `rows_written_per_turn` | 1.03 | 1.03 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `resume_ms` | 71.52 ms | 58.49 ms | -18.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `resume_warm_ms` | 1.612 ms | 1.564 ms | -3.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `resume_read_bytes` | 136.0 KB | 136.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `peak_mem` | 8.96 MB | 9.09 MB | +1.4% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `turn_ms_p50` | 1.012 ms | 1.010 ms | -0.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `turn_ms_mean` | 1.048 ms | 1.047 ms | -0.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `disk_bytes_after_close` | 488.0 KB | 464.0 KB | -4.9% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `durable_log_bytes_per_turn` | 605 B/t | 661 B/t | +9.3% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 1000 | `rows_written_per_turn` | 1.01 | 1.97 | +94.9% | +94.9% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `resume_ms` | 73.06 ms | 52.06 ms | -28.7% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `resume_warm_ms` | 1.770 ms | 1.652 ms | -6.7% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `resume_read_bytes` | 184.0 KB | 176.0 KB | -4.3% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `peak_mem` | 9.27 MB | 9.47 MB | +2.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `turn_ms_p50` | 1.011 ms | 1.022 ms | +1.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `turn_ms_mean` | 1.058 ms | 1.057 ms | -0.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `disk_bytes_after_close` | 2.75 MB | 2.62 MB | -4.5% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 6400 | `durable_log_bytes_per_turn` | 573 B/t | 658 B/t | +14.8% | +14.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 6400 | `rows_written_per_turn` | 1.01 | 2.01 | +99.3% | +99.3% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `resume_ms` | 86.63 ms | 61.83 ms | -28.6% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `resume_warm_ms` | 2.493 ms | 2.260 ms | -9.3% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `resume_read_bytes` | 296.0 KB | 272.0 KB | -8.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `peak_mem` | 9.64 MB | 9.69 MB | +0.5% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `turn_ms_p50` | 1.018 ms | 1.019 ms | +0.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `turn_ms_mean` | 1.079 ms | 1.061 ms | -1.7% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `disk_bytes_after_close` | 5.12 MB | 4.96 MB | -3.1% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 10000 | `durable_log_bytes_per_turn` | 663 B/t | 752 B/t | +13.3% | +13.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.5% | +98.5% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `resume_ms` | 110.1 ms | 87.95 ms | -20.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `resume_warm_ms` | 4.168 ms | 3.373 ms | -19.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `resume_read_bytes` | 376.0 KB | 360.0 KB | -4.3% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `peak_mem` | 9.80 MB | 9.66 MB | -1.5% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `turn_ms_p50` | 0.966 ms | 0.982 ms | +1.7% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `turn_ms_mean` | 0.991 ms | 1.004 ms | +1.3% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `disk_bytes_after_close` | 488.0 KB | 472.0 KB | -3.3% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 1000 | `durable_log_bytes_per_turn` | 582 B/t | 649 B/t | +11.5% | +11.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 1000 | `rows_written_per_turn` | 1.01 | 1.82 | +79.7% | +79.7% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `resume_ms` | 84.25 ms | 84.79 ms | +0.6% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `resume_warm_ms` | 5.424 ms | 5.149 ms | -5.1% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 1000 | `resume_read_bytes` | 216.0 KB | 336.0 KB | +55.6% | +55.6% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `peak_mem` | 9.42 MB | 9.44 MB | +0.2% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `turn_ms_p50` | 0.965 ms | 0.980 ms | +1.6% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `turn_ms_mean` | 0.991 ms | 1.002 ms | +1.1% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `disk_bytes_after_close` | 2.38 MB | 1.66 MB | -30.3% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 5000 | `durable_log_bytes_per_turn` | 616 B/t | 708 B/t | +14.8% | +14.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 5000 | `rows_written_per_turn` | 1.01 | 1.98 | +95.9% | +95.9% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `resume_ms` | 94.11 ms | 89.47 ms | -4.9% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `resume_warm_ms` | 6.193 ms | 5.339 ms | -13.8% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `resume_read_bytes` | 304.0 KB | 288.0 KB | -5.3% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `peak_mem` | 9.65 MB | 9.73 MB | +0.8% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `turn_ms_p50` | 0.981 ms | 0.994 ms | +1.3% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `turn_ms_mean` | 1.000 ms | 1.007 ms | +0.7% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `disk_bytes_after_close` | 6.72 MB | 6.31 MB | -6.0% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 10000 | `durable_log_bytes_per_turn` | 833 B/t | 931 B/t | +11.7% | +11.7% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.0% | +98.0% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `resume_ms` | 116.0 ms | 94.89 ms | -18.2% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `resume_warm_ms` | 7.236 ms | 6.090 ms | -15.8% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `resume_read_bytes` | 392.0 KB | 392.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `peak_mem` | 9.95 MB | 9.91 MB | -0.4% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `turn_ms_p50` | 2.523 ms | 2.518 ms | -0.2% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `turn_ms_mean` | 2.555 ms | 2.558 ms | +0.1% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `disk_bytes_after_close` | 840.0 KB | 816.0 KB | -2.9% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `durable_log_bytes_per_turn` | 932 B/t | 1013 B/t | +8.7% |  |
| **FAIL** | `nc-gatelog-pg-strict` | H | 1000 | `rows_written_per_turn` | 1.01 | 1.96 | +94.1% | +94.1% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `resume_ms` | 76.02 ms | 79.75 ms | +4.9% |  |
| **FAIL** | `nc-gatelog-pg-strict` | H | 1000 | `resume_warm_ms` | 8.216 ms | 9.633 ms | +17.2% | +17.2% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `resume_read_bytes` | 216.0 KB | 200.0 KB | -7.4% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `peak_mem` | 9.37 MB | 9.38 MB | +0.2% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `turn_ms_p50` | 2.502 ms | 2.529 ms | +1.1% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `turn_ms_mean` | 2.569 ms | 2.570 ms | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `disk_bytes_after_close` | 8.58 MB | 8.01 MB | -6.6% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `durable_log_bytes_per_turn` | 1.70 KB/t | 1.44 KB/t | -15.3% |  |
| **FAIL** | `nc-gatelog-pg-strict` | H | 10000 | `rows_written_per_turn` | 1.01 | 1.99 | +97.6% | +97.6% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `resume_ms` | 140.0 ms | 120.2 ms | -14.1% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `resume_warm_ms` | 8.214 ms | 7.260 ms | -11.6% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `resume_read_bytes` | 480.0 KB | 472.0 KB | -1.7% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `peak_mem` | 10.63 MB | 10.68 MB | +0.4% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `turn_ms_p50` | 37.67 ms | 40.23 ms | +6.8% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `turn_ms_mean` | 37.67 ms | 40.23 ms | +6.8% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `disk_bytes_after_close` | 848.0 KB | 848.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `durable_log_bytes_per_turn` | 829.91 KB/t | 797.73 KB/t | -3.9% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `rows_written_per_turn` | 10.00 | 10.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `resume_ms` | 66.34 ms | 68.11 ms | +2.7% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `resume_warm_ms` | 5.447 ms | 5.504 ms | +1.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `resume_read_bytes` | 464.0 KB | 464.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `peak_mem` | 10.83 MB | 10.76 MB | -0.6% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `turn_ms_p50` | 39.05 ms | 40.61 ms | +4.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `turn_ms_mean` | 43.98 ms | 46.02 ms | +4.7% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `disk_bytes_after_close` | 3.75 MB | 3.87 MB | +3.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `durable_log_bytes_per_turn` | 382.65 KB/t | 394.73 KB/t | +3.2% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 10 | `rows_written_per_turn` | 8.20 | 15.20 | +85.4% | +85.4% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `resume_ms` | 67.24 ms | 69.05 ms | +2.7% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `resume_warm_ms` | 5.422 ms | 5.659 ms | +4.4% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `resume_read_bytes` | 480.0 KB | 464.0 KB | -3.3% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `peak_mem` | 20.87 MB | 20.21 MB | -3.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `turn_ms_p50` | 41.29 ms | 41.45 ms | +0.4% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `turn_ms_mean` | 46.63 ms | 46.69 ms | +0.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `disk_bytes_after_close` | 16.11 MB | 16.14 MB | +0.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `durable_log_bytes_per_turn` | 392.98 KB/t | 351.73 KB/t | -10.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 50 | `rows_written_per_turn` | 8.04 | 15.84 | +97.0% | +97.0% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `resume_ms` | 69.60 ms | 54.85 ms | -21.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `resume_warm_ms` | 5.606 ms | 5.904 ms | +5.3% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `resume_read_bytes` | 496.0 KB | 544.0 KB | +9.7% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `peak_mem` | 24.37 MB | 25.86 MB | +6.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `turn_ms_p50` | 38.45 ms | 39.54 ms | +2.8% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `turn_ms_mean` | 43.76 ms | 44.72 ms | +2.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `disk_bytes_after_close` | 31.59 MB | 31.52 MB | -0.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `durable_log_bytes_per_turn` | 331.98 KB/t | 346.59 KB/t | +4.4% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 100 | `rows_written_per_turn` | 8.02 | 15.92 | +98.5% | +98.5% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `resume_ms` | 65.00 ms | 60.25 ms | -7.3% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `resume_warm_ms` | 5.734 ms | 6.287 ms | +9.6% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `resume_read_bytes` | 512.0 KB | 504.0 KB | -1.6% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `peak_mem` | 24.43 MB | 26.20 MB | +7.3% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `turn_ms_p50` | 40.70 ms | 38.88 ms | -4.5% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `turn_ms_mean` | 45.34 ms | 44.16 ms | -2.6% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `disk_bytes_after_close` | 78.56 MB | 69.27 MB | -11.8% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `durable_log_bytes_per_turn` | 328.75 KB/t | 344.84 KB/t | +4.9% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 250 | `rows_written_per_turn` | 8.01 | 15.97 | +99.4% | +99.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | T | 250 | `resume_ms` | 57.24 ms | 67.39 ms | +17.7% | +17.7% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `resume_warm_ms` | 5.945 ms | 6.153 ms | +3.5% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `resume_read_bytes` | 544.0 KB | 536.0 KB | -1.5% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `peak_mem` | 24.73 MB | 24.53 MB | -0.8% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `turn_ms_p50` | 4.731 ms | 4.973 ms | +5.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `turn_ms_mean` | 4.731 ms | 4.973 ms | +5.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `durable_log_bytes_per_turn` | 206.07 KB/t | 207.88 KB/t | +0.9% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `rows_written_per_turn` | 4.00 | 4.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `resume_ms` | 58.80 ms | 58.08 ms | -1.2% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `resume_warm_ms` | 1.059 ms | 1.088 ms | +2.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `peak_mem` | 7.86 MB | 7.96 MB | +1.2% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `turn_ms_p50` | 2.085 ms | 1.696 ms | -18.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `turn_ms_mean` | 2.358 ms | 1.989 ms | -15.6% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `durable_log_bytes_per_turn` | 20.92 KB/t | 21.10 KB/t | +0.9% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `rows_written_per_turn` | 1.30 | 1.30 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `resume_ms` | 59.24 ms | 59.54 ms | +0.5% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `resume_warm_ms` | 1.387 ms | 1.425 ms | +2.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `peak_mem` | 8.12 MB | 8.23 MB | +1.4% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `turn_ms_p50` | 1.829 ms | 1.561 ms | -14.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `turn_ms_mean` | 1.837 ms | 1.612 ms | -12.2% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `disk_bytes_after_close` | 208.0 KB | 208.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `durable_log_bytes_per_turn` | 2.58 KB/t | 2.38 KB/t | -7.8% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `rows_written_per_turn` | 1.03 | 1.03 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `resume_ms` | 71.17 ms | 60.73 ms | -14.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `resume_warm_ms` | 1.643 ms | 1.582 ms | -3.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `resume_read_bytes` | 136.0 KB | 136.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `peak_mem` | 8.86 MB | 8.98 MB | +1.5% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `turn_ms_p50` | 1.994 ms | 1.912 ms | -4.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `turn_ms_mean` | 2.027 ms | 1.861 ms | -8.2% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `disk_bytes_after_close` | 480.0 KB | 464.0 KB | -3.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `durable_log_bytes_per_turn` | 603 B/t | 661 B/t | +9.7% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 1000 | `rows_written_per_turn` | 1.01 | 1.97 | +94.9% | +94.9% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `resume_ms` | 69.49 ms | 52.78 ms | -24.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `resume_warm_ms` | 1.749 ms | 1.647 ms | -5.8% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 1000 | `resume_read_bytes` | 176.0 KB | 328.0 KB | +86.4% | +86.4% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `peak_mem` | 9.27 MB | 9.38 MB | +1.2% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `turn_ms_p50` | 2.003 ms | 2.000 ms | -0.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `turn_ms_mean` | 2.049 ms | 2.039 ms | -0.5% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `disk_bytes_after_close` | 2.75 MB | 2.63 MB | -4.3% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 6400 | `durable_log_bytes_per_turn` | 603 B/t | 680 B/t | +12.8% | +12.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 6400 | `rows_written_per_turn` | 1.01 | 2.01 | +99.3% | +99.3% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `resume_ms` | 87.05 ms | 58.20 ms | -33.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `resume_warm_ms` | 2.507 ms | 2.257 ms | -10.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `resume_read_bytes` | 296.0 KB | 272.0 KB | -8.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `peak_mem` | 9.64 MB | 9.70 MB | +0.6% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `turn_ms_p50` | 1.989 ms | 2.003 ms | +0.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `turn_ms_mean` | 2.044 ms | 2.051 ms | +0.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `disk_bytes_after_close` | 5.12 MB | 4.96 MB | -3.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `durable_log_bytes_per_turn` | 1.06 KB/t | 754 B/t | -30.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.5% | +98.5% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `resume_ms` | 109.4 ms | 88.45 ms | -19.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `resume_warm_ms` | 4.136 ms | 3.347 ms | -19.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `resume_read_bytes` | 376.0 KB | 376.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `peak_mem` | 9.75 MB | 9.67 MB | -0.8% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `turn_ms_p50` | 1.940 ms | 1.951 ms | +0.6% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `turn_ms_mean` | 1.956 ms | 1.973 ms | +0.9% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `disk_bytes_after_close` | 488.0 KB | 472.0 KB | -3.3% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `durable_log_bytes_per_turn` | 742 B/t | 649 B/t | -12.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 1000 | `rows_written_per_turn` | 1.01 | 1.82 | +79.7% | +79.7% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `resume_ms` | 80.51 ms | 84.75 ms | +5.3% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `resume_warm_ms` | 4.783 ms | 4.909 ms | +2.6% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 1000 | `resume_read_bytes` | 208.0 KB | 336.0 KB | +61.5% | +61.5% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `peak_mem` | 9.43 MB | 9.55 MB | +1.3% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `turn_ms_p50` | 1.956 ms | 1.968 ms | +0.6% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `turn_ms_mean` | 1.968 ms | 1.986 ms | +0.9% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `disk_bytes_after_close` | 2.37 MB | 2.00 MB | -15.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 5000 | `durable_log_bytes_per_turn` | 620 B/t | 708 B/t | +14.0% | +14.0% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 5000 | `rows_written_per_turn` | 1.01 | 1.98 | +95.9% | +95.9% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `resume_ms` | 94.97 ms | 90.49 ms | -4.7% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `resume_warm_ms` | 6.042 ms | 5.286 ms | -12.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 5000 | `resume_read_bytes` | 304.0 KB | 592.0 KB | +94.7% | +94.7% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `peak_mem` | 9.64 MB | 9.75 MB | +1.2% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `turn_ms_p50` | 1.965 ms | 1.969 ms | +0.2% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `turn_ms_mean` | 1.986 ms | 1.981 ms | -0.3% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `disk_bytes_after_close` | 6.72 MB | 6.31 MB | -6.0% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 10000 | `durable_log_bytes_per_turn` | 896 B/t | 1.03 KB/t | +18.2% | +18.2% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.0% | +98.0% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `resume_ms` | 113.7 ms | 94.95 ms | -16.5% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `resume_warm_ms` | 7.612 ms | 6.172 ms | -18.9% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `resume_read_bytes` | 392.0 KB | 392.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `peak_mem` | 9.95 MB | 9.84 MB | -1.1% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `turn_ms_mean` | 1271.6 ms | 1271.3 ms | -0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `disk_bytes_after_close` | 75.0 KB | 75.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `durable_log_bytes_per_turn` | 118.40 KB/t | 118.40 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `rows_written_per_turn` | 3.40 | 3.40 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `peak_mem` | 18.15 MB | 18.25 MB | +0.6% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `turn_ms_mean` | 16.43 ms | 15.74 ms | -4.2% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `disk_bytes_after_close` | 124.5 KB | 125.0 KB | +0.4% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `durable_log_bytes_per_turn` | 132.00 KB/t | 132.40 KB/t | +0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `rows_written_per_turn` | 5.80 | 5.00 | -13.8% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `peak_mem` | 33.85 MB | 33.95 MB | +0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `turn_ms_p50` | 1.496 ms | 1.488 ms | -0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `turn_ms_mean` | 1.517 ms | 1.509 ms | -0.5% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 1000 | `disk_bytes_after_close` | 214.5 KB | 588.0 KB | +174.1% | +174.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `durable_log_bytes_per_turn` | 2.42 KB/t | 2.46 KB/t | +1.5% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `rows_written_per_turn` | 1.96 | 1.01 | -48.3% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `resume_ms` | 18.65 ms | 16.21 ms | -13.1% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `resume_warm_ms` | 7.923 ms | 7.805 ms | -1.5% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `resume_read_bytes` | 192.0 KB | 140.0 KB | -27.1% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `peak_mem` | 10.45 MB | 10.53 MB | +0.8% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `turn_ms_p50` | 1.475 ms | 1.496 ms | +1.4% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `turn_ms_mean` | 1.540 ms | 1.532 ms | -0.5% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 10000 | `disk_bytes_after_close` | 528.0 KB | 5.76 MB | +1017.9% | +1017.9% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `durable_log_bytes_per_turn` | 3.06 KB/t | 3.11 KB/t | +1.5% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `rows_written_per_turn` | 1.99 | 1.01 | -49.2% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `resume_ms` | 90.29 ms | 51.08 ms | -43.4% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `resume_warm_ms` | 8.076 ms | 7.101 ms | -12.1% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `resume_read_bytes` | 516.0 KB | 380.0 KB | -26.4% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `peak_mem` | 13.60 MB | 12.12 MB | -10.9% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `turn_ms_p50` | 32.12 ms | 31.70 ms | -1.3% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `turn_ms_mean` | 32.12 ms | 31.70 ms | -1.3% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `disk_bytes_after_close` | 559.0 KB | 559.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `durable_log_bytes_per_turn` | 2100.00 KB/t | 2100.00 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `rows_written_per_turn` | 6.00 | 6.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `resume_ms` | 11.34 ms | 11.83 ms | +4.3% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `resume_warm_ms` | 5.584 ms | 5.569 ms | -0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `resume_read_bytes` | 368.0 KB | 368.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `peak_mem` | 10.95 MB | 10.93 MB | -0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `turn_ms_p50` | 35.72 ms | 35.49 ms | -0.6% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `turn_ms_mean` | 41.05 ms | 40.49 ms | -1.4% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `disk_bytes_after_close` | 1.42 MB | 1.42 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `durable_log_bytes_per_turn` | 481.60 KB/t | 482.00 KB/t | +0.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `rows_written_per_turn` | 8.60 | 8.60 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 10 | `resume_ms` | 11.72 ms | 15.74 ms | +34.2% | +34.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `resume_warm_ms` | 5.488 ms | 5.477 ms | -0.2% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 10 | `resume_read_bytes` | 396.0 KB | 444.0 KB | +12.1% | +12.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `peak_mem` | 19.91 MB | 21.77 MB | +9.4% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `turn_ms_p50` | 35.86 ms | 35.37 ms | -1.4% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `turn_ms_mean` | 41.44 ms | 41.03 ms | -1.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `disk_bytes_after_close` | 1.43 MB | 1.44 MB | +0.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `durable_log_bytes_per_turn` | 97.68 KB/t | 97.68 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `rows_written_per_turn` | 8.92 | 8.92 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 50 | `resume_ms` | 15.96 ms | 20.52 ms | +28.6% | +28.6% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `resume_warm_ms` | 5.678 ms | 5.574 ms | -1.8% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 50 | `resume_read_bytes` | 420.0 KB | 524.0 KB | +24.8% | +24.8% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `peak_mem` | 28.10 MB | 24.84 MB | -11.6% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `turn_ms_p50` | 35.82 ms | 35.46 ms | -1.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `turn_ms_mean` | 41.53 ms | 41.27 ms | -0.6% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `disk_bytes_after_close` | 1.44 MB | 1.44 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `durable_log_bytes_per_turn` | 49.76 KB/t | 49.76 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `rows_written_per_turn` | 8.96 | 8.96 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 100 | `resume_ms` | 26.18 ms | 32.12 ms | +22.7% | +22.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `resume_warm_ms` | 5.919 ms | 5.838 ms | -1.4% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 100 | `resume_read_bytes` | 480.0 KB | 572.0 KB | +19.2% | +19.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `peak_mem` | 29.20 MB | 28.61 MB | -2.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `turn_ms_p50` | 35.84 ms | 35.77 ms | -0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `turn_ms_mean` | 41.80 ms | 41.58 ms | -0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `disk_bytes_after_close` | 1.47 MB | 1.48 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `durable_log_bytes_per_turn` | 20.16 KB/t | 20.16 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `rows_written_per_turn` | 8.98 | 8.98 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 250 | `resume_ms` | 15.29 ms | 28.08 ms | +83.6% | +83.6% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `resume_warm_ms` | 6.233 ms | 6.183 ms | -0.8% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 250 | `resume_read_bytes` | 460.0 KB | 720.0 KB | +56.5% | +56.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `peak_mem` | 29.69 MB | 30.08 MB | +1.3% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `turn_ms_p50` | 1.898 ms | 1.897 ms | -0.1% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `turn_ms_mean` | 1.898 ms | 1.897 ms | -0.1% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `disk_bytes_after_close` | 5.0 KB | 5.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `durable_log_bytes_per_turn` | 13.39 KB/t | 13.39 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `rows_written_per_turn` | 3.00 | 3.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `resume_ms` | 2.854 ms | 2.948 ms | +3.3% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `resume_warm_ms` | 0.732 ms | 0.728 ms | -0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `peak_mem` | 8.64 MB | 8.70 MB | +0.7% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `turn_ms_p50` | 0.885 ms | 0.894 ms | +1.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `turn_ms_mean` | 0.978 ms | 0.972 ms | -0.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `disk_bytes_after_close` | 6.5 KB | 6.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `durable_log_bytes_per_turn` | 2.22 KB/t | 2.22 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `rows_written_per_turn` | 1.20 | 1.20 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `resume_ms` | 3.604 ms | 3.616 ms | +0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `resume_warm_ms` | 0.957 ms | 0.953 ms | -0.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `peak_mem` | 9.06 MB | 9.23 MB | +1.9% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `turn_ms_p50` | 0.897 ms | 0.910 ms | +1.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `turn_ms_mean` | 0.924 ms | 0.931 ms | +0.8% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `disk_bytes_after_close` | 21.5 KB | 21.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `durable_log_bytes_per_turn` | 1.16 KB/t | 1.16 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `rows_written_per_turn` | 1.02 | 1.02 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `resume_ms` | 10.46 ms | 10.32 ms | -1.3% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `resume_warm_ms` | 1.380 ms | 1.328 ms | -3.8% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `resume_read_bytes` | 24.0 KB | 24.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `peak_mem` | 9.72 MB | 9.95 MB | +2.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `turn_ms_p50` | 0.952 ms | 0.956 ms | +0.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `turn_ms_mean` | 0.985 ms | 0.985 ms | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 1000 | `disk_bytes_after_close` | 92.5 KB | 204.5 KB | +121.1% | +121.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `durable_log_bytes_per_turn` | 1.26 KB/t | 1.22 KB/t | -3.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `rows_written_per_turn` | 1.96 | 1.01 | -48.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `resume_ms` | 10.48 ms | 11.12 ms | +6.1% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `resume_warm_ms` | 1.400 ms | 1.389 ms | -0.8% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 1000 | `resume_read_bytes` | 80.0 KB | 100.0 KB | +25.0% | +25.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `peak_mem` | 10.39 MB | 10.56 MB | +1.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `turn_ms_p50` | 0.958 ms | 0.959 ms | +0.1% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `turn_ms_mean` | 1.004 ms | 0.998 ms | -0.6% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 6400 | `disk_bytes_after_close` | 284.5 KB | 1.32 MB | +376.8% | +376.8% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `durable_log_bytes_per_turn` | 1.53 KB/t | 1.55 KB/t | +1.5% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `rows_written_per_turn` | 2.00 | 1.01 | -49.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `resume_ms` | 26.08 ms | 24.02 ms | -7.9% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `resume_warm_ms` | 2.607 ms | 2.103 ms | -19.3% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `resume_read_bytes` | 288.0 KB | 236.0 KB | -18.1% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `peak_mem` | 10.66 MB | 10.87 MB | +1.9% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `turn_ms_p50` | 0.956 ms | 0.965 ms | +0.9% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `turn_ms_mean` | 1.022 ms | 1.008 ms | -1.4% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 10000 | `disk_bytes_after_close` | 409.5 KB | 2.05 MB | +413.2% | +413.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `durable_log_bytes_per_turn` | 1.67 KB/t | 1.73 KB/t | +3.8% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `rows_written_per_turn` | 2.00 | 1.01 | -49.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `resume_ms` | 63.56 ms | 46.16 ms | -27.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `resume_warm_ms` | 4.182 ms | 3.571 ms | -14.6% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 10000 | `resume_read_bytes` | 404.0 KB | 500.0 KB | +23.8% | +23.8% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `peak_mem` | 12.08 MB | 10.82 MB | -10.4% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `turn_ms_p50` | 0.912 ms | 0.924 ms | +1.3% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `turn_ms_mean` | 0.933 ms | 0.940 ms | +0.8% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 1000 | `disk_bytes_after_close` | 67.0 KB | 198.0 KB | +195.5% | +195.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `durable_log_bytes_per_turn` | 1.24 KB/t | 1.22 KB/t | -1.1% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `rows_written_per_turn` | 1.81 | 1.01 | -44.1% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 1000 | `resume_ms` | 20.44 ms | 23.76 ms | +16.3% | +16.3% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `resume_warm_ms` | 4.288 ms | 4.399 ms | +2.6% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 1000 | `resume_read_bytes` | 68.0 KB | 136.0 KB | +100.0% | +100.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `peak_mem` | 10.54 MB | 10.70 MB | +1.5% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `turn_ms_p50` | 0.913 ms | 0.927 ms | +1.5% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `turn_ms_mean` | 0.935 ms | 0.945 ms | +1.1% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 5000 | `disk_bytes_after_close` | 209.0 KB | 1.00 MB | +392.1% | +392.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `durable_log_bytes_per_turn` | 1.52 KB/t | 1.58 KB/t | +4.4% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `rows_written_per_turn` | 1.97 | 1.01 | -48.6% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `resume_ms` | 34.98 ms | 36.31 ms | +3.8% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `resume_warm_ms` | 5.142 ms | 4.608 ms | -10.4% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 5000 | `resume_read_bytes` | 208.0 KB | 244.0 KB | +17.3% | +17.3% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `peak_mem` | 10.79 MB | 10.90 MB | +1.0% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `turn_ms_p50` | 0.914 ms | 0.925 ms | +1.2% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `turn_ms_mean` | 0.941 ms | 0.944 ms | +0.3% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 10000 | `disk_bytes_after_close` | 386.5 KB | 2.05 MB | +442.4% | +442.4% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `durable_log_bytes_per_turn` | 1.84 KB/t | 1.94 KB/t | +5.3% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `rows_written_per_turn` | 1.99 | 1.01 | -49.1% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `resume_ms` | 53.72 ms | 58.12 ms | +8.2% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `resume_warm_ms` | 7.065 ms | 6.092 ms | -13.8% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 10000 | `resume_read_bytes` | 388.0 KB | 840.0 KB | +116.5% | +116.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `peak_mem` | 11.25 MB | 11.21 MB | -0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `turn_ms_mean` | 1282.1 ms | 1281.1 ms | -0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `disk_bytes_after_close` | 75.0 KB | 75.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `durable_log_bytes_per_turn` | 131.20 KB/t | 131.20 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `rows_written_per_turn` | 3.40 | 3.40 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `peak_mem` | 18.16 MB | 18.35 MB | +1.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `turn_ms_mean` | 25.69 ms | 23.20 ms | -9.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `disk_bytes_after_close` | 124.5 KB | 125.0 KB | +0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `durable_log_bytes_per_turn` | 144.80 KB/t | 145.20 KB/t | +0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `rows_written_per_turn` | 5.80 | 5.00 | -13.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `peak_mem` | 33.91 MB | 34.06 MB | +0.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `turn_ms_p50` | 4.401 ms | 4.336 ms | -1.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `turn_ms_mean` | 4.427 ms | 4.407 ms | -0.5% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 1000 | `disk_bytes_after_close` | 214.5 KB | 587.5 KB | +173.9% | +173.9% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `durable_log_bytes_per_turn` | 2.42 KB/t | 2.46 KB/t | +1.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `rows_written_per_turn` | 1.96 | 1.01 | -48.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `resume_ms` | 17.27 ms | 16.88 ms | -2.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `resume_warm_ms` | 7.894 ms | 7.823 ms | -0.9% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 1000 | `resume_read_bytes` | 116.0 KB | 144.0 KB | +24.1% | +24.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `peak_mem` | 10.44 MB | 10.53 MB | +0.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `turn_ms_p50` | 2.447 ms | 2.454 ms | +0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `turn_ms_mean` | 2.698 ms | 2.713 ms | +0.6% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 10000 | `disk_bytes_after_close` | 528.0 KB | 5.77 MB | +1018.3% | +1018.3% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `durable_log_bytes_per_turn` | 3.06 KB/t | 3.11 KB/t | +1.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `rows_written_per_turn` | 1.99 | 1.01 | -49.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `resume_ms` | 88.78 ms | 50.59 ms | -43.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `resume_warm_ms` | 8.304 ms | 7.491 ms | -9.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `resume_read_bytes` | 524.0 KB | 384.0 KB | -26.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `peak_mem` | 13.76 MB | 10.88 MB | -20.9% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `turn_ms_p50` | 43.67 ms | 43.21 ms | -1.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `turn_ms_mean` | 43.67 ms | 43.21 ms | -1.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `disk_bytes_after_close` | 559.0 KB | 559.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `durable_log_bytes_per_turn` | 2120.00 KB/t | 2120.00 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `rows_written_per_turn` | 6.00 | 6.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `resume_ms` | 11.41 ms | 11.45 ms | +0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `resume_warm_ms` | 5.760 ms | 5.630 ms | -2.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `resume_read_bytes` | 368.0 KB | 368.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `peak_mem` | 10.93 MB | 11.07 MB | +1.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `turn_ms_p50` | 49.52 ms | 49.71 ms | +0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `turn_ms_mean` | 53.63 ms | 53.79 ms | +0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `disk_bytes_after_close` | 1.42 MB | 1.42 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `durable_log_bytes_per_turn` | 680.00 KB/t | 680.80 KB/t | +0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `rows_written_per_turn` | 8.60 | 8.60 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 10 | `resume_ms` | 12.01 ms | 15.62 ms | +30.1% | +30.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `resume_warm_ms` | 5.726 ms | 5.480 ms | -4.3% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 10 | `resume_read_bytes` | 396.0 KB | 444.0 KB | +12.1% | +12.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `peak_mem` | 22.75 MB | 22.21 MB | -2.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `turn_ms_p50` | 42.80 ms | 42.48 ms | -0.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `turn_ms_mean` | 49.71 ms | 48.70 ms | -2.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `disk_bytes_after_close` | 1.44 MB | 1.44 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `durable_log_bytes_per_turn` | 523.60 KB/t | 523.52 KB/t | -0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `rows_written_per_turn` | 8.92 | 8.92 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 50 | `resume_ms` | 16.58 ms | 20.65 ms | +24.5% | +24.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `resume_warm_ms` | 5.649 ms | 5.524 ms | -2.2% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 50 | `resume_read_bytes` | 420.0 KB | 524.0 KB | +24.8% | +24.8% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `peak_mem` | 29.67 MB | 26.36 MB | -11.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `turn_ms_p50` | 42.58 ms | 42.00 ms | -1.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `turn_ms_mean` | 49.55 ms | 48.67 ms | -1.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `disk_bytes_after_close` | 1.44 MB | 1.44 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `durable_log_bytes_per_turn` | 503.00 KB/t | 502.92 KB/t | -0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `rows_written_per_turn` | 8.96 | 8.96 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 100 | `resume_ms` | 25.68 ms | 34.95 ms | +36.1% | +36.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `resume_warm_ms` | 5.913 ms | 5.980 ms | +1.1% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 100 | `resume_read_bytes` | 480.0 KB | 572.0 KB | +19.2% | +19.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `peak_mem` | 28.50 MB | 27.31 MB | -4.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `turn_ms_p50` | 42.51 ms | 41.92 ms | -1.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `turn_ms_mean` | 49.24 ms | 47.98 ms | -2.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `disk_bytes_after_close` | 1.47 MB | 1.48 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `durable_log_bytes_per_turn` | 495.79 KB/t | 495.76 KB/t | -0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `rows_written_per_turn` | 8.98 | 8.98 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 250 | `resume_ms` | 16.51 ms | 25.42 ms | +53.9% | +53.9% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `resume_warm_ms` | 6.177 ms | 6.035 ms | -2.3% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 250 | `resume_read_bytes` | 480.0 KB | 648.0 KB | +35.0% | +35.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `peak_mem` | 28.62 MB | 28.77 MB | +0.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `turn_ms_p50` | 5.126 ms | 5.235 ms | +2.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `turn_ms_mean` | 5.126 ms | 5.235 ms | +2.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `disk_bytes_after_close` | 5.0 KB | 5.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `durable_log_bytes_per_turn` | 13.39 KB/t | 13.39 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `rows_written_per_turn` | 3.00 | 3.00 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1 | `resume_ms` | 2.799 ms | 3.081 ms | +10.1% | +10.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `resume_warm_ms` | 0.632 ms | 0.635 ms | +0.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `peak_mem` | 8.67 MB | 8.73 MB | +0.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `turn_ms_p50` | 3.742 ms | 2.714 ms | -27.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `turn_ms_mean` | 3.864 ms | 2.778 ms | -28.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `disk_bytes_after_close` | 6.5 KB | 6.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `durable_log_bytes_per_turn` | 2.22 KB/t | 2.22 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `rows_written_per_turn` | 1.20 | 1.20 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `resume_ms` | 3.550 ms | 3.537 ms | -0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `resume_warm_ms` | 0.961 ms | 0.972 ms | +1.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `peak_mem` | 9.05 MB | 9.25 MB | +2.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `turn_ms_p50` | 4.008 ms | 4.005 ms | -0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `turn_ms_mean` | 4.041 ms | 4.037 ms | -0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `disk_bytes_after_close` | 21.5 KB | 21.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `durable_log_bytes_per_turn` | 1.16 KB/t | 1.16 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `rows_written_per_turn` | 1.02 | 1.02 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `resume_ms` | 10.42 ms | 10.75 ms | +3.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `resume_warm_ms` | 1.395 ms | 1.370 ms | -1.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `resume_read_bytes` | 24.0 KB | 24.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `peak_mem` | 9.89 MB | 9.93 MB | +0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `turn_ms_p50` | 4.095 ms | 4.172 ms | +1.9% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `turn_ms_mean` | 4.143 ms | 4.227 ms | +2.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1000 | `disk_bytes_after_close` | 92.5 KB | 204.5 KB | +121.1% | +121.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `durable_log_bytes_per_turn` | 1.26 KB/t | 1.22 KB/t | -3.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `rows_written_per_turn` | 1.96 | 1.01 | -48.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `resume_ms` | 10.68 ms | 11.29 ms | +5.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `resume_warm_ms` | 1.407 ms | 1.422 ms | +1.1% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1000 | `resume_read_bytes` | 80.0 KB | 100.0 KB | +25.0% | +25.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `peak_mem` | 10.39 MB | 10.38 MB | -0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `turn_ms_p50` | 1.935 ms | 1.942 ms | +0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `turn_ms_mean` | 2.577 ms | 2.634 ms | +2.2% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 6400 | `disk_bytes_after_close` | 284.5 KB | 1.32 MB | +376.8% | +376.8% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `durable_log_bytes_per_turn` | 1.53 KB/t | 1.55 KB/t | +1.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `rows_written_per_turn` | 2.00 | 1.01 | -49.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `resume_ms` | 26.12 ms | 23.36 ms | -10.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `resume_warm_ms` | 2.306 ms | 2.142 ms | -7.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `resume_read_bytes` | 288.0 KB | 236.0 KB | -18.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `peak_mem` | 10.65 MB | 10.85 MB | +1.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `turn_ms_p50` | 1.918 ms | 1.917 ms | -0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `turn_ms_mean` | 2.348 ms | 2.399 ms | +2.2% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 10000 | `disk_bytes_after_close` | 409.5 KB | 2.05 MB | +413.2% | +413.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `durable_log_bytes_per_turn` | 1.67 KB/t | 1.73 KB/t | +3.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `rows_written_per_turn` | 2.00 | 1.01 | -49.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `resume_ms` | 59.79 ms | 45.67 ms | -23.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `resume_warm_ms` | 4.162 ms | 3.595 ms | -13.6% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 10000 | `resume_read_bytes` | 404.0 KB | 500.0 KB | +23.8% | +23.8% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `peak_mem` | 12.10 MB | 12.18 MB | +0.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `turn_ms_p50` | 4.023 ms | 4.013 ms | -0.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `turn_ms_mean` | 4.042 ms | 4.029 ms | -0.3% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 1000 | `disk_bytes_after_close` | 67.0 KB | 198.0 KB | +195.5% | +195.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `durable_log_bytes_per_turn` | 1.24 KB/t | 1.22 KB/t | -1.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `rows_written_per_turn` | 1.81 | 1.01 | -44.1% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 1000 | `resume_ms` | 20.34 ms | 23.77 ms | +16.9% | +16.9% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `resume_warm_ms` | 4.423 ms | 4.360 ms | -1.4% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 1000 | `resume_read_bytes` | 68.0 KB | 136.0 KB | +100.0% | +100.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `peak_mem` | 10.50 MB | 10.57 MB | +0.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `turn_ms_p50` | 1.891 ms | 1.912 ms | +1.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `turn_ms_mean` | 2.601 ms | 2.704 ms | +4.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 5000 | `disk_bytes_after_close` | 209.0 KB | 1.00 MB | +392.1% | +392.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `durable_log_bytes_per_turn` | 1.52 KB/t | 1.58 KB/t | +4.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `rows_written_per_turn` | 1.97 | 1.01 | -48.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `resume_ms` | 35.02 ms | 35.99 ms | +2.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `resume_warm_ms` | 5.266 ms | 4.790 ms | -9.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 5000 | `resume_read_bytes` | 208.0 KB | 244.0 KB | +17.3% | +17.3% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `peak_mem` | 10.78 MB | 10.93 MB | +1.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `turn_ms_p50` | 1.861 ms | 1.866 ms | +0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `turn_ms_mean` | 2.235 ms | 2.282 ms | +2.1% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 10000 | `disk_bytes_after_close` | 386.5 KB | 2.05 MB | +442.4% | +442.4% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `durable_log_bytes_per_turn` | 1.84 KB/t | 1.94 KB/t | +5.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `rows_written_per_turn` | 1.99 | 1.01 | -49.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `resume_ms` | 53.68 ms | 58.60 ms | +9.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `resume_warm_ms` | 6.993 ms | 6.171 ms | -11.8% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 10000 | `resume_read_bytes` | 388.0 KB | 840.0 KB | +116.5% | +116.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `peak_mem` | 12.16 MB | 12.15 MB | -0.0% |  |
