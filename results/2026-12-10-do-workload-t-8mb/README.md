# Workload T on Local workerd with Cloudflare's 8 MB SQLite Value Limit (2026-12-10)

Rerun of Workload T (250 turns, 24 tool calls/turn = 6,000 tool calls) for `pi-durable@1.8.0` and
`nanocode-ts@build-cd370a0` (`ts-do-gatelog`) on local `workerd` with the meter proxy value limit
set to Cloudflare's documented 8 MB (`8,000,000` B) SQLite string/BLOB/row ceiling
(https://developers.cloudflare.com/durable-objects/platform/limits) rather than the driver's
default 2 MiB (`2,097,152` B) check.

## Summary

| Arm | Synthetic 2.4 MiB Spikes | Tool Output Limits | Result | Rows Written / Turn | DB Size | Isolate Peak / Retained | Cold Resume |
|---|---|---|---|---:|---:|---:|---:|
| `ts-do-gatelog` (`build-cd370a0`) | Yes (every 10th turn) | Nanocode default | 250/250 OK | 8.05 | 1.50 MB | 36.7 / 24.8 MiB | 79.0 ms |
| `ts-do-gatelog` (`build-cd370a0`) | No (128 KiB bash) | Nanocode default | 250/250 OK | 8.05 | 0.64 MB | 23.0 / 12.6 MiB | 65.4 ms |
| `pi-do` (`pi-durable@1.8.0`) | Yes (every 10th turn) | Pi default (52 KB) | 250/250 OK | 1,072.9 | 112.3 MB | 98.4 / 7.7 MiB | 48.9 ms |
| `pi-do` (`pi-durable@1.8.0`) | No (128 KiB bash) | Driver 16 MiB lossless | 250/250 OK | 1,123.5 | 181.7 MB | 96.6 / 7.6 MiB | 56.9 ms |
| `pi-do` (`pi-durable@1.8.0`) | Yes (every 10th turn) | Driver 16 MiB lossless | Turn 9 model overflow | — (2.54 MiB accepted by workerd) | — | — | — |
