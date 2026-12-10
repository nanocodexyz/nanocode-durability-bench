# Durable Agent Frameworks Comparison on Workload W (2026-12-10)

Head-to-head Workload W (`SPEC.md`, 200K-token auto-compaction) run on the same Linux host across
four durable execution harnesses: Nanocode DO (`ts-do-gatelog`, `nanocode-ts@build-ab844bb` with
shipped `nanocode_resume.wasm`), Pi Durable (`pi-durable@1.8.0`), Tardigrade (`tardie@0.61.0`,
`clavia-labs/tardigrade@2b65ce2c6b`), and Vercel `durable-fx` (`libfx@0.0.18`, `@workflow/world-local@5.1.1`).

| Harness | N=100 Disk | N=250 Disk | N=1000 Disk | Rows Written / Turn (N=1000) | Mean Turn ms (N=100 -> N=250 -> N=1000) | Cold Resume ms (N=100 / N=250 / N=1000) |
|---|---:|---:|---:|---:|---:|---:|
| Nanocode DO (`build-ab844bb`) | 0.08 MB | 0.14 MB | 0.31 MB | 1.02 | 7.0 -> 5.4 -> 4.4 ms | 25.3 / 35.8 / 32.2 ms (28.6 ms @ 6.4K) |
| Pi Durable (`1.8.0`) | 0.69 MB | 1.56 MB | 5.89 MB | 148.2 | 14.8 -> 11.9 -> 10.3 ms | 75.9 / 72.2 / 85.1 ms |
| Tardigrade (`0.61.0`) | 2.79 MB | 6.96 MB | 27.28 MB | 78.0 | 26.5 -> 33.8 -> 70.5 ms (25.3->145.2) | 263.1 / 203.6 / 261.5 ms |
| Vercel `durable-fx` (`0.0.18`) | 9.96 MB | 46.96 MB | DNF (>1024t cap) | — (JSON files) | 37.2 -> 193.9 ms -> DNF | 218.4 / 453.1 ms / DNF |
