# Cold-resume bisect, nanocode-ts WASM swap, native in-memory floor

One fresh box, `baremetal-epyc-07` (AMD EPYC 4484PX, 24 CPUs, Ubuntu 24.04, Postgres 18 on 5544), deleted after the run. Every number below was measured on it, with nothing else running.

## 1. Cold resume at N = 6,400: first bad commit is nanocode 6cfe6add9

Regression under test: sqlite-strict resume 5.12 -> 13.2 ms and sqlite-process 4.38 -> 12.6 ms between 48eee2715 and 8e5adef2c (#228).

**First bad: [`6cfe6add9`](https://github.com/nanocodexyz/nanocode/commit/6cfe6add98ff5a73150722fcd6e46e854605f353)**, "fix(gates): keep every prompt ID across compactions so compacted turns read back and reposts do not rerun". It is the first bad commit for both arms. Its parent `a1b8dfaa8` is good.

Method: `bench.sh --turns 6400 --repeats 3 --modes run,resume` on the two SQLite arms, per commit. Each binary was copied into `nanocode-driver/bin/nanocode-driver` so bench.sh's warm list warms it (`bisect_run.sh`). Per-commit rows are in `bisect/<sha>.jsonl`.

| commit | strict resume ms | process resume ms | session_open ms | SQL bytes read on resume |
|---|---|---|---|---|
| 48eee2715 (range start) | 4.18 / 4.31 / 4.01 | 4.77 / 4.59 / 4.38 | 3.4-3.9 | 9,408 |
| 4be2e0a6a | 4.02 / 3.78 / 3.96 | 3.72 / 4.07 / 3.78 | 3.1-3.4 | 8,278 |
| a1b8dfaa8 (parent) | 4.01 / 3.63 / 3.84 | 3.74 / 3.56 / 3.57 | 3.0-3.3 | 8,280 |
| **6cfe6add9** | **13.67 / 12.77 / 13.43** | **13.16 / 12.89 / 13.14** | **12.0-12.7** | **122,707** |
| 30e8fbff0, 2be9abc64, 6d100f6d0, 4bb94a1d4, 8e5adef2c | 12.7-13.8 | 12.7-13.8 | about 12-13 | 122.7 KB |

The rows read stay at 44 and store_open stays at about 0.41 ms. All of the added time is in session_open, and the bytes read grow 15x.

Mechanism: `GateSession::compact` (crates/runtime/gates/src/compact.rs) now gathers `prompts_seen()`, every prompt ClientId the session has ever seen. `Writer::compact` writes that list into each compaction frame as an `Entry::Seen`, so `GateLog::compacted_away` can still answer `task.seen(prompt_id)` for request IDs that were compacted away. The list has no bound: about 17 B per turn, about 110 KB at 6,400 turns. Every cold resume reads it, decompresses it and folds it back into a set.

Profile (`prof_resume.sh SHA 100`: 100 fresh-process resumes of the same 6,400-turn sqlite-process store under `perf record -F 4999 --call-graph dwarf`; full reports in `profile/`):

| | a1b8dfaa8 | 6cfe6add9 |
|---|---|---|
| median resume / session_open ms | 3.28 / 2.65 | 12.89 / 11.95 |
| perf samples | 11K | 21K |
| gatelog SqlGates open_live (inclusive) | under 1.5% | 19.0% |
| gatelog LiveContext::apply | under 1% | 15.1% |
| gatelog LiveContext::settle | under 1% | 12.2% |
| gates GateFactLog::replayed | 1.5% | 12.5% |
| gatelog dictionary::decompress_bytes | 3.8% | 11.9% |
| slice quicksort inside gatelog (sorting the seen IDs) | 0 | 6.4% |
| zstd StreamingDecoder::process | 0.9% | 3.6% |
| munmap (large temporary buffers) | 3.1% | 14.2% |
| page faults | 12.5% | 25.0% |

The added time is decompressing the Seen list, then sorting it and inserting it into a set during the live-context fold, then freeing the large buffers (munmap and page faults). The SQLite read itself (Sqlite::open, 6.3% -> 1.7%) does not grow.

## 2. nanocode-ts DO cold start: the JS fast Claude lane was deleted; the WASM build is not the cause

Regression under test: ts-do-gatelog first turn 9.15 -> 76.8 ms and ts-do-mem 2.7 -> 53.3 ms, aadafdf -> 7243dac (#228).

Bundles were built with the JS from one commit and the gates WASM from the other (A = aadafdf, B = 7243dac; first letter JS, second WASM). Each was run with `TS_DO_BUNDLE=<bundle> node do/run.mjs --mode run`, 3 repeats (`ts-wasm-swap/swap.jsonl`):

| bundle (JS, WASM) | ts-do-mem N=1 ms | ts-do-mem N=100 p50 | ts-do-gatelog N=1 ms | ts-do-gatelog N=100 p50 |
|---|---|---|---|---|
| AA | 2.65 / 2.70 / 2.51 | 0.64-0.68 | 9.90 / 8.83 / 8.94 | 0.92-0.96 |
| AB | 2.61 / 2.63 / 2.50 | 0.64-0.66 | 82.4 / 83.6 / 83.0 | 3.11-3.19 |
| BA | 54.7 / 54.6 / 54.7 | 2.70-2.90 | 78.1 / 80.1 / 80.5 | 2.98-3.11 |
| BB | 56.5 / 53.8 / 55.7 | 2.74-2.85 | 79.9 / 78.4 / 77.3 | 3.11-3.28 |

- With the new JS (BA, BB), swapping the WASM changes nothing.
- The old JS is fast only with the old WASM (AA). It turns on the fast Claude lane only when the WASM exports `fast_load`/`fast_seal`. The A module has 12 exports including both; the B module has 10 and lacks both.
- The cause is nanocode-ts [`c716a27`](https://github.com/nanocodexyz/nanocode-ts/commit/c716a275dcd3737b66f1964f04b94962edb8a466) "refactor(runtime): delete the fast Claude lane".
- The slowdown is per turn too (ts-do-mem p50 0.64 -> 2.8 ms at N = 100), not only the first turn.

**Module bytes and compile time** (`wasm_time.mjs`, Node 24.23, median of 7, stub imports):

| module | bytes | compile ms (lazy, default) | full compile ms (`--no-wasm-lazy-compilation`) | instantiate ms |
|---|---|---|---|---|
| A gates (aadafdf, rebuilt here from source) | 6,154,551 | 6.4-7.7 | 41.2 | 0.60-0.67 |
| B gates (7243dac release) | 6,122,267 | 6.1-6.6 | 41.0 | 0.61-0.66 |

Both modules come from the same `scripts/build.mjs` with +simd128. The earlier note in #228 that blamed a SIMD/release build difference was wrong.

**Where the first turn goes.** workerd embeds the module (`wasm = embed` in the capnp config), so it is compiled once per isolate when the worker loads. AgentRuntime then runs `new WebAssembly.Instance` on each runtime open, which costs about 0.6 ms. V8 compiles WASM functions lazily, on their first call. The compiled code stays with the module for the life of the isolate, so later opens in the same isolate do not pay it again, but a fresh isolate (a cold DO) does. A scratch copy of run.mjs with `v8Flags = ["--no-wasm-lazy-compilation"]` (not committed) moves that compile to worker load:

| bundle | ts-do-mem N=1 ms, lazy -> eager | ts-do-gatelog N=1 ms, lazy -> eager |
|---|---|---|
| BB | 54.7 -> 11.2 | 78.4 -> 16.1 |
| AA | 2.6 -> 3.8 | 9.2 -> 7.0 |

About 43 ms (mem) and 62 ms (gatelog) of the new first turn is lazy compilation of the slow-lane WASM functions. The fast lane never called them. The other 11-16 ms is the slow lane's own work.

## 3. Native in-memory floor: nc-mem now runs the gate log session over MemoryGates

Before this change, nc-mem was `Claude::builder().build()` with no session store, a different loop that keeps the whole wire in memory. It grew with N and at 6,400 turns was slower than every durable arm, so native nanocode had no overhead floor at 6,400. nc-mem now runs the same GateFacts + DurableSession + GateLog intake as the durable arms, over `nanocode_gatelog::MemoryGates` (nanocode-driver/src/main.rs). Driver nanocode 8e5adef2c, run mode, 3 repeats, medians of turn ms (`floor/`, `floor-old-nc-mem/`):

| arm | N=1,000 | N=6,400 | overhead at 6,400 |
|---|---|---|---|
| nc-mem, old (no store) | 0.356 | 0.845 | - |
| **nc-mem, session over MemoryGates** | **0.499** | **0.512** | floor |
| nc-gatelog-sqlite-process | 0.645 | 0.662 | +0.150 |
| nc-gatelog-pg-process | 0.685 | 0.675 | +0.163 |
| nc-gatelog-sqlite-strict | 0.768 | 0.725 | +0.211 |
| nc-gatelog-pg-strict | 0.725 | 0.737 | +0.225 |
| allen-mem / allen-sqlite-tmpfs / allen-sqlite-strict | 1.20 / 1.13 / 1.44 | 6.70 / 1.23 / 1.56 | strict +0.324 |
| omp-mem / omp-jsonl | 6.37 / 6.57 | 16.5 / 16.8 | - (omp-mem not faster in every repeat) |

Rescored overhead row ([floor/SCOREBOARD.md](floor/SCOREBOARD.md), same box):

| N | strict | process |
|---|---|---|
| 1,000 | win: 0.237 (nc-gatelog-pg-strict) vs 0.311 (allen-sqlite-strict) | win: 0.149 (nc-gatelog-sqlite-process) vs 0.321 (omp-jsonl) |
| 6,400 | win: 0.211 (nc-gatelog-sqlite-strict) vs 0.324 (allen-sqlite-strict) | unscored: nanocode 0.150, omp-jsonl has no floor |

In #228 the 6,400 process overhead row was a loss: ts-vercel-gatelog 3.34 vs omp-jsonl 0.497, because native nanocode had no floor.

Head-to-head totals on this box, nanocode / allen / omp only:
- N = 1,000: strict 11 W / 1 L, process 10 W / 1 L.
- N = 6,400: strict 11 W / 1 L, process 9 W / 1 L.
- The one loss in every column is client temp/turn (2.2-2.4 KB vs 0). It predates this change and this change does not touch it.
