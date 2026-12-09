# Cold-Resume Optimization Bare-Metal Sweep (nanocode 361f0f1a1 / nanocode-ts 4200b2e1)

- **Host:** Bare-metal AMD EPYC 4484PX (12c/24t, 93.4 GiB RAM, NVMe, PostgreSQL 18.7, Node 24.23, workerd 1.20261201.1)
- **Commits:**
  - nanocodexyz/nanocode: 361f0f1a1d0e0ed868a1892dc43ad777fafe2cce (includes 19f738d6b, 7ede071df, 2dcccf5ba, 361f0f1a1)
  - nanocodexyz/nanocode-ts: 4200b2e1d26d6565e4d2b2c3606eea6eec444b0c
- **Sub-sweeps:**
  - w-default/: Workload W (N = 0, 1, 10, 100, 1000, 5000, 10000, 3 repeats) across nc-mem, nc-gatelog-sqlite-{strict,process}, nc-gatelog-pg-{strict,process}, ts-do-mem, ts-do-gatelog on the shipped default format (v6 + turn index).
  - w-v7/: Workload W (N = 1000, 5000, 10000, 3 repeats) with NC_SECTIONS=1 (opt-in v7 sectioned fold snapshots) on nc-gatelog-sqlite-strict and nc-gatelog-pg-strict.
  - workload-t/: Heavy parallel tool-calls Workload T (N = 1, 10, 50, 100, 250, plus N = 10 fsync trace) across nc-mem, nc-gatelog-sqlite-{strict,process}, nc-gatelog-pg-{strict,process}, ts-do-gatelog.