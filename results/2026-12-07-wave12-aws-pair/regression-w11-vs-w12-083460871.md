## Multi-Dimensional Regression Gate: **FAIL**

- **Baseline:** `results/2026-12-07-wave12-aws-pair/w11-9cd3ce154` (CPU: AMD EPYC 7R13 48-Core Processor, DNFs: 0)
- **Candidate:** `results/2026-12-07-wave12-aws-pair/w12-083460871` (CPU: AMD EPYC 7R13 48-Core Processor, DNFs: 0)
- **Summary:** 545 passed, 51 regressed (>+10.0%), 0 waived, 0 skipped (schema diff), 0 hard failures (DNF / OOM / invariant).

### All Evaluated Cells

| Status | Arm | Workload | N | Metric | Baseline | Candidate | Delta | Note |
|---|---|---|---:|---|---:|---:|---:|---|
| PASS | `nc-gatelog-pg-process` | H | 1000 | `turn_ms_p50` | 1.536 ms | 1.517 ms | -1.2% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `turn_ms_mean` | 1.554 ms | 1.536 ms | -1.2% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `disk_bytes_after_close` | 840.0 KB | 760.0 KB | -9.5% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `durable_log_bytes_per_turn` | 932 B/t | 977 B/t | +4.9% |  |
| **FAIL** | `nc-gatelog-pg-process` | H | 1000 | `rows_written_per_turn` | 1.01 | 1.96 | +94.1% | +94.1% > +10.0% |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `resume_ms` | 78.80 ms | 76.51 ms | -2.9% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `resume_warm_ms` | 8.189 ms | 1.834 ms | -77.6% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `resume_read_bytes` | 216.0 KB | 152.0 KB | -29.6% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `peak_mem` | 9.37 MB | 9.54 MB | +1.8% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `turn_ms_p50` | 1.517 ms | 1.527 ms | +0.7% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `turn_ms_mean` | 1.574 ms | 1.539 ms | -2.2% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `disk_bytes_after_close` | 8.57 MB | 5.65 MB | -34.1% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `durable_log_bytes_per_turn` | 1018 B/t | 852 B/t | -16.4% |  |
| **FAIL** | `nc-gatelog-pg-process` | H | 10000 | `rows_written_per_turn` | 1.01 | 1.99 | +97.6% | +97.6% > +10.0% |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `resume_ms` | 137.1 ms | 106.3 ms | -22.5% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `resume_warm_ms` | 8.017 ms | 5.501 ms | -31.4% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `resume_read_bytes` | 480.0 KB | 264.0 KB | -45.0% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `peak_mem` | 9.88 MB | 9.67 MB | -2.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `turn_ms_p50` | 34.69 ms | 35.11 ms | +1.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `turn_ms_mean` | 34.69 ms | 35.11 ms | +1.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `disk_bytes_after_close` | 848.0 KB | 848.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `durable_log_bytes_per_turn` | 797.29 KB/t | 797.75 KB/t | +0.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `rows_written_per_turn` | 10.00 | 10.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `resume_ms` | 66.36 ms | 68.42 ms | +3.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `resume_warm_ms` | 5.525 ms | 5.485 ms | -0.7% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `resume_read_bytes` | 464.0 KB | 464.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `peak_mem` | 10.68 MB | 10.74 MB | +0.6% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `turn_ms_p50` | 34.72 ms | 34.72 ms | -0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `turn_ms_mean` | 39.93 ms | 40.17 ms | +0.6% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `disk_bytes_after_close` | 3.75 MB | 3.87 MB | +3.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `durable_log_bytes_per_turn` | 382.66 KB/t | 394.73 KB/t | +3.2% |  |
| **FAIL** | `nc-gatelog-pg-process` | T | 10 | `rows_written_per_turn` | 8.20 | 15.20 | +85.4% | +85.4% > +10.0% |
| PASS | `nc-gatelog-pg-process` | T | 10 | `resume_ms` | 67.64 ms | 68.74 ms | +1.6% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `resume_warm_ms` | 5.445 ms | 5.652 ms | +3.8% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `resume_read_bytes` | 480.0 KB | 464.0 KB | -3.3% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `peak_mem` | 20.60 MB | 21.77 MB | +5.6% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `turn_ms_p50` | 34.81 ms | 34.81 ms | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `turn_ms_mean` | 40.15 ms | 39.97 ms | -0.5% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `disk_bytes_after_close` | 16.11 MB | 16.14 MB | +0.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `durable_log_bytes_per_turn` | 563.63 KB/t | 351.54 KB/t | -37.6% |  |
| **FAIL** | `nc-gatelog-pg-process` | T | 50 | `rows_written_per_turn` | 8.04 | 15.84 | +97.0% | +97.0% > +10.0% |
| PASS | `nc-gatelog-pg-process` | T | 50 | `resume_ms` | 69.84 ms | 64.42 ms | -7.8% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `resume_warm_ms` | 5.499 ms | 5.722 ms | +4.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `resume_read_bytes` | 496.0 KB | 528.0 KB | +6.5% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `peak_mem` | 25.67 MB | 25.27 MB | -1.5% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `turn_ms_p50` | 34.96 ms | 34.85 ms | -0.3% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `turn_ms_mean` | 40.18 ms | 39.98 ms | -0.5% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `disk_bytes_after_close` | 31.60 MB | 2.81 MB | -91.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `durable_log_bytes_per_turn` | 333.23 KB/t | 346.62 KB/t | +4.0% |  |
| **FAIL** | `nc-gatelog-pg-process` | T | 100 | `rows_written_per_turn` | 8.02 | 15.92 | +98.5% | +98.5% > +10.0% |
| PASS | `nc-gatelog-pg-process` | T | 100 | `resume_ms` | 66.19 ms | 71.88 ms | +8.6% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `resume_warm_ms` | 5.793 ms | 5.829 ms | +0.6% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `resume_read_bytes` | 512.0 KB | 496.0 KB | -3.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `peak_mem` | 25.28 MB | 26.06 MB | +3.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `turn_ms_p50` | 34.89 ms | 34.82 ms | -0.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `turn_ms_mean` | 39.99 ms | 39.80 ms | -0.5% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `disk_bytes_after_close` | 78.55 MB | 47.64 MB | -39.4% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `durable_log_bytes_per_turn` | 327.86 KB/t | 343.60 KB/t | +4.8% |  |
| **FAIL** | `nc-gatelog-pg-process` | T | 250 | `rows_written_per_turn` | 8.01 | 15.97 | +99.4% | +99.4% > +10.0% |
| PASS | `nc-gatelog-pg-process` | T | 250 | `resume_ms` | 59.41 ms | 60.58 ms | +2.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `resume_warm_ms` | 6.017 ms | 6.410 ms | +6.5% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `resume_read_bytes` | 544.0 KB | 528.0 KB | -2.9% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `peak_mem` | 26.65 MB | 24.57 MB | -7.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `turn_ms_p50` | 3.902 ms | 3.830 ms | -1.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `turn_ms_mean` | 3.902 ms | 3.830 ms | -1.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `durable_log_bytes_per_turn` | 206.10 KB/t | 207.42 KB/t | +0.6% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `rows_written_per_turn` | 4.00 | 4.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `resume_ms` | 58.16 ms | 58.91 ms | +1.3% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `resume_warm_ms` | 1.018 ms | 1.120 ms | +10.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `peak_mem` | 7.90 MB | 7.99 MB | +1.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `turn_ms_p50` | 1.043 ms | 1.052 ms | +0.9% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `turn_ms_mean` | 1.333 ms | 1.340 ms | +0.5% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `durable_log_bytes_per_turn` | 20.92 KB/t | 21.05 KB/t | +0.6% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `rows_written_per_turn` | 1.30 | 1.30 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `resume_ms` | 58.97 ms | 59.23 ms | +0.4% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `resume_warm_ms` | 1.340 ms | 1.392 ms | +3.9% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `peak_mem` | 8.07 MB | 8.21 MB | +1.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `turn_ms_p50` | 0.946 ms | 0.947 ms | +0.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `turn_ms_mean` | 0.992 ms | 0.987 ms | -0.5% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `disk_bytes_after_close` | 208.0 KB | 208.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `durable_log_bytes_per_turn` | 2.38 KB/t | 2.39 KB/t | +0.6% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `rows_written_per_turn` | 1.03 | 1.03 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `resume_ms` | 71.52 ms | 71.20 ms | -0.4% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `resume_warm_ms` | 1.612 ms | 1.600 ms | -0.7% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `resume_read_bytes` | 136.0 KB | 136.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `peak_mem` | 8.96 MB | 9.00 MB | +0.4% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `turn_ms_p50` | 1.012 ms | 0.999 ms | -1.3% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `turn_ms_mean` | 1.048 ms | 1.029 ms | -1.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `disk_bytes_after_close` | 488.0 KB | 416.0 KB | -14.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `durable_log_bytes_per_turn` | 605 B/t | 648 B/t | +7.2% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 1000 | `rows_written_per_turn` | 1.01 | 1.97 | +94.9% | +94.9% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `resume_ms` | 73.06 ms | 69.24 ms | -5.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `resume_warm_ms` | 1.770 ms | 1.335 ms | -24.6% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `resume_read_bytes` | 184.0 KB | 136.0 KB | -26.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `peak_mem` | 9.27 MB | 9.47 MB | +2.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `turn_ms_p50` | 1.011 ms | 0.997 ms | -1.4% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `turn_ms_mean` | 1.058 ms | 1.023 ms | -3.3% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `disk_bytes_after_close` | 2.75 MB | 1.22 MB | -55.7% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `durable_log_bytes_per_turn` | 573 B/t | 458 B/t | -20.2% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 6400 | `rows_written_per_turn` | 1.01 | 2.01 | +99.3% | +99.3% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `resume_ms` | 86.63 ms | 68.46 ms | -21.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `resume_warm_ms` | 2.493 ms | 1.371 ms | -45.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `resume_read_bytes` | 296.0 KB | 136.0 KB | -54.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `peak_mem` | 9.64 MB | 9.67 MB | +0.3% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `turn_ms_p50` | 1.018 ms | 0.997 ms | -2.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `turn_ms_mean` | 1.079 ms | 1.025 ms | -5.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `disk_bytes_after_close` | 5.12 MB | 2.22 MB | -56.6% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `durable_log_bytes_per_turn` | 663 B/t | 440 B/t | -33.6% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.5% | +98.5% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `resume_ms` | 110.1 ms | 76.34 ms | -30.7% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `resume_warm_ms` | 4.168 ms | 1.770 ms | -57.5% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `resume_read_bytes` | 376.0 KB | 168.0 KB | -55.3% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `peak_mem` | 9.80 MB | 9.54 MB | -2.7% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `turn_ms_p50` | 0.966 ms | 0.961 ms | -0.5% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `turn_ms_mean` | 0.991 ms | 0.982 ms | -0.9% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `disk_bytes_after_close` | 488.0 KB | 400.0 KB | -18.0% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `durable_log_bytes_per_turn` | 582 B/t | 614 B/t | +5.5% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 1000 | `rows_written_per_turn` | 1.01 | 1.82 | +79.7% | +79.7% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `resume_ms` | 84.25 ms | 81.30 ms | -3.5% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `resume_warm_ms` | 5.424 ms | 4.944 ms | -8.8% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 1000 | `resume_read_bytes` | 216.0 KB | 288.0 KB | +33.3% | +33.3% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `peak_mem` | 9.42 MB | 9.52 MB | +1.0% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `turn_ms_p50` | 0.965 ms | 0.965 ms | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `turn_ms_mean` | 0.991 ms | 0.984 ms | -0.7% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `disk_bytes_after_close` | 2.38 MB | 1.03 MB | -56.6% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `durable_log_bytes_per_turn` | 616 B/t | 472 B/t | -23.5% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 5000 | `rows_written_per_turn` | 1.01 | 1.98 | +95.9% | +95.9% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `resume_ms` | 94.11 ms | 82.29 ms | -12.6% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `resume_warm_ms` | 6.193 ms | 4.879 ms | -21.2% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `resume_read_bytes` | 304.0 KB | 168.0 KB | -44.7% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `peak_mem` | 9.65 MB | 9.60 MB | -0.5% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `turn_ms_p50` | 0.981 ms | 0.965 ms | -1.6% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `turn_ms_mean` | 1.000 ms | 0.983 ms | -1.7% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `disk_bytes_after_close` | 6.72 MB | 1.86 MB | -72.3% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `durable_log_bytes_per_turn` | 833 B/t | 470 B/t | -43.7% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.0% | +98.0% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `resume_ms` | 116.0 ms | 80.85 ms | -30.3% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `resume_warm_ms` | 7.236 ms | 4.803 ms | -33.6% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `resume_read_bytes` | 392.0 KB | 176.0 KB | -55.1% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `peak_mem` | 9.95 MB | 9.66 MB | -2.9% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `turn_ms_p50` | 2.523 ms | 2.495 ms | -1.1% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `turn_ms_mean` | 2.555 ms | 2.526 ms | -1.1% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `disk_bytes_after_close` | 840.0 KB | 760.0 KB | -9.5% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `durable_log_bytes_per_turn` | 932 B/t | 977 B/t | +4.9% |  |
| **FAIL** | `nc-gatelog-pg-strict` | H | 1000 | `rows_written_per_turn` | 1.01 | 1.96 | +94.1% | +94.1% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `resume_ms` | 76.02 ms | 76.19 ms | +0.2% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `resume_warm_ms` | 8.216 ms | 1.822 ms | -77.8% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `resume_read_bytes` | 216.0 KB | 152.0 KB | -29.6% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `peak_mem` | 9.37 MB | 9.56 MB | +2.0% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `turn_ms_p50` | 2.502 ms | 2.514 ms | +0.5% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `turn_ms_mean` | 2.569 ms | 2.533 ms | -1.4% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `disk_bytes_after_close` | 8.58 MB | 5.66 MB | -34.1% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `durable_log_bytes_per_turn` | 1.70 KB/t | 855 B/t | -50.8% |  |
| **FAIL** | `nc-gatelog-pg-strict` | H | 10000 | `rows_written_per_turn` | 1.01 | 1.99 | +97.6% | +97.6% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `resume_ms` | 140.0 ms | 106.3 ms | -24.1% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `resume_warm_ms` | 8.214 ms | 5.614 ms | -31.7% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `resume_read_bytes` | 480.0 KB | 264.0 KB | -45.0% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `peak_mem` | 10.63 MB | 9.66 MB | -9.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `turn_ms_p50` | 37.67 ms | 39.62 ms | +5.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `turn_ms_mean` | 37.67 ms | 39.62 ms | +5.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `disk_bytes_after_close` | 848.0 KB | 848.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `durable_log_bytes_per_turn` | 829.91 KB/t | 798.70 KB/t | -3.8% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `rows_written_per_turn` | 10.00 | 10.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `resume_ms` | 66.34 ms | 68.71 ms | +3.6% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `resume_warm_ms` | 5.447 ms | 5.467 ms | +0.4% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `resume_read_bytes` | 464.0 KB | 464.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `peak_mem` | 10.83 MB | 10.66 MB | -1.6% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `turn_ms_p50` | 39.05 ms | 40.53 ms | +3.8% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `turn_ms_mean` | 43.98 ms | 46.22 ms | +5.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `disk_bytes_after_close` | 3.75 MB | 3.87 MB | +3.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `durable_log_bytes_per_turn` | 382.65 KB/t | 394.73 KB/t | +3.2% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 10 | `rows_written_per_turn` | 8.20 | 15.20 | +85.4% | +85.4% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `resume_ms` | 67.24 ms | 69.86 ms | +3.9% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `resume_warm_ms` | 5.422 ms | 5.584 ms | +3.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `resume_read_bytes` | 480.0 KB | 464.0 KB | -3.3% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `peak_mem` | 20.87 MB | 21.81 MB | +4.5% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `turn_ms_p50` | 41.29 ms | 41.54 ms | +0.6% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `turn_ms_mean` | 46.63 ms | 46.57 ms | -0.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `disk_bytes_after_close` | 16.11 MB | 16.14 MB | +0.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `durable_log_bytes_per_turn` | 392.98 KB/t | 375.00 KB/t | -4.6% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 50 | `rows_written_per_turn` | 8.04 | 15.84 | +97.0% | +97.0% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `resume_ms` | 69.60 ms | 76.00 ms | +9.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `resume_warm_ms` | 5.606 ms | 6.062 ms | +8.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `resume_read_bytes` | 496.0 KB | 528.0 KB | +6.5% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `peak_mem` | 24.37 MB | 24.44 MB | +0.3% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `turn_ms_p50` | 38.45 ms | 41.55 ms | +8.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `turn_ms_mean` | 43.76 ms | 46.38 ms | +6.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `disk_bytes_after_close` | 31.59 MB | 12.62 MB | -60.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `durable_log_bytes_per_turn` | 331.98 KB/t | 346.85 KB/t | +4.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 100 | `rows_written_per_turn` | 8.02 | 15.92 | +98.5% | +98.5% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `resume_ms` | 65.00 ms | 65.69 ms | +1.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `resume_warm_ms` | 5.734 ms | 6.063 ms | +5.7% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 100 | `resume_read_bytes` | 512.0 KB | 576.0 KB | +12.5% | +12.5% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `peak_mem` | 24.43 MB | 25.10 MB | +2.8% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `turn_ms_p50` | 40.70 ms | 41.44 ms | +1.8% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `turn_ms_mean` | 45.34 ms | 46.29 ms | +2.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `disk_bytes_after_close` | 78.56 MB | 58.84 MB | -25.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `durable_log_bytes_per_turn` | 328.75 KB/t | 343.59 KB/t | +4.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 250 | `rows_written_per_turn` | 8.01 | 15.97 | +99.4% | +99.4% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `resume_ms` | 57.24 ms | 58.19 ms | +1.7% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `resume_warm_ms` | 5.945 ms | 6.142 ms | +3.3% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `resume_read_bytes` | 544.0 KB | 528.0 KB | -2.9% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `peak_mem` | 24.73 MB | 24.77 MB | +0.2% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `turn_ms_p50` | 4.731 ms | 4.794 ms | +1.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `turn_ms_mean` | 4.731 ms | 4.794 ms | +1.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `durable_log_bytes_per_turn` | 206.07 KB/t | 207.37 KB/t | +0.6% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `rows_written_per_turn` | 4.00 | 4.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `resume_ms` | 58.80 ms | 59.13 ms | +0.6% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `resume_warm_ms` | 1.059 ms | 1.108 ms | +4.6% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `peak_mem` | 7.86 MB | 8.04 MB | +2.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `turn_ms_p50` | 2.085 ms | 2.042 ms | -2.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `turn_ms_mean` | 2.358 ms | 2.319 ms | -1.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `durable_log_bytes_per_turn` | 20.92 KB/t | 21.05 KB/t | +0.6% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `rows_written_per_turn` | 1.30 | 1.30 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `resume_ms` | 59.24 ms | 59.24 ms | -0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `resume_warm_ms` | 1.387 ms | 1.421 ms | +2.5% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `peak_mem` | 8.12 MB | 8.30 MB | +2.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `turn_ms_p50` | 1.829 ms | 1.939 ms | +6.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `turn_ms_mean` | 1.837 ms | 1.985 ms | +8.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `disk_bytes_after_close` | 208.0 KB | 208.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `durable_log_bytes_per_turn` | 2.58 KB/t | 2.60 KB/t | +0.5% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `rows_written_per_turn` | 1.03 | 1.03 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `resume_ms` | 71.17 ms | 68.37 ms | -3.9% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `resume_warm_ms` | 1.643 ms | 1.665 ms | +1.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `resume_read_bytes` | 136.0 KB | 136.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `peak_mem` | 8.86 MB | 9.03 MB | +2.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `turn_ms_p50` | 1.994 ms | 1.978 ms | -0.8% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `turn_ms_mean` | 2.027 ms | 2.013 ms | -0.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `disk_bytes_after_close` | 480.0 KB | 368.0 KB | -23.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `durable_log_bytes_per_turn` | 603 B/t | 650 B/t | +7.8% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 1000 | `rows_written_per_turn` | 1.01 | 1.97 | +94.9% | +94.9% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `resume_ms` | 69.49 ms | 66.19 ms | -4.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `resume_warm_ms` | 1.749 ms | 1.357 ms | -22.4% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `resume_read_bytes` | 176.0 KB | 136.0 KB | -22.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `peak_mem` | 9.27 MB | 9.45 MB | +1.9% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `turn_ms_p50` | 2.003 ms | 1.978 ms | -1.2% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `turn_ms_mean` | 2.049 ms | 2.008 ms | -2.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `disk_bytes_after_close` | 2.75 MB | 1.45 MB | -47.4% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `durable_log_bytes_per_turn` | 603 B/t | 481 B/t | -20.1% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 6400 | `rows_written_per_turn` | 1.01 | 2.01 | +99.3% | +99.3% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `resume_ms` | 87.05 ms | 68.50 ms | -21.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `resume_warm_ms` | 2.507 ms | 1.365 ms | -45.6% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `resume_read_bytes` | 296.0 KB | 136.0 KB | -54.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `peak_mem` | 9.64 MB | 9.57 MB | -0.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `turn_ms_p50` | 1.989 ms | 1.982 ms | -0.4% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `turn_ms_mean` | 2.044 ms | 2.008 ms | -1.8% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `disk_bytes_after_close` | 5.12 MB | 2.22 MB | -56.6% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `durable_log_bytes_per_turn` | 1.06 KB/t | 440 B/t | -59.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.5% | +98.5% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `resume_ms` | 109.4 ms | 77.15 ms | -29.5% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `resume_warm_ms` | 4.136 ms | 1.758 ms | -57.5% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `resume_read_bytes` | 376.0 KB | 168.0 KB | -55.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `peak_mem` | 9.75 MB | 9.53 MB | -2.3% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `turn_ms_p50` | 1.940 ms | 1.945 ms | +0.3% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `turn_ms_mean` | 1.956 ms | 1.964 ms | +0.4% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `disk_bytes_after_close` | 488.0 KB | 400.0 KB | -18.0% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `durable_log_bytes_per_turn` | 742 B/t | 671 B/t | -9.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 1000 | `rows_written_per_turn` | 1.01 | 1.82 | +79.7% | +79.7% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `resume_ms` | 80.51 ms | 81.39 ms | +1.1% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `resume_warm_ms` | 4.783 ms | 5.080 ms | +6.2% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 1000 | `resume_read_bytes` | 208.0 KB | 264.0 KB | +26.9% | +26.9% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `peak_mem` | 9.43 MB | 9.41 MB | -0.1% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `turn_ms_p50` | 1.956 ms | 1.937 ms | -1.0% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `turn_ms_mean` | 1.968 ms | 1.954 ms | -0.7% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `disk_bytes_after_close` | 2.37 MB | 1016.0 KB | -58.1% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `durable_log_bytes_per_turn` | 620 B/t | 468 B/t | -24.6% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 5000 | `rows_written_per_turn` | 1.01 | 1.98 | +95.9% | +95.9% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `resume_ms` | 94.97 ms | 81.42 ms | -14.3% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `resume_warm_ms` | 6.042 ms | 4.926 ms | -18.5% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `resume_read_bytes` | 304.0 KB | 176.0 KB | -42.1% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `peak_mem` | 9.64 MB | 9.50 MB | -1.4% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `turn_ms_p50` | 1.965 ms | 1.947 ms | -0.9% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `turn_ms_mean` | 1.986 ms | 1.965 ms | -1.1% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `disk_bytes_after_close` | 6.72 MB | 1.97 MB | -70.7% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `durable_log_bytes_per_turn` | 896 B/t | 462 B/t | -48.4% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 10000 | `rows_written_per_turn` | 1.01 | 2.00 | +98.0% | +98.0% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `resume_ms` | 113.7 ms | 80.60 ms | -29.1% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `resume_warm_ms` | 7.612 ms | 4.900 ms | -35.6% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `resume_read_bytes` | 392.0 KB | 160.0 KB | -59.2% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `peak_mem` | 9.95 MB | 9.66 MB | -2.9% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `turn_ms_mean` | 1271.6 ms | 1271.5 ms | -0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `disk_bytes_after_close` | 75.0 KB | 75.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `durable_log_bytes_per_turn` | 118.40 KB/t | 118.40 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `rows_written_per_turn` | 3.40 | 3.40 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `peak_mem` | 18.15 MB | 18.18 MB | +0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `turn_ms_mean` | 16.43 ms | 15.91 ms | -3.2% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `disk_bytes_after_close` | 124.5 KB | 125.0 KB | +0.4% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `durable_log_bytes_per_turn` | 132.00 KB/t | 132.40 KB/t | +0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `rows_written_per_turn` | 5.80 | 5.00 | -13.8% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `peak_mem` | 33.85 MB | 34.10 MB | +0.8% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `turn_ms_p50` | 1.496 ms | 1.476 ms | -1.3% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `turn_ms_mean` | 1.517 ms | 1.487 ms | -2.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 1000 | `disk_bytes_after_close` | 214.5 KB | 577.5 KB | +169.2% | +169.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `durable_log_bytes_per_turn` | 2.42 KB/t | 2.40 KB/t | -1.0% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `rows_written_per_turn` | 1.96 | 1.01 | -48.4% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `resume_ms` | 18.65 ms | 15.38 ms | -17.5% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `resume_warm_ms` | 7.923 ms | 1.504 ms | -81.0% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `resume_read_bytes` | 192.0 KB | 88.0 KB | -54.2% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `peak_mem` | 10.45 MB | 10.70 MB | +2.4% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `turn_ms_p50` | 1.475 ms | 1.488 ms | +0.9% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `turn_ms_mean` | 1.540 ms | 1.500 ms | -2.6% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 10000 | `disk_bytes_after_close` | 528.0 KB | 5.64 MB | +994.6% | +994.6% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `durable_log_bytes_per_turn` | 3.06 KB/t | 2.41 KB/t | -21.1% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `rows_written_per_turn` | 1.99 | 1.01 | -49.3% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `resume_ms` | 90.29 ms | 43.71 ms | -51.6% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `resume_warm_ms` | 8.076 ms | 5.036 ms | -37.6% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `resume_read_bytes` | 516.0 KB | 192.0 KB | -62.8% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `peak_mem` | 13.60 MB | 10.79 MB | -20.7% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `turn_ms_p50` | 32.12 ms | 31.95 ms | -0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `turn_ms_mean` | 32.12 ms | 31.95 ms | -0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `disk_bytes_after_close` | 559.0 KB | 559.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `durable_log_bytes_per_turn` | 2100.00 KB/t | 2100.00 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `rows_written_per_turn` | 6.00 | 6.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `resume_ms` | 11.34 ms | 11.34 ms | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `resume_warm_ms` | 5.584 ms | 5.600 ms | +0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `resume_read_bytes` | 368.0 KB | 368.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `peak_mem` | 10.95 MB | 11.05 MB | +0.9% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `turn_ms_p50` | 35.72 ms | 35.40 ms | -0.9% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `turn_ms_mean` | 41.05 ms | 40.61 ms | -1.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `disk_bytes_after_close` | 1.42 MB | 1.42 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `durable_log_bytes_per_turn` | 481.60 KB/t | 482.00 KB/t | +0.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `rows_written_per_turn` | 8.60 | 8.60 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `resume_ms` | 11.72 ms | 11.76 ms | +0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `resume_warm_ms` | 5.488 ms | 5.469 ms | -0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `resume_read_bytes` | 396.0 KB | 392.0 KB | -1.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `peak_mem` | 19.91 MB | 21.47 MB | +7.9% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `turn_ms_p50` | 35.86 ms | 35.43 ms | -1.2% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `turn_ms_mean` | 41.44 ms | 41.23 ms | -0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `disk_bytes_after_close` | 1.43 MB | 1.44 MB | +0.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `durable_log_bytes_per_turn` | 97.68 KB/t | 97.68 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `rows_written_per_turn` | 8.92 | 8.92 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 50 | `resume_ms` | 15.96 ms | 22.08 ms | +38.4% | +38.4% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `resume_warm_ms` | 5.678 ms | 5.561 ms | -2.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `resume_read_bytes` | 420.0 KB | 416.0 KB | -1.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `peak_mem` | 28.10 MB | 26.73 MB | -4.9% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `turn_ms_p50` | 35.82 ms | 35.63 ms | -0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `turn_ms_mean` | 41.53 ms | 41.26 ms | -0.7% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `disk_bytes_after_close` | 1.44 MB | 1.44 MB | -0.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `durable_log_bytes_per_turn` | 49.76 KB/t | 49.72 KB/t | -0.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `rows_written_per_turn` | 8.96 | 8.96 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `resume_ms` | 26.18 ms | 27.79 ms | +6.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `resume_warm_ms` | 5.919 ms | 5.764 ms | -2.6% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 100 | `resume_read_bytes` | 480.0 KB | 540.0 KB | +12.5% | +12.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `peak_mem` | 29.20 MB | 29.09 MB | -0.4% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `turn_ms_p50` | 35.84 ms | 35.77 ms | -0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `turn_ms_mean` | 41.80 ms | 41.43 ms | -0.9% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `disk_bytes_after_close` | 1.47 MB | 1.47 MB | -0.4% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `durable_log_bytes_per_turn` | 20.16 KB/t | 20.02 KB/t | -0.7% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `rows_written_per_turn` | 8.98 | 8.98 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 250 | `resume_ms` | 15.29 ms | 17.76 ms | +16.2% | +16.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `resume_warm_ms` | 6.233 ms | 5.950 ms | -4.5% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `resume_read_bytes` | 460.0 KB | 468.0 KB | +1.7% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `peak_mem` | 29.69 MB | 27.17 MB | -8.5% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `turn_ms_p50` | 1.898 ms | 1.962 ms | +3.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `turn_ms_mean` | 1.898 ms | 1.962 ms | +3.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `disk_bytes_after_close` | 5.0 KB | 5.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `durable_log_bytes_per_turn` | 13.39 KB/t | 13.39 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `rows_written_per_turn` | 3.00 | 3.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `resume_ms` | 2.854 ms | 2.906 ms | +1.8% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `resume_warm_ms` | 0.732 ms | 0.633 ms | -13.5% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `peak_mem` | 8.64 MB | 8.68 MB | +0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `turn_ms_p50` | 0.885 ms | 0.882 ms | -0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `turn_ms_mean` | 0.978 ms | 0.984 ms | +0.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `disk_bytes_after_close` | 6.5 KB | 6.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `durable_log_bytes_per_turn` | 2.22 KB/t | 2.22 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `rows_written_per_turn` | 1.20 | 1.20 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `resume_ms` | 3.604 ms | 3.456 ms | -4.1% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `resume_warm_ms` | 0.957 ms | 0.961 ms | +0.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `peak_mem` | 9.06 MB | 9.21 MB | +1.7% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `turn_ms_p50` | 0.897 ms | 0.895 ms | -0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `turn_ms_mean` | 0.924 ms | 0.913 ms | -1.2% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `disk_bytes_after_close` | 21.5 KB | 21.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `durable_log_bytes_per_turn` | 1.16 KB/t | 1.16 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `rows_written_per_turn` | 1.02 | 1.02 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `resume_ms` | 10.46 ms | 10.22 ms | -2.3% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `resume_warm_ms` | 1.380 ms | 1.344 ms | -2.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `resume_read_bytes` | 24.0 KB | 24.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `peak_mem` | 9.72 MB | 9.88 MB | +1.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `turn_ms_p50` | 0.952 ms | 0.939 ms | -1.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `turn_ms_mean` | 0.985 ms | 0.965 ms | -2.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 1000 | `disk_bytes_after_close` | 92.5 KB | 188.0 KB | +103.2% | +103.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `durable_log_bytes_per_turn` | 1.26 KB/t | 1.15 KB/t | -9.1% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `rows_written_per_turn` | 1.96 | 1.01 | -48.7% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `resume_ms` | 10.48 ms | 7.309 ms | -30.2% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `resume_warm_ms` | 1.400 ms | 1.029 ms | -26.5% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `resume_read_bytes` | 80.0 KB | 60.0 KB | -25.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `peak_mem` | 10.39 MB | 10.46 MB | +0.7% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `turn_ms_p50` | 0.958 ms | 0.945 ms | -1.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `turn_ms_mean` | 1.004 ms | 0.970 ms | -3.4% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 6400 | `disk_bytes_after_close` | 284.5 KB | 1.15 MB | +313.7% | +313.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `durable_log_bytes_per_turn` | 1.53 KB/t | 1.15 KB/t | -24.7% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `rows_written_per_turn` | 2.00 | 1.01 | -49.8% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `resume_ms` | 26.08 ms | 7.927 ms | -69.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `resume_warm_ms` | 2.607 ms | 1.020 ms | -60.9% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `resume_read_bytes` | 288.0 KB | 68.0 KB | -76.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `peak_mem` | 10.66 MB | 10.68 MB | +0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `turn_ms_p50` | 0.956 ms | 0.944 ms | -1.3% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `turn_ms_mean` | 1.022 ms | 0.967 ms | -5.4% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 10000 | `disk_bytes_after_close` | 409.5 KB | 1.79 MB | +348.0% | +348.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `durable_log_bytes_per_turn` | 1.67 KB/t | 1.15 KB/t | -31.1% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `rows_written_per_turn` | 2.00 | 1.01 | -49.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `resume_ms` | 63.56 ms | 16.43 ms | -74.1% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `resume_warm_ms` | 4.182 ms | 1.563 ms | -62.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `resume_read_bytes` | 404.0 KB | 88.0 KB | -78.2% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `peak_mem` | 12.08 MB | 10.59 MB | -12.3% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `turn_ms_p50` | 0.912 ms | 0.909 ms | -0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `turn_ms_mean` | 0.933 ms | 0.925 ms | -0.9% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 1000 | `disk_bytes_after_close` | 67.0 KB | 189.0 KB | +182.1% | +182.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `durable_log_bytes_per_turn` | 1.24 KB/t | 1.15 KB/t | -6.7% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `rows_written_per_turn` | 1.81 | 1.01 | -44.3% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `resume_ms` | 20.44 ms | 19.68 ms | -3.7% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `resume_warm_ms` | 4.288 ms | 4.057 ms | -5.4% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 1000 | `resume_read_bytes` | 68.0 KB | 96.0 KB | +41.2% | +41.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `peak_mem` | 10.54 MB | 10.52 MB | -0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `turn_ms_p50` | 0.913 ms | 0.934 ms | +2.3% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `turn_ms_mean` | 0.935 ms | 0.950 ms | +1.6% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 5000 | `disk_bytes_after_close` | 209.0 KB | 934.0 KB | +346.9% | +346.9% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `durable_log_bytes_per_turn` | 1.52 KB/t | 1.16 KB/t | -23.4% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `rows_written_per_turn` | 1.97 | 1.01 | -48.9% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `resume_ms` | 34.98 ms | 19.84 ms | -43.3% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `resume_warm_ms` | 5.142 ms | 4.157 ms | -19.2% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `resume_read_bytes` | 208.0 KB | 92.0 KB | -55.8% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `peak_mem` | 10.79 MB | 10.75 MB | -0.4% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `turn_ms_p50` | 0.914 ms | 0.916 ms | +0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `turn_ms_mean` | 0.941 ms | 0.930 ms | -1.2% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 10000 | `disk_bytes_after_close` | 386.5 KB | 1.82 MB | +382.5% | +382.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `durable_log_bytes_per_turn` | 1.84 KB/t | 1.16 KB/t | -37.0% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `rows_written_per_turn` | 1.99 | 1.01 | -49.4% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `resume_ms` | 53.72 ms | 20.26 ms | -62.3% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `resume_warm_ms` | 7.065 ms | 4.042 ms | -42.8% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `resume_read_bytes` | 388.0 KB | 96.0 KB | -75.3% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `peak_mem` | 11.25 MB | 10.87 MB | -3.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `turn_ms_mean` | 1282.1 ms | 1281.1 ms | -0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `disk_bytes_after_close` | 75.0 KB | 75.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `durable_log_bytes_per_turn` | 131.20 KB/t | 131.20 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `rows_written_per_turn` | 3.40 | 3.40 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `peak_mem` | 18.16 MB | 18.25 MB | +0.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `turn_ms_mean` | 25.69 ms | 24.75 ms | -3.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `disk_bytes_after_close` | 124.5 KB | 125.0 KB | +0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `durable_log_bytes_per_turn` | 144.80 KB/t | 145.20 KB/t | +0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `rows_written_per_turn` | 5.80 | 5.00 | -13.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `peak_mem` | 33.91 MB | 34.10 MB | +0.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `turn_ms_p50` | 4.401 ms | 4.355 ms | -1.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `turn_ms_mean` | 4.427 ms | 4.408 ms | -0.4% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 1000 | `disk_bytes_after_close` | 214.5 KB | 577.5 KB | +169.2% | +169.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `durable_log_bytes_per_turn` | 2.42 KB/t | 2.40 KB/t | -1.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `rows_written_per_turn` | 1.96 | 1.01 | -48.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `resume_ms` | 17.27 ms | 14.98 ms | -13.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `resume_warm_ms` | 7.894 ms | 1.489 ms | -81.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `resume_read_bytes` | 116.0 KB | 88.0 KB | -24.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `peak_mem` | 10.44 MB | 10.60 MB | +1.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `turn_ms_p50` | 2.447 ms | 2.444 ms | -0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `turn_ms_mean` | 2.698 ms | 2.665 ms | -1.2% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 10000 | `disk_bytes_after_close` | 528.0 KB | 5.65 MB | +995.0% | +995.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `durable_log_bytes_per_turn` | 3.06 KB/t | 2.41 KB/t | -21.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `rows_written_per_turn` | 1.99 | 1.01 | -49.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `resume_ms` | 88.78 ms | 43.73 ms | -50.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `resume_warm_ms` | 8.304 ms | 5.334 ms | -35.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `resume_read_bytes` | 524.0 KB | 192.0 KB | -63.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `peak_mem` | 13.76 MB | 10.77 MB | -21.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `turn_ms_p50` | 43.67 ms | 42.68 ms | -2.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `turn_ms_mean` | 43.67 ms | 42.68 ms | -2.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `disk_bytes_after_close` | 559.0 KB | 559.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `durable_log_bytes_per_turn` | 2120.00 KB/t | 2120.00 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `rows_written_per_turn` | 6.00 | 6.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `resume_ms` | 11.41 ms | 11.62 ms | +1.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `resume_warm_ms` | 5.760 ms | 5.647 ms | -2.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `resume_read_bytes` | 368.0 KB | 368.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `peak_mem` | 10.93 MB | 11.03 MB | +1.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `turn_ms_p50` | 49.52 ms | 49.41 ms | -0.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `turn_ms_mean` | 53.63 ms | 53.61 ms | -0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `disk_bytes_after_close` | 1.42 MB | 1.42 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `durable_log_bytes_per_turn` | 680.00 KB/t | 680.80 KB/t | +0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `rows_written_per_turn` | 8.60 | 8.60 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `resume_ms` | 12.01 ms | 11.62 ms | -3.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `resume_warm_ms` | 5.726 ms | 5.483 ms | -4.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `resume_read_bytes` | 396.0 KB | 392.0 KB | -1.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `peak_mem` | 22.75 MB | 21.96 MB | -3.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `turn_ms_p50` | 42.80 ms | 42.03 ms | -1.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `turn_ms_mean` | 49.71 ms | 49.36 ms | -0.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `disk_bytes_after_close` | 1.44 MB | 1.44 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `durable_log_bytes_per_turn` | 523.60 KB/t | 522.64 KB/t | -0.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `rows_written_per_turn` | 8.92 | 8.92 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 50 | `resume_ms` | 16.58 ms | 21.44 ms | +29.3% | +29.3% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `resume_warm_ms` | 5.649 ms | 5.818 ms | +3.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `resume_read_bytes` | 420.0 KB | 424.0 KB | +1.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `peak_mem` | 29.67 MB | 25.63 MB | -13.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `turn_ms_p50` | 42.58 ms | 41.86 ms | -1.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `turn_ms_mean` | 49.55 ms | 48.68 ms | -1.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `disk_bytes_after_close` | 1.44 MB | 1.44 MB | -0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `durable_log_bytes_per_turn` | 503.00 KB/t | 502.80 KB/t | -0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `rows_written_per_turn` | 8.96 | 8.96 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 100 | `resume_ms` | 25.68 ms | 30.80 ms | +20.0% | +20.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `resume_warm_ms` | 5.913 ms | 5.845 ms | -1.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `resume_read_bytes` | 480.0 KB | 528.0 KB | +10.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `peak_mem` | 28.50 MB | 28.81 MB | +1.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `turn_ms_p50` | 42.51 ms | 41.33 ms | -2.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `turn_ms_mean` | 49.24 ms | 47.86 ms | -2.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `disk_bytes_after_close` | 1.47 MB | 1.47 MB | -0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `durable_log_bytes_per_turn` | 495.79 KB/t | 494.43 KB/t | -0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `rows_written_per_turn` | 8.98 | 8.98 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 250 | `resume_ms` | 16.51 ms | 18.90 ms | +14.5% | +14.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `resume_warm_ms` | 6.177 ms | 5.931 ms | -4.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `resume_read_bytes` | 480.0 KB | 492.0 KB | +2.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `peak_mem` | 28.62 MB | 30.40 MB | +6.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `turn_ms_p50` | 5.126 ms | 3.795 ms | -26.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `turn_ms_mean` | 5.126 ms | 3.795 ms | -26.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `disk_bytes_after_close` | 5.0 KB | 5.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `durable_log_bytes_per_turn` | 13.39 KB/t | 13.39 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `rows_written_per_turn` | 3.00 | 3.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `resume_ms` | 2.799 ms | 2.939 ms | +5.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `resume_warm_ms` | 0.632 ms | 0.646 ms | +2.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `peak_mem` | 8.67 MB | 8.70 MB | +0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `turn_ms_p50` | 3.742 ms | 2.597 ms | -30.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `turn_ms_mean` | 3.864 ms | 2.721 ms | -29.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `disk_bytes_after_close` | 6.5 KB | 6.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `durable_log_bytes_per_turn` | 2.22 KB/t | 2.22 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `rows_written_per_turn` | 1.20 | 1.20 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `resume_ms` | 3.550 ms | 3.538 ms | -0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `resume_warm_ms` | 0.961 ms | 0.974 ms | +1.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `peak_mem` | 9.05 MB | 9.12 MB | +0.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `turn_ms_p50` | 4.008 ms | 4.043 ms | +0.9% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `turn_ms_mean` | 4.041 ms | 4.092 ms | +1.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `disk_bytes_after_close` | 21.5 KB | 21.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `durable_log_bytes_per_turn` | 1.16 KB/t | 1.16 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `rows_written_per_turn` | 1.02 | 1.02 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `resume_ms` | 10.42 ms | 10.50 ms | +0.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `resume_warm_ms` | 1.395 ms | 1.356 ms | -2.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `resume_read_bytes` | 24.0 KB | 24.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `peak_mem` | 9.89 MB | 9.82 MB | -0.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `turn_ms_p50` | 4.095 ms | 4.036 ms | -1.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `turn_ms_mean` | 4.143 ms | 4.079 ms | -1.5% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1000 | `disk_bytes_after_close` | 92.5 KB | 188.0 KB | +103.2% | +103.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `durable_log_bytes_per_turn` | 1.26 KB/t | 1.15 KB/t | -9.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `rows_written_per_turn` | 1.96 | 1.01 | -48.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `resume_ms` | 10.68 ms | 7.263 ms | -32.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `resume_warm_ms` | 1.407 ms | 0.985 ms | -30.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `resume_read_bytes` | 80.0 KB | 60.0 KB | -25.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `peak_mem` | 10.39 MB | 10.55 MB | +1.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `turn_ms_p50` | 1.935 ms | 1.923 ms | -0.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `turn_ms_mean` | 2.577 ms | 2.634 ms | +2.2% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 6400 | `disk_bytes_after_close` | 284.5 KB | 1.15 MB | +313.7% | +313.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `durable_log_bytes_per_turn` | 1.53 KB/t | 1.15 KB/t | -24.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `rows_written_per_turn` | 2.00 | 1.01 | -49.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `resume_ms` | 26.12 ms | 7.856 ms | -69.9% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `resume_warm_ms` | 2.306 ms | 1.026 ms | -55.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `resume_read_bytes` | 288.0 KB | 68.0 KB | -76.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `peak_mem` | 10.65 MB | 10.69 MB | +0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `turn_ms_p50` | 1.918 ms | 1.892 ms | -1.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `turn_ms_mean` | 2.348 ms | 2.370 ms | +0.9% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 10000 | `disk_bytes_after_close` | 409.5 KB | 1.79 MB | +348.0% | +348.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `durable_log_bytes_per_turn` | 1.67 KB/t | 1.15 KB/t | -31.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `rows_written_per_turn` | 2.00 | 1.01 | -49.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `resume_ms` | 59.79 ms | 15.09 ms | -74.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `resume_warm_ms` | 4.162 ms | 1.541 ms | -63.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `resume_read_bytes` | 404.0 KB | 88.0 KB | -78.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `peak_mem` | 12.10 MB | 10.59 MB | -12.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `turn_ms_p50` | 4.023 ms | 4.012 ms | -0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `turn_ms_mean` | 4.042 ms | 4.021 ms | -0.5% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 1000 | `disk_bytes_after_close` | 67.0 KB | 189.0 KB | +182.1% | +182.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `durable_log_bytes_per_turn` | 1.24 KB/t | 1.15 KB/t | -6.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `rows_written_per_turn` | 1.81 | 1.01 | -44.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `resume_ms` | 20.34 ms | 19.67 ms | -3.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `resume_warm_ms` | 4.423 ms | 4.121 ms | -6.8% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 1000 | `resume_read_bytes` | 68.0 KB | 96.0 KB | +41.2% | +41.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `peak_mem` | 10.50 MB | 10.64 MB | +1.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `turn_ms_p50` | 1.891 ms | 1.936 ms | +2.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `turn_ms_mean` | 2.601 ms | 2.834 ms | +9.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 5000 | `disk_bytes_after_close` | 209.0 KB | 934.0 KB | +346.9% | +346.9% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `durable_log_bytes_per_turn` | 1.52 KB/t | 1.16 KB/t | -23.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `rows_written_per_turn` | 1.97 | 1.01 | -48.9% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `resume_ms` | 35.02 ms | 20.37 ms | -41.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `resume_warm_ms` | 5.266 ms | 4.164 ms | -20.9% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `resume_read_bytes` | 208.0 KB | 92.0 KB | -55.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `peak_mem` | 10.78 MB | 10.76 MB | -0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `turn_ms_p50` | 1.861 ms | 1.860 ms | -0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `turn_ms_mean` | 2.235 ms | 2.322 ms | +3.9% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 10000 | `disk_bytes_after_close` | 386.5 KB | 1.82 MB | +382.5% | +382.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `durable_log_bytes_per_turn` | 1.84 KB/t | 1.16 KB/t | -37.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `rows_written_per_turn` | 1.99 | 1.01 | -49.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `resume_ms` | 53.68 ms | 20.49 ms | -61.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `resume_warm_ms` | 6.993 ms | 4.183 ms | -40.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `resume_read_bytes` | 388.0 KB | 96.0 KB | -75.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `peak_mem` | 12.16 MB | 10.86 MB | -10.6% |  |
