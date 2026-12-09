# Same-Box Bare-Metal EPYC 4484PX Sweep (nanocode af9803d97 + nanocode-ts 89b4bf1cb + Pi 1.8.0)

- **Host:** Dedicated bare-metal AMD EPYC 4484PX (12 cores / 24 threads, 93.4 GiB RAM, NVMe, PostgreSQL 18.7, Node v24.23.0, workerd) via f4-metal-small (FRA2).
- **Arms & Commits (N = 1, 10, 100, 1000, 5000, 10000):**
  - nanocode-ts@89b4bf1cb (sdk@0657a945c): ts-cf-worker-warm (production Worker + Durable Object; ts-worker-1k, ts-worker-10k)
  - pi-durable@1.8.0: pi-do and pi-sqlite-strict (pi-1.8.0-1k, pi-1.8.0-10k)
  - nanocode@af9803d97:
    - nc-gatelog-sqlite-strict and nc-gatelog-pg-strict (NC_SECTIONS=1 NC_TURNS=1, v7 sectioned fold snapshots + turn index; nc-v7-turns-1k, nc-v7-turns-10k)
    - nc-gatelog-sqlite-strict-v8w and nc-gatelog-pg-strict-v8w (NC_SECTIONS=1 NC_SNAPSHOT_WRITE=8, v8 chunked snapshots A/B sweep; nc-v8-all)
