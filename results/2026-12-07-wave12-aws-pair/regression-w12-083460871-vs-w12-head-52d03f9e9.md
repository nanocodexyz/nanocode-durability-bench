## Multi-Dimensional Regression Gate: **FAIL**

- **Baseline:** `results/2026-12-07-wave12-aws-pair/w12-083460871` (CPU: AMD EPYC 7R13 48-Core Processor, DNFs: 0)
- **Candidate:** `results/2026-12-07-wave12-aws-pair/w12-head-52d03f9e9` (CPU: AMD EPYC 7R13 48-Core Processor, DNFs: 0)
- **Summary:** 449 passed, 147 regressed (>+10.0%), 0 waived, 0 skipped (schema diff), 0 hard failures (DNF / OOM / invariant).

### All Evaluated Cells

| Status | Arm | Workload | N | Metric | Baseline | Candidate | Delta | Note |
|---|---|---|---:|---|---:|---:|---:|---|
| PASS | `nc-gatelog-pg-process` | H | 1000 | `turn_ms_p50` | 1.517 ms | 1.553 ms | +2.4% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `turn_ms_mean` | 1.536 ms | 1.583 ms | +3.1% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `disk_bytes_after_close` | 760.0 KB | 816.0 KB | +7.4% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `durable_log_bytes_per_turn` | 977 B/t | 1013 B/t | +3.6% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `rows_written_per_turn` | 1.96 | 1.96 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `resume_ms` | 76.51 ms | 79.41 ms | +3.8% |  |
| **FAIL** | `nc-gatelog-pg-process` | H | 1000 | `resume_warm_ms` | 1.834 ms | 9.692 ms | +428.5% | +428.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | H | 1000 | `resume_read_bytes` | 152.0 KB | 200.0 KB | +31.6% | +31.6% > +10.0% |
| PASS | `nc-gatelog-pg-process` | H | 1000 | `peak_mem` | 9.54 MB | 9.37 MB | -1.8% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `turn_ms_p50` | 1.527 ms | 1.542 ms | +1.0% |  |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `turn_ms_mean` | 1.539 ms | 1.571 ms | +2.1% |  |
| **FAIL** | `nc-gatelog-pg-process` | H | 10000 | `disk_bytes_after_close` | 5.65 MB | 8.01 MB | +41.8% | +41.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | H | 10000 | `durable_log_bytes_per_turn` | 852 B/t | 1.43 KB/t | +72.4% | +72.4% > +10.0% |
| PASS | `nc-gatelog-pg-process` | H | 10000 | `rows_written_per_turn` | 1.99 | 1.99 | +0.0% |  |
| **FAIL** | `nc-gatelog-pg-process` | H | 10000 | `resume_ms` | 106.3 ms | 119.0 ms | +11.9% | +11.9% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | H | 10000 | `resume_warm_ms` | 5.501 ms | 7.838 ms | +42.5% | +42.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | H | 10000 | `resume_read_bytes` | 264.0 KB | 472.0 KB | +78.8% | +78.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | H | 10000 | `peak_mem` | 9.67 MB | 10.74 MB | +11.1% | +11.1% > +10.0% |
| PASS | `nc-gatelog-pg-process` | T | 1 | `turn_ms_p50` | 35.11 ms | 35.58 ms | +1.3% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `turn_ms_mean` | 35.11 ms | 35.58 ms | +1.3% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `disk_bytes_after_close` | 848.0 KB | 848.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `durable_log_bytes_per_turn` | 797.75 KB/t | 797.77 KB/t | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `rows_written_per_turn` | 10.00 | 10.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `resume_ms` | 68.42 ms | 66.96 ms | -2.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `resume_warm_ms` | 5.485 ms | 5.449 ms | -0.7% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `resume_read_bytes` | 464.0 KB | 464.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 1 | `peak_mem` | 10.74 MB | 10.76 MB | +0.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `turn_ms_p50` | 34.72 ms | 34.99 ms | +0.8% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `turn_ms_mean` | 40.17 ms | 40.32 ms | +0.4% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `disk_bytes_after_close` | 3.87 MB | 3.87 MB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `durable_log_bytes_per_turn` | 394.73 KB/t | 394.74 KB/t | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `rows_written_per_turn` | 15.20 | 15.20 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `resume_ms` | 68.74 ms | 53.52 ms | -22.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `resume_warm_ms` | 5.652 ms | 5.704 ms | +0.9% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `resume_read_bytes` | 464.0 KB | 464.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 10 | `peak_mem` | 21.77 MB | 20.43 MB | -6.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `turn_ms_p50` | 34.81 ms | 34.79 ms | -0.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `turn_ms_mean` | 39.97 ms | 40.05 ms | +0.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `disk_bytes_after_close` | 16.14 MB | 16.14 MB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `durable_log_bytes_per_turn` | 351.54 KB/t | 359.43 KB/t | +2.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `rows_written_per_turn` | 15.84 | 15.84 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `resume_ms` | 64.42 ms | 50.72 ms | -21.3% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `resume_warm_ms` | 5.722 ms | 5.818 ms | +1.7% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `resume_read_bytes` | 528.0 KB | 528.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 50 | `peak_mem` | 25.27 MB | 25.30 MB | +0.1% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `turn_ms_p50` | 34.85 ms | 35.15 ms | +0.8% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `turn_ms_mean` | 39.98 ms | 40.15 ms | +0.4% |  |
| **FAIL** | `nc-gatelog-pg-process` | T | 100 | `disk_bytes_after_close` | 2.81 MB | 31.52 MB | +1020.8% | +1020.8% > +10.0% |
| PASS | `nc-gatelog-pg-process` | T | 100 | `durable_log_bytes_per_turn` | 346.62 KB/t | 358.02 KB/t | +3.3% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `rows_written_per_turn` | 15.92 | 15.92 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `resume_ms` | 71.88 ms | 56.98 ms | -20.7% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `resume_warm_ms` | 5.829 ms | 6.074 ms | +4.2% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `resume_read_bytes` | 496.0 KB | 504.0 KB | +1.6% |  |
| PASS | `nc-gatelog-pg-process` | T | 100 | `peak_mem` | 26.06 MB | 25.47 MB | -2.3% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `turn_ms_p50` | 34.82 ms | 35.13 ms | +0.9% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `turn_ms_mean` | 39.80 ms | 40.08 ms | +0.7% |  |
| **FAIL** | `nc-gatelog-pg-process` | T | 250 | `disk_bytes_after_close` | 47.64 MB | 63.14 MB | +32.5% | +32.5% > +10.0% |
| PASS | `nc-gatelog-pg-process` | T | 250 | `durable_log_bytes_per_turn` | 343.60 KB/t | 344.86 KB/t | +0.4% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `rows_written_per_turn` | 15.97 | 15.97 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `resume_ms` | 60.58 ms | 63.20 ms | +4.3% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `resume_warm_ms` | 6.410 ms | 6.226 ms | -2.9% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `resume_read_bytes` | 528.0 KB | 536.0 KB | +1.5% |  |
| PASS | `nc-gatelog-pg-process` | T | 250 | `peak_mem` | 24.57 MB | 25.97 MB | +5.7% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `turn_ms_p50` | 3.830 ms | 3.934 ms | +2.7% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `turn_ms_mean` | 3.830 ms | 3.934 ms | +2.7% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `durable_log_bytes_per_turn` | 207.42 KB/t | 207.87 KB/t | +0.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `rows_written_per_turn` | 4.00 | 4.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `resume_ms` | 58.91 ms | 59.23 ms | +0.5% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `resume_warm_ms` | 1.120 ms | 1.016 ms | -9.3% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1 | `peak_mem` | 7.99 MB | 8.00 MB | +0.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `turn_ms_p50` | 1.052 ms | 1.050 ms | -0.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `turn_ms_mean` | 1.340 ms | 1.338 ms | -0.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `durable_log_bytes_per_turn` | 21.05 KB/t | 21.10 KB/t | +0.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `rows_written_per_turn` | 1.30 | 1.30 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `resume_ms` | 59.23 ms | 58.49 ms | -1.3% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `resume_warm_ms` | 1.392 ms | 1.437 ms | +3.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 10 | `peak_mem` | 8.21 MB | 8.14 MB | -0.9% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `turn_ms_p50` | 0.947 ms | 0.970 ms | +2.4% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `turn_ms_mean` | 0.987 ms | 1.019 ms | +3.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `disk_bytes_after_close` | 208.0 KB | 208.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `durable_log_bytes_per_turn` | 2.39 KB/t | 2.59 KB/t | +8.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `rows_written_per_turn` | 1.03 | 1.03 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `resume_ms` | 71.20 ms | 58.49 ms | -17.8% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `resume_warm_ms` | 1.600 ms | 1.564 ms | -2.3% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `resume_read_bytes` | 136.0 KB | 136.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 100 | `peak_mem` | 9.00 MB | 9.09 MB | +1.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `turn_ms_p50` | 0.999 ms | 1.010 ms | +1.1% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `turn_ms_mean` | 1.029 ms | 1.047 ms | +1.7% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 1000 | `disk_bytes_after_close` | 416.0 KB | 464.0 KB | +11.5% | +11.5% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `durable_log_bytes_per_turn` | 648 B/t | 661 B/t | +2.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `rows_written_per_turn` | 1.97 | 1.97 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `resume_ms` | 69.24 ms | 52.06 ms | -24.8% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 1000 | `resume_warm_ms` | 1.335 ms | 1.652 ms | +23.7% | +23.7% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 1000 | `resume_read_bytes` | 136.0 KB | 176.0 KB | +29.4% | +29.4% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 1000 | `peak_mem` | 9.47 MB | 9.47 MB | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `turn_ms_p50` | 0.997 ms | 1.022 ms | +2.5% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `turn_ms_mean` | 1.023 ms | 1.057 ms | +3.3% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 6400 | `disk_bytes_after_close` | 1.22 MB | 2.62 MB | +115.4% | +115.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 6400 | `durable_log_bytes_per_turn` | 458 B/t | 658 B/t | +43.9% | +43.9% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `rows_written_per_turn` | 2.01 | 2.01 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `resume_ms` | 68.46 ms | 61.83 ms | -9.7% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 6400 | `resume_warm_ms` | 1.371 ms | 2.260 ms | +64.8% | +64.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 6400 | `resume_read_bytes` | 136.0 KB | 272.0 KB | +100.0% | +100.0% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 6400 | `peak_mem` | 9.67 MB | 9.69 MB | +0.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `turn_ms_p50` | 0.997 ms | 1.019 ms | +2.2% |  |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `turn_ms_mean` | 1.025 ms | 1.061 ms | +3.5% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 10000 | `disk_bytes_after_close` | 2.22 MB | 4.96 MB | +123.6% | +123.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 10000 | `durable_log_bytes_per_turn` | 440 B/t | 752 B/t | +70.8% | +70.8% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `rows_written_per_turn` | 2.00 | 2.00 | +0.0% |  |
| **FAIL** | `nc-gatelog-pg-process` | W | 10000 | `resume_ms` | 76.34 ms | 87.95 ms | +15.2% | +15.2% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 10000 | `resume_warm_ms` | 1.770 ms | 3.373 ms | +90.6% | +90.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | W | 10000 | `resume_read_bytes` | 168.0 KB | 360.0 KB | +114.3% | +114.3% > +10.0% |
| PASS | `nc-gatelog-pg-process` | W | 10000 | `peak_mem` | 9.54 MB | 9.66 MB | +1.2% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `turn_ms_p50` | 0.961 ms | 0.982 ms | +2.2% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `turn_ms_mean` | 0.982 ms | 1.004 ms | +2.2% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 1000 | `disk_bytes_after_close` | 400.0 KB | 472.0 KB | +18.0% | +18.0% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `durable_log_bytes_per_turn` | 614 B/t | 649 B/t | +5.7% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `rows_written_per_turn` | 1.82 | 1.82 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `resume_ms` | 81.30 ms | 84.79 ms | +4.3% |  |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `resume_warm_ms` | 4.944 ms | 5.149 ms | +4.1% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 1000 | `resume_read_bytes` | 288.0 KB | 336.0 KB | +16.7% | +16.7% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 1000 | `peak_mem` | 9.52 MB | 9.44 MB | -0.8% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `turn_ms_p50` | 0.965 ms | 0.980 ms | +1.6% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `turn_ms_mean` | 0.984 ms | 1.002 ms | +1.8% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 5000 | `disk_bytes_after_close` | 1.03 MB | 1.66 MB | +60.6% | +60.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 5000 | `durable_log_bytes_per_turn` | 472 B/t | 708 B/t | +50.1% | +50.1% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `rows_written_per_turn` | 1.98 | 1.98 | +0.0% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `resume_ms` | 82.29 ms | 89.47 ms | +8.7% |  |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `resume_warm_ms` | 4.879 ms | 5.339 ms | +9.4% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 5000 | `resume_read_bytes` | 168.0 KB | 288.0 KB | +71.4% | +71.4% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 5000 | `peak_mem` | 9.60 MB | 9.73 MB | +1.3% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `turn_ms_p50` | 0.965 ms | 0.994 ms | +3.0% |  |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `turn_ms_mean` | 0.983 ms | 1.007 ms | +2.4% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 10000 | `disk_bytes_after_close` | 1.86 MB | 6.31 MB | +239.5% | +239.5% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 10000 | `durable_log_bytes_per_turn` | 470 B/t | 931 B/t | +98.2% | +98.2% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `rows_written_per_turn` | 2.00 | 2.00 | +0.0% |  |
| **FAIL** | `nc-gatelog-pg-process` | compact | 10000 | `resume_ms` | 80.85 ms | 94.89 ms | +17.4% | +17.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 10000 | `resume_warm_ms` | 4.803 ms | 6.090 ms | +26.8% | +26.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-process` | compact | 10000 | `resume_read_bytes` | 176.0 KB | 392.0 KB | +122.7% | +122.7% > +10.0% |
| PASS | `nc-gatelog-pg-process` | compact | 10000 | `peak_mem` | 9.66 MB | 9.91 MB | +2.6% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `turn_ms_p50` | 2.495 ms | 2.518 ms | +0.9% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `turn_ms_mean` | 2.526 ms | 2.558 ms | +1.3% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `disk_bytes_after_close` | 760.0 KB | 816.0 KB | +7.4% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `durable_log_bytes_per_turn` | 977 B/t | 1013 B/t | +3.6% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `rows_written_per_turn` | 1.96 | 1.96 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `resume_ms` | 76.19 ms | 79.75 ms | +4.7% |  |
| **FAIL** | `nc-gatelog-pg-strict` | H | 1000 | `resume_warm_ms` | 1.822 ms | 9.633 ms | +428.7% | +428.7% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | H | 1000 | `resume_read_bytes` | 152.0 KB | 200.0 KB | +31.6% | +31.6% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | H | 1000 | `peak_mem` | 9.56 MB | 9.38 MB | -1.8% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `turn_ms_p50` | 2.514 ms | 2.529 ms | +0.6% |  |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `turn_ms_mean` | 2.533 ms | 2.570 ms | +1.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | H | 10000 | `disk_bytes_after_close` | 5.66 MB | 8.01 MB | +41.6% | +41.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | H | 10000 | `durable_log_bytes_per_turn` | 855 B/t | 1.44 KB/t | +72.2% | +72.2% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | H | 10000 | `rows_written_per_turn` | 1.99 | 1.99 | +0.0% |  |
| **FAIL** | `nc-gatelog-pg-strict` | H | 10000 | `resume_ms` | 106.3 ms | 120.2 ms | +13.1% | +13.1% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | H | 10000 | `resume_warm_ms` | 5.614 ms | 7.260 ms | +29.3% | +29.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | H | 10000 | `resume_read_bytes` | 264.0 KB | 472.0 KB | +78.8% | +78.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | H | 10000 | `peak_mem` | 9.66 MB | 10.68 MB | +10.5% | +10.5% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `turn_ms_p50` | 39.62 ms | 40.23 ms | +1.6% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `turn_ms_mean` | 39.62 ms | 40.23 ms | +1.6% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `disk_bytes_after_close` | 848.0 KB | 848.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `durable_log_bytes_per_turn` | 798.70 KB/t | 797.73 KB/t | -0.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `rows_written_per_turn` | 10.00 | 10.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `resume_ms` | 68.71 ms | 68.11 ms | -0.9% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `resume_warm_ms` | 5.467 ms | 5.504 ms | +0.7% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `resume_read_bytes` | 464.0 KB | 464.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 1 | `peak_mem` | 10.66 MB | 10.76 MB | +1.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `turn_ms_p50` | 40.53 ms | 40.61 ms | +0.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `turn_ms_mean` | 46.22 ms | 46.02 ms | -0.4% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `disk_bytes_after_close` | 3.87 MB | 3.87 MB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `durable_log_bytes_per_turn` | 394.73 KB/t | 394.73 KB/t | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `rows_written_per_turn` | 15.20 | 15.20 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `resume_ms` | 69.86 ms | 69.05 ms | -1.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `resume_warm_ms` | 5.584 ms | 5.659 ms | +1.3% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `resume_read_bytes` | 464.0 KB | 464.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 10 | `peak_mem` | 21.81 MB | 20.21 MB | -7.3% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `turn_ms_p50` | 41.54 ms | 41.45 ms | -0.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `turn_ms_mean` | 46.57 ms | 46.69 ms | +0.3% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `disk_bytes_after_close` | 16.14 MB | 16.14 MB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `durable_log_bytes_per_turn` | 375.00 KB/t | 351.73 KB/t | -6.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `rows_written_per_turn` | 15.84 | 15.84 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `resume_ms` | 76.00 ms | 54.85 ms | -27.8% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `resume_warm_ms` | 6.062 ms | 5.904 ms | -2.6% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `resume_read_bytes` | 528.0 KB | 544.0 KB | +3.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 50 | `peak_mem` | 24.44 MB | 25.86 MB | +5.8% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `turn_ms_p50` | 41.55 ms | 39.54 ms | -4.8% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `turn_ms_mean` | 46.38 ms | 44.72 ms | -3.6% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 100 | `disk_bytes_after_close` | 12.62 MB | 31.52 MB | +149.7% | +149.7% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `durable_log_bytes_per_turn` | 346.85 KB/t | 346.59 KB/t | -0.1% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `rows_written_per_turn` | 15.92 | 15.92 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `resume_ms` | 65.69 ms | 60.25 ms | -8.3% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `resume_warm_ms` | 6.063 ms | 6.287 ms | +3.7% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `resume_read_bytes` | 576.0 KB | 504.0 KB | -12.5% |  |
| PASS | `nc-gatelog-pg-strict` | T | 100 | `peak_mem` | 25.10 MB | 26.20 MB | +4.4% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `turn_ms_p50` | 41.44 ms | 38.88 ms | -6.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `turn_ms_mean` | 46.29 ms | 44.16 ms | -4.6% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 250 | `disk_bytes_after_close` | 58.84 MB | 69.27 MB | +17.7% | +17.7% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `durable_log_bytes_per_turn` | 343.59 KB/t | 344.84 KB/t | +0.4% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `rows_written_per_turn` | 15.97 | 15.97 | +0.0% |  |
| **FAIL** | `nc-gatelog-pg-strict` | T | 250 | `resume_ms` | 58.19 ms | 67.39 ms | +15.8% | +15.8% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `resume_warm_ms` | 6.142 ms | 6.153 ms | +0.2% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `resume_read_bytes` | 528.0 KB | 536.0 KB | +1.5% |  |
| PASS | `nc-gatelog-pg-strict` | T | 250 | `peak_mem` | 24.77 MB | 24.53 MB | -1.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `turn_ms_p50` | 4.794 ms | 4.973 ms | +3.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `turn_ms_mean` | 4.794 ms | 4.973 ms | +3.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `durable_log_bytes_per_turn` | 207.37 KB/t | 207.88 KB/t | +0.2% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `rows_written_per_turn` | 4.00 | 4.00 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `resume_ms` | 59.13 ms | 58.08 ms | -1.8% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `resume_warm_ms` | 1.108 ms | 1.088 ms | -1.8% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1 | `peak_mem` | 8.04 MB | 7.96 MB | -1.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `turn_ms_p50` | 2.042 ms | 1.696 ms | -16.9% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `turn_ms_mean` | 2.319 ms | 1.989 ms | -14.2% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `disk_bytes_after_close` | 168.0 KB | 168.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `durable_log_bytes_per_turn` | 21.05 KB/t | 21.10 KB/t | +0.2% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `rows_written_per_turn` | 1.30 | 1.30 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `resume_ms` | 59.24 ms | 59.54 ms | +0.5% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `resume_warm_ms` | 1.421 ms | 1.425 ms | +0.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `resume_read_bytes` | 120.0 KB | 120.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10 | `peak_mem` | 8.30 MB | 8.23 MB | -0.9% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `turn_ms_p50` | 1.939 ms | 1.561 ms | -19.5% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `turn_ms_mean` | 1.985 ms | 1.612 ms | -18.8% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `disk_bytes_after_close` | 208.0 KB | 208.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `durable_log_bytes_per_turn` | 2.60 KB/t | 2.38 KB/t | -8.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `rows_written_per_turn` | 1.03 | 1.03 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `resume_ms` | 68.37 ms | 60.73 ms | -11.2% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `resume_warm_ms` | 1.665 ms | 1.582 ms | -5.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `resume_read_bytes` | 136.0 KB | 136.0 KB | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 100 | `peak_mem` | 9.03 MB | 8.98 MB | -0.5% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `turn_ms_p50` | 1.978 ms | 1.912 ms | -3.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `turn_ms_mean` | 2.013 ms | 1.861 ms | -7.6% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 1000 | `disk_bytes_after_close` | 368.0 KB | 464.0 KB | +26.1% | +26.1% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `durable_log_bytes_per_turn` | 650 B/t | 661 B/t | +1.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `rows_written_per_turn` | 1.97 | 1.97 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `resume_ms` | 66.19 ms | 52.78 ms | -20.3% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 1000 | `resume_warm_ms` | 1.357 ms | 1.647 ms | +21.4% | +21.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 1000 | `resume_read_bytes` | 136.0 KB | 328.0 KB | +141.2% | +141.2% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 1000 | `peak_mem` | 9.45 MB | 9.38 MB | -0.7% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `turn_ms_p50` | 1.978 ms | 2.000 ms | +1.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `turn_ms_mean` | 2.008 ms | 2.039 ms | +1.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 6400 | `disk_bytes_after_close` | 1.45 MB | 2.63 MB | +82.2% | +82.2% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 6400 | `durable_log_bytes_per_turn` | 481 B/t | 680 B/t | +41.2% | +41.2% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `rows_written_per_turn` | 2.01 | 2.01 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `resume_ms` | 68.50 ms | 58.20 ms | -15.0% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 6400 | `resume_warm_ms` | 1.365 ms | 2.257 ms | +65.3% | +65.3% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 6400 | `resume_read_bytes` | 136.0 KB | 272.0 KB | +100.0% | +100.0% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 6400 | `peak_mem` | 9.57 MB | 9.70 MB | +1.3% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `turn_ms_p50` | 1.982 ms | 2.003 ms | +1.1% |  |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `turn_ms_mean` | 2.008 ms | 2.051 ms | +2.1% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 10000 | `disk_bytes_after_close` | 2.22 MB | 4.96 MB | +123.6% | +123.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 10000 | `durable_log_bytes_per_turn` | 440 B/t | 754 B/t | +71.3% | +71.3% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `rows_written_per_turn` | 2.00 | 2.00 | +0.0% |  |
| **FAIL** | `nc-gatelog-pg-strict` | W | 10000 | `resume_ms` | 77.15 ms | 88.45 ms | +14.6% | +14.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 10000 | `resume_warm_ms` | 1.758 ms | 3.347 ms | +90.4% | +90.4% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | W | 10000 | `resume_read_bytes` | 168.0 KB | 376.0 KB | +123.8% | +123.8% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | W | 10000 | `peak_mem` | 9.53 MB | 9.67 MB | +1.5% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `turn_ms_p50` | 1.945 ms | 1.951 ms | +0.3% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `turn_ms_mean` | 1.964 ms | 1.973 ms | +0.5% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 1000 | `disk_bytes_after_close` | 400.0 KB | 472.0 KB | +18.0% | +18.0% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `durable_log_bytes_per_turn` | 671 B/t | 649 B/t | -3.3% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `rows_written_per_turn` | 1.82 | 1.82 | +0.0% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `resume_ms` | 81.39 ms | 84.75 ms | +4.1% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `resume_warm_ms` | 5.080 ms | 4.909 ms | -3.4% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 1000 | `resume_read_bytes` | 264.0 KB | 336.0 KB | +27.3% | +27.3% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 1000 | `peak_mem` | 9.41 MB | 9.55 MB | +1.4% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `turn_ms_p50` | 1.937 ms | 1.968 ms | +1.6% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `turn_ms_mean` | 1.954 ms | 1.986 ms | +1.6% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 5000 | `disk_bytes_after_close` | 1016.0 KB | 2.00 MB | +101.6% | +101.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 5000 | `durable_log_bytes_per_turn` | 468 B/t | 708 B/t | +51.2% | +51.2% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `rows_written_per_turn` | 1.98 | 1.98 | +0.0% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 5000 | `resume_ms` | 81.42 ms | 90.49 ms | +11.1% | +11.1% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `resume_warm_ms` | 4.926 ms | 5.286 ms | +7.3% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 5000 | `resume_read_bytes` | 176.0 KB | 592.0 KB | +236.4% | +236.4% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 5000 | `peak_mem` | 9.50 MB | 9.75 MB | +2.6% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `turn_ms_p50` | 1.947 ms | 1.969 ms | +1.1% |  |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `turn_ms_mean` | 1.965 ms | 1.981 ms | +0.8% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 10000 | `disk_bytes_after_close` | 1.97 MB | 6.31 MB | +220.6% | +220.6% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 10000 | `durable_log_bytes_per_turn` | 462 B/t | 1.03 KB/t | +129.3% | +129.3% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `rows_written_per_turn` | 2.00 | 2.00 | +0.0% |  |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 10000 | `resume_ms` | 80.60 ms | 94.95 ms | +17.8% | +17.8% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 10000 | `resume_warm_ms` | 4.900 ms | 6.172 ms | +26.0% | +26.0% > +10.0% |
| **FAIL** | `nc-gatelog-pg-strict` | compact | 10000 | `resume_read_bytes` | 160.0 KB | 392.0 KB | +145.0% | +145.0% > +10.0% |
| PASS | `nc-gatelog-pg-strict` | compact | 10000 | `peak_mem` | 9.66 MB | 9.84 MB | +1.9% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `turn_ms_mean` | 1271.5 ms | 1271.3 ms | -0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `disk_bytes_after_close` | 75.0 KB | 75.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `durable_log_bytes_per_turn` | 118.40 KB/t | 118.40 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `rows_written_per_turn` | 3.40 | 3.40 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 5 | `peak_mem` | 18.18 MB | 18.25 MB | +0.4% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `turn_ms_mean` | 15.91 ms | 15.74 ms | -1.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `disk_bytes_after_close` | 125.0 KB | 125.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `durable_log_bytes_per_turn` | 132.40 KB/t | 132.40 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `rows_written_per_turn` | 5.00 | 5.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | F | 10 | `peak_mem` | 34.10 MB | 33.95 MB | -0.4% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `turn_ms_p50` | 1.476 ms | 1.488 ms | +0.8% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `turn_ms_mean` | 1.487 ms | 1.509 ms | +1.5% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `disk_bytes_after_close` | 577.5 KB | 588.0 KB | +1.8% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `durable_log_bytes_per_turn` | 2.40 KB/t | 2.46 KB/t | +2.5% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `resume_ms` | 15.38 ms | 16.21 ms | +5.4% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 1000 | `resume_warm_ms` | 1.504 ms | 7.805 ms | +418.9% | +418.9% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 1000 | `resume_read_bytes` | 88.0 KB | 140.0 KB | +59.1% | +59.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | H | 1000 | `peak_mem` | 10.70 MB | 10.53 MB | -1.6% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `turn_ms_p50` | 1.488 ms | 1.496 ms | +0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `turn_ms_mean` | 1.500 ms | 1.532 ms | +2.1% |  |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `disk_bytes_after_close` | 5.64 MB | 5.76 MB | +2.1% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 10000 | `durable_log_bytes_per_turn` | 2.41 KB/t | 3.11 KB/t | +28.7% | +28.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | H | 10000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.3% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 10000 | `resume_ms` | 43.71 ms | 51.08 ms | +16.9% | +16.9% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 10000 | `resume_warm_ms` | 5.036 ms | 7.101 ms | +41.0% | +41.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 10000 | `resume_read_bytes` | 192.0 KB | 380.0 KB | +97.9% | +97.9% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | H | 10000 | `peak_mem` | 10.79 MB | 12.12 MB | +12.4% | +12.4% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `turn_ms_p50` | 31.95 ms | 31.70 ms | -0.8% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `turn_ms_mean` | 31.95 ms | 31.70 ms | -0.8% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `disk_bytes_after_close` | 559.0 KB | 559.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `durable_log_bytes_per_turn` | 2100.00 KB/t | 2100.00 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `rows_written_per_turn` | 6.00 | 6.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `resume_ms` | 11.34 ms | 11.83 ms | +4.3% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `resume_warm_ms` | 5.600 ms | 5.569 ms | -0.6% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `resume_read_bytes` | 368.0 KB | 368.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 1 | `peak_mem` | 11.05 MB | 10.93 MB | -1.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `turn_ms_p50` | 35.40 ms | 35.49 ms | +0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `turn_ms_mean` | 40.61 ms | 40.49 ms | -0.3% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `disk_bytes_after_close` | 1.42 MB | 1.42 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `durable_log_bytes_per_turn` | 482.00 KB/t | 482.00 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `rows_written_per_turn` | 8.60 | 8.60 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 10 | `resume_ms` | 11.76 ms | 15.74 ms | +33.8% | +33.8% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `resume_warm_ms` | 5.469 ms | 5.477 ms | +0.1% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 10 | `resume_read_bytes` | 392.0 KB | 444.0 KB | +13.3% | +13.3% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 10 | `peak_mem` | 21.47 MB | 21.77 MB | +1.4% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `turn_ms_p50` | 35.43 ms | 35.37 ms | -0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `turn_ms_mean` | 41.23 ms | 41.03 ms | -0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `disk_bytes_after_close` | 1.44 MB | 1.44 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `durable_log_bytes_per_turn` | 97.68 KB/t | 97.68 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `rows_written_per_turn` | 8.92 | 8.92 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `resume_ms` | 22.08 ms | 20.52 ms | -7.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `resume_warm_ms` | 5.561 ms | 5.574 ms | +0.2% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 50 | `resume_read_bytes` | 416.0 KB | 524.0 KB | +26.0% | +26.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 50 | `peak_mem` | 26.73 MB | 24.84 MB | -7.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `turn_ms_p50` | 35.63 ms | 35.46 ms | -0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `turn_ms_mean` | 41.26 ms | 41.27 ms | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `disk_bytes_after_close` | 1.44 MB | 1.44 MB | +0.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `durable_log_bytes_per_turn` | 49.72 KB/t | 49.76 KB/t | +0.1% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `rows_written_per_turn` | 8.96 | 8.96 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 100 | `resume_ms` | 27.79 ms | 32.12 ms | +15.6% | +15.6% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `resume_warm_ms` | 5.764 ms | 5.838 ms | +1.3% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `resume_read_bytes` | 540.0 KB | 572.0 KB | +5.9% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 100 | `peak_mem` | 29.09 MB | 28.61 MB | -1.7% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `turn_ms_p50` | 35.77 ms | 35.77 ms | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `turn_ms_mean` | 41.43 ms | 41.58 ms | +0.4% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `disk_bytes_after_close` | 1.47 MB | 1.48 MB | +0.5% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `durable_log_bytes_per_turn` | 20.02 KB/t | 20.16 KB/t | +0.7% |  |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `rows_written_per_turn` | 8.98 | 8.98 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 250 | `resume_ms` | 17.76 ms | 28.08 ms | +58.1% | +58.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | T | 250 | `resume_warm_ms` | 5.950 ms | 6.183 ms | +3.9% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 250 | `resume_read_bytes` | 468.0 KB | 720.0 KB | +53.8% | +53.8% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | T | 250 | `peak_mem` | 27.17 MB | 30.08 MB | +10.7% | +10.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `turn_ms_p50` | 1.962 ms | 1.897 ms | -3.3% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `turn_ms_mean` | 1.962 ms | 1.897 ms | -3.3% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `disk_bytes_after_close` | 5.0 KB | 5.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `durable_log_bytes_per_turn` | 13.39 KB/t | 13.39 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `rows_written_per_turn` | 3.00 | 3.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `resume_ms` | 2.906 ms | 2.948 ms | +1.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `resume_warm_ms` | 0.633 ms | 0.728 ms | +15.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1 | `peak_mem` | 8.68 MB | 8.70 MB | +0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `turn_ms_p50` | 0.882 ms | 0.894 ms | +1.4% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `turn_ms_mean` | 0.984 ms | 0.972 ms | -1.2% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `disk_bytes_after_close` | 6.5 KB | 6.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `durable_log_bytes_per_turn` | 2.22 KB/t | 2.22 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `rows_written_per_turn` | 1.20 | 1.20 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `resume_ms` | 3.456 ms | 3.616 ms | +4.6% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `resume_warm_ms` | 0.961 ms | 0.953 ms | -0.8% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10 | `peak_mem` | 9.21 MB | 9.23 MB | +0.2% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `turn_ms_p50` | 0.895 ms | 0.910 ms | +1.7% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `turn_ms_mean` | 0.913 ms | 0.931 ms | +2.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `disk_bytes_after_close` | 21.5 KB | 21.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `durable_log_bytes_per_turn` | 1.16 KB/t | 1.16 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `rows_written_per_turn` | 1.02 | 1.02 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `resume_ms` | 10.22 ms | 10.32 ms | +1.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `resume_warm_ms` | 1.344 ms | 1.328 ms | -1.2% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `resume_read_bytes` | 24.0 KB | 24.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 100 | `peak_mem` | 9.88 MB | 9.95 MB | +0.7% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `turn_ms_p50` | 0.939 ms | 0.956 ms | +1.8% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `turn_ms_mean` | 0.965 ms | 0.985 ms | +2.1% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `disk_bytes_after_close` | 188.0 KB | 204.5 KB | +8.8% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `durable_log_bytes_per_turn` | 1.15 KB/t | 1.22 KB/t | +6.0% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.2% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 1000 | `resume_ms` | 7.309 ms | 11.12 ms | +52.1% | +52.1% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 1000 | `resume_warm_ms` | 1.029 ms | 1.389 ms | +35.0% | +35.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 1000 | `resume_read_bytes` | 60.0 KB | 100.0 KB | +66.7% | +66.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 1000 | `peak_mem` | 10.46 MB | 10.56 MB | +0.9% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `turn_ms_p50` | 0.945 ms | 0.959 ms | +1.5% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `turn_ms_mean` | 0.970 ms | 0.998 ms | +2.9% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 6400 | `disk_bytes_after_close` | 1.15 MB | 1.32 MB | +15.3% | +15.3% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 6400 | `durable_log_bytes_per_turn` | 1.15 KB/t | 1.55 KB/t | +34.8% | +34.8% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `rows_written_per_turn` | 1.01 | 1.01 | +0.3% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 6400 | `resume_ms` | 7.927 ms | 24.02 ms | +203.0% | +203.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 6400 | `resume_warm_ms` | 1.020 ms | 2.103 ms | +106.2% | +106.2% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 6400 | `resume_read_bytes` | 68.0 KB | 236.0 KB | +247.1% | +247.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 6400 | `peak_mem` | 10.68 MB | 10.87 MB | +1.7% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `turn_ms_p50` | 0.944 ms | 0.965 ms | +2.2% |  |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `turn_ms_mean` | 0.967 ms | 1.008 ms | +4.2% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 10000 | `disk_bytes_after_close` | 1.79 MB | 2.05 MB | +14.6% | +14.6% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 10000 | `durable_log_bytes_per_turn` | 1.15 KB/t | 1.73 KB/t | +50.6% | +50.6% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.3% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 10000 | `resume_ms` | 16.43 ms | 46.16 ms | +180.9% | +180.9% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 10000 | `resume_warm_ms` | 1.563 ms | 3.571 ms | +128.5% | +128.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | W | 10000 | `resume_read_bytes` | 88.0 KB | 500.0 KB | +468.2% | +468.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | W | 10000 | `peak_mem` | 10.59 MB | 10.82 MB | +2.1% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `turn_ms_p50` | 0.909 ms | 0.924 ms | +1.7% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `turn_ms_mean` | 0.925 ms | 0.940 ms | +1.6% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `disk_bytes_after_close` | 189.0 KB | 198.0 KB | +4.8% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `durable_log_bytes_per_turn` | 1.15 KB/t | 1.22 KB/t | +6.0% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.3% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 1000 | `resume_ms` | 19.68 ms | 23.76 ms | +20.7% | +20.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `resume_warm_ms` | 4.057 ms | 4.399 ms | +8.4% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 1000 | `resume_read_bytes` | 96.0 KB | 136.0 KB | +41.7% | +41.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 1000 | `peak_mem` | 10.52 MB | 10.70 MB | +1.6% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `turn_ms_p50` | 0.934 ms | 0.927 ms | -0.7% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `turn_ms_mean` | 0.950 ms | 0.945 ms | -0.5% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 5000 | `disk_bytes_after_close` | 934.0 KB | 1.00 MB | +10.1% | +10.1% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 5000 | `durable_log_bytes_per_turn` | 1.16 KB/t | 1.58 KB/t | +36.4% | +36.4% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.5% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 5000 | `resume_ms` | 19.84 ms | 36.31 ms | +83.0% | +83.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 5000 | `resume_warm_ms` | 4.157 ms | 4.608 ms | +10.8% | +10.8% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 5000 | `resume_read_bytes` | 92.0 KB | 244.0 KB | +165.2% | +165.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 5000 | `peak_mem` | 10.75 MB | 10.90 MB | +1.5% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `turn_ms_p50` | 0.916 ms | 0.925 ms | +1.0% |  |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `turn_ms_mean` | 0.930 ms | 0.944 ms | +1.5% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 10000 | `disk_bytes_after_close` | 1.82 MB | 2.05 MB | +12.4% | +12.4% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 10000 | `durable_log_bytes_per_turn` | 1.16 KB/t | 1.94 KB/t | +67.2% | +67.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.5% |  |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 10000 | `resume_ms` | 20.26 ms | 58.12 ms | +186.8% | +186.8% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 10000 | `resume_warm_ms` | 4.042 ms | 6.092 ms | +50.7% | +50.7% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-process` | compact | 10000 | `resume_read_bytes` | 96.0 KB | 840.0 KB | +775.0% | +775.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-process` | compact | 10000 | `peak_mem` | 10.87 MB | 11.21 MB | +3.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `turn_ms_mean` | 1281.1 ms | 1281.1 ms | -0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `disk_bytes_after_close` | 75.0 KB | 75.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `durable_log_bytes_per_turn` | 131.20 KB/t | 131.20 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `rows_written_per_turn` | 3.40 | 3.40 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 5 | `peak_mem` | 18.25 MB | 18.35 MB | +0.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `turn_ms_mean` | 24.75 ms | 23.20 ms | -6.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `disk_bytes_after_close` | 125.0 KB | 125.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `durable_log_bytes_per_turn` | 145.20 KB/t | 145.20 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `rows_written_per_turn` | 5.00 | 5.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | F | 10 | `peak_mem` | 34.10 MB | 34.06 MB | -0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `turn_ms_p50` | 4.355 ms | 4.336 ms | -0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `turn_ms_mean` | 4.408 ms | 4.407 ms | -0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `disk_bytes_after_close` | 577.5 KB | 587.5 KB | +1.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `durable_log_bytes_per_turn` | 2.40 KB/t | 2.46 KB/t | +2.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.2% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 1000 | `resume_ms` | 14.98 ms | 16.88 ms | +12.7% | +12.7% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 1000 | `resume_warm_ms` | 1.489 ms | 7.823 ms | +425.4% | +425.4% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 1000 | `resume_read_bytes` | 88.0 KB | 144.0 KB | +63.6% | +63.6% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | H | 1000 | `peak_mem` | 10.60 MB | 10.53 MB | -0.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `turn_ms_p50` | 2.444 ms | 2.454 ms | +0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `turn_ms_mean` | 2.665 ms | 2.713 ms | +1.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `disk_bytes_after_close` | 5.65 MB | 5.77 MB | +2.1% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 10000 | `durable_log_bytes_per_turn` | 2.41 KB/t | 3.11 KB/t | +28.7% | +28.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.3% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 10000 | `resume_ms` | 43.73 ms | 50.59 ms | +15.7% | +15.7% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 10000 | `resume_warm_ms` | 5.334 ms | 7.491 ms | +40.4% | +40.4% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | H | 10000 | `resume_read_bytes` | 192.0 KB | 384.0 KB | +100.0% | +100.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | H | 10000 | `peak_mem` | 10.77 MB | 10.88 MB | +1.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `turn_ms_p50` | 42.68 ms | 43.21 ms | +1.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `turn_ms_mean` | 42.68 ms | 43.21 ms | +1.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `disk_bytes_after_close` | 559.0 KB | 559.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `durable_log_bytes_per_turn` | 2120.00 KB/t | 2120.00 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `rows_written_per_turn` | 6.00 | 6.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `resume_ms` | 11.62 ms | 11.45 ms | -1.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `resume_warm_ms` | 5.647 ms | 5.630 ms | -0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `resume_read_bytes` | 368.0 KB | 368.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 1 | `peak_mem` | 11.03 MB | 11.07 MB | +0.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `turn_ms_p50` | 49.41 ms | 49.71 ms | +0.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `turn_ms_mean` | 53.61 ms | 53.79 ms | +0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `disk_bytes_after_close` | 1.42 MB | 1.42 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `durable_log_bytes_per_turn` | 680.80 KB/t | 680.80 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `rows_written_per_turn` | 8.60 | 8.60 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 10 | `resume_ms` | 11.62 ms | 15.62 ms | +34.4% | +34.4% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `resume_warm_ms` | 5.483 ms | 5.480 ms | -0.1% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 10 | `resume_read_bytes` | 392.0 KB | 444.0 KB | +13.3% | +13.3% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 10 | `peak_mem` | 21.96 MB | 22.21 MB | +1.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `turn_ms_p50` | 42.03 ms | 42.48 ms | +1.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `turn_ms_mean` | 49.36 ms | 48.70 ms | -1.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `disk_bytes_after_close` | 1.44 MB | 1.44 MB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `durable_log_bytes_per_turn` | 522.64 KB/t | 523.52 KB/t | +0.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `rows_written_per_turn` | 8.92 | 8.92 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `resume_ms` | 21.44 ms | 20.65 ms | -3.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `resume_warm_ms` | 5.818 ms | 5.524 ms | -5.1% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 50 | `resume_read_bytes` | 424.0 KB | 524.0 KB | +23.6% | +23.6% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 50 | `peak_mem` | 25.63 MB | 26.36 MB | +2.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `turn_ms_p50` | 41.86 ms | 42.00 ms | +0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `turn_ms_mean` | 48.68 ms | 48.67 ms | -0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `disk_bytes_after_close` | 1.44 MB | 1.44 MB | +0.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `durable_log_bytes_per_turn` | 502.80 KB/t | 502.92 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `rows_written_per_turn` | 8.96 | 8.96 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 100 | `resume_ms` | 30.80 ms | 34.95 ms | +13.4% | +13.4% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `resume_warm_ms` | 5.845 ms | 5.980 ms | +2.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `resume_read_bytes` | 528.0 KB | 572.0 KB | +8.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 100 | `peak_mem` | 28.81 MB | 27.31 MB | -5.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `turn_ms_p50` | 41.33 ms | 41.92 ms | +1.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `turn_ms_mean` | 47.86 ms | 47.98 ms | +0.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `disk_bytes_after_close` | 1.47 MB | 1.48 MB | +0.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `durable_log_bytes_per_turn` | 494.43 KB/t | 495.76 KB/t | +0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `rows_written_per_turn` | 8.98 | 8.98 | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 250 | `resume_ms` | 18.90 ms | 25.42 ms | +34.5% | +34.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `resume_warm_ms` | 5.931 ms | 6.035 ms | +1.8% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | T | 250 | `resume_read_bytes` | 492.0 KB | 648.0 KB | +31.7% | +31.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | T | 250 | `peak_mem` | 30.40 MB | 28.77 MB | -5.4% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1 | `turn_ms_p50` | 3.795 ms | 5.235 ms | +37.9% | +37.9% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1 | `turn_ms_mean` | 3.795 ms | 5.235 ms | +37.9% | +37.9% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `disk_bytes_after_close` | 5.0 KB | 5.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `durable_log_bytes_per_turn` | 13.39 KB/t | 13.39 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `rows_written_per_turn` | 3.00 | 3.00 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `resume_ms` | 2.939 ms | 3.081 ms | +4.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `resume_warm_ms` | 0.646 ms | 0.635 ms | -1.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1 | `peak_mem` | 8.70 MB | 8.73 MB | +0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `turn_ms_p50` | 2.597 ms | 2.714 ms | +4.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `turn_ms_mean` | 2.721 ms | 2.778 ms | +2.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `disk_bytes_after_close` | 6.5 KB | 6.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `durable_log_bytes_per_turn` | 2.22 KB/t | 2.22 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `rows_written_per_turn` | 1.20 | 1.20 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `resume_ms` | 3.538 ms | 3.537 ms | -0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `resume_warm_ms` | 0.974 ms | 0.972 ms | -0.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `resume_read_bytes` | 8.0 KB | 8.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10 | `peak_mem` | 9.12 MB | 9.25 MB | +1.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `turn_ms_p50` | 4.043 ms | 4.005 ms | -0.9% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `turn_ms_mean` | 4.092 ms | 4.037 ms | -1.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `disk_bytes_after_close` | 21.5 KB | 21.5 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `durable_log_bytes_per_turn` | 1.16 KB/t | 1.16 KB/t | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `rows_written_per_turn` | 1.02 | 1.02 | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `resume_ms` | 10.50 ms | 10.75 ms | +2.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `resume_warm_ms` | 1.356 ms | 1.370 ms | +1.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `resume_read_bytes` | 24.0 KB | 24.0 KB | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 100 | `peak_mem` | 9.82 MB | 9.93 MB | +1.1% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `turn_ms_p50` | 4.036 ms | 4.172 ms | +3.4% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `turn_ms_mean` | 4.079 ms | 4.227 ms | +3.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `disk_bytes_after_close` | 188.0 KB | 204.5 KB | +8.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `durable_log_bytes_per_turn` | 1.15 KB/t | 1.22 KB/t | +6.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.2% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1000 | `resume_ms` | 7.263 ms | 11.29 ms | +55.5% | +55.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1000 | `resume_warm_ms` | 0.985 ms | 1.422 ms | +44.4% | +44.4% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 1000 | `resume_read_bytes` | 60.0 KB | 100.0 KB | +66.7% | +66.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 1000 | `peak_mem` | 10.55 MB | 10.38 MB | -1.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `turn_ms_p50` | 1.923 ms | 1.942 ms | +1.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `turn_ms_mean` | 2.634 ms | 2.634 ms | +0.0% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 6400 | `disk_bytes_after_close` | 1.15 MB | 1.32 MB | +15.3% | +15.3% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 6400 | `durable_log_bytes_per_turn` | 1.15 KB/t | 1.55 KB/t | +34.8% | +34.8% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `rows_written_per_turn` | 1.01 | 1.01 | +0.3% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 6400 | `resume_ms` | 7.856 ms | 23.36 ms | +197.3% | +197.3% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 6400 | `resume_warm_ms` | 1.026 ms | 2.142 ms | +108.8% | +108.8% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 6400 | `resume_read_bytes` | 68.0 KB | 236.0 KB | +247.1% | +247.1% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 6400 | `peak_mem` | 10.69 MB | 10.85 MB | +1.5% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `turn_ms_p50` | 1.892 ms | 1.917 ms | +1.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `turn_ms_mean` | 2.370 ms | 2.399 ms | +1.2% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 10000 | `disk_bytes_after_close` | 1.79 MB | 2.05 MB | +14.6% | +14.6% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 10000 | `durable_log_bytes_per_turn` | 1.15 KB/t | 1.73 KB/t | +50.5% | +50.5% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | W | 10000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.3% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 10000 | `resume_ms` | 15.09 ms | 45.67 ms | +202.6% | +202.6% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 10000 | `resume_warm_ms` | 1.541 ms | 3.595 ms | +133.3% | +133.3% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 10000 | `resume_read_bytes` | 88.0 KB | 500.0 KB | +468.2% | +468.2% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | W | 10000 | `peak_mem` | 10.59 MB | 12.18 MB | +15.0% | +15.0% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `turn_ms_p50` | 4.012 ms | 4.013 ms | +0.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `turn_ms_mean` | 4.021 ms | 4.029 ms | +0.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `disk_bytes_after_close` | 189.0 KB | 198.0 KB | +4.8% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `durable_log_bytes_per_turn` | 1.15 KB/t | 1.22 KB/t | +6.0% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.3% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 1000 | `resume_ms` | 19.67 ms | 23.77 ms | +20.8% | +20.8% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `resume_warm_ms` | 4.121 ms | 4.360 ms | +5.8% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 1000 | `resume_read_bytes` | 96.0 KB | 136.0 KB | +41.7% | +41.7% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 1000 | `peak_mem` | 10.64 MB | 10.57 MB | -0.7% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `turn_ms_p50` | 1.936 ms | 1.912 ms | -1.2% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `turn_ms_mean` | 2.834 ms | 2.704 ms | -4.6% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 5000 | `disk_bytes_after_close` | 934.0 KB | 1.00 MB | +10.1% | +10.1% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 5000 | `durable_log_bytes_per_turn` | 1.16 KB/t | 1.58 KB/t | +36.4% | +36.4% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.5% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 5000 | `resume_ms` | 20.37 ms | 35.99 ms | +76.7% | +76.7% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 5000 | `resume_warm_ms` | 4.164 ms | 4.790 ms | +15.0% | +15.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 5000 | `resume_read_bytes` | 92.0 KB | 244.0 KB | +165.2% | +165.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 5000 | `peak_mem` | 10.76 MB | 10.93 MB | +1.6% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `turn_ms_p50` | 1.860 ms | 1.866 ms | +0.3% |  |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `turn_ms_mean` | 2.322 ms | 2.282 ms | -1.7% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 10000 | `disk_bytes_after_close` | 1.82 MB | 2.05 MB | +12.4% | +12.4% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 10000 | `durable_log_bytes_per_turn` | 1.16 KB/t | 1.94 KB/t | +67.2% | +67.2% > +10.0% |
| PASS | `nc-gatelog-sqlite-strict` | compact | 10000 | `rows_written_per_turn` | 1.01 | 1.01 | +0.5% |  |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 10000 | `resume_ms` | 20.49 ms | 58.60 ms | +186.0% | +186.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 10000 | `resume_warm_ms` | 4.183 ms | 6.171 ms | +47.5% | +47.5% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 10000 | `resume_read_bytes` | 96.0 KB | 840.0 KB | +775.0% | +775.0% > +10.0% |
| **FAIL** | `nc-gatelog-sqlite-strict` | compact | 10000 | `peak_mem` | 10.86 MB | 12.15 MB | +11.9% | +11.9% > +10.0% |
