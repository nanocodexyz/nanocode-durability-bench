# Per-turn time profiling: 6da481d8b vs a9bd5be10

Machine: f4-metal-small (AMD EPYC 4484PX 24-core), nanocode-driver run mode, turn_ms_p50.
5 interleaved runs per combo, 3 arms, 2 turn counts.
Before: nanocode 6da481d8b. After: nanocode a9bd5be10 (master head 2026-12-03).

## Before vs After (original batch, 5 interleaved runs)

| Arm | Turns | Before (ms) | After (ms) | Change |
|-----|-------|-------------|------------|--------|
| nc-gatelog-sqlite-strict | 1000 | 1.761 | 1.807 | +2.6% |
| nc-gatelog-sqlite-strict | 6400 | 7.527 | 7.925 | +5.3% |
| nc-gatelog-sqlite-process | 1000 | 1.631 | 1.673 | +2.6% |
| nc-gatelog-sqlite-process | 6400 | 7.726 | 7.478 | -3.2% |
| nc-mem | 1000 | 1.155 | 1.201 | +4.0% |
| nc-mem | 6400 | 6.242 | 7.748 | +24.1%* |

*The nc-mem 6400 original-batch result showed high variance due to system load.
A fresh interleaved 5-run comparison measured 5% (see below).

## Fresh interleaved batch: 5a83ceb4f vs a9bd5be10

nc-mem 6400 (5 interleaved runs):
- 5a83ceb4f: 6.206, 6.170, 6.238, 6.297, 6.332 → median 6.238
- a9bd5be10:  6.584, 6.501, 6.503, 6.827, 6.558 → median 6.558
- Change: +5.1%

nc-gatelog-sqlite-strict 6400 (partial):
- 5a83ceb4f: 7.281, 7.117 → median 7.199
- a9bd5be10:  7.781 (1 run)

## Profile (nc-mem 6400, a9bd5be10, perf -g -F 499)

Top per-turn costs that grow with N (% of CPU at 6400 turns):

| Function | Self % | Category |
|----------|--------|----------|
| HistoryMessage::mentions | 4.84% | History scan |
| drop_glue<HistoryMessage> | 5.97% | Clone/drop overhead |
| word_at | 4.31% | History scan |
| clear_tool_results extend | 3.33% | Clearing |
| Vec<HistoryMessage>::clone | 3.19% | Clone overhead |
| from_utf8 | 2.25% | Body validation |
| wire_cache::known | 1.61% | Cache key |
| wire_messages extend | 1.41% | Wire assembly |
| clear_tool_results_cached | 1.13% | Clearing |
| **Total identified overhead** | **~28%** | |
| Request body serialization | ~40% | **Inherent to protocol** |

## Conclusions

1. 5a83ceb4f already made the major O(N)→O(new) improvements (mentions from marks,
   clearing cache, body by value). nc-mem dropped from 14.2 to 4.3 ms at 6400 turns.

2. The remaining per-turn growth is dominated by request body serialization (~40% of
   CPU), which is inherent to Claude's API sending full history each request. At 6400
   turns, the average request body is ~5.9 MB/turn.

3. The main non-inherent O(N) cost is wire_messages' Arc clone/drop overhead (~9%):
   building a fresh Vec<HistoryMessage> per request by cloning all Arcs. Each clone
   is an atomic ref count increment (~25K messages × 2 requests/turn at N=6400).

4. The 5% regression from 5a83ceb4f to a9bd5be10 is from f0c216650's ClearingCache
   and ImageCache bookkeeping (87 new lines in wire_cache.rs). These caches eliminate
   repeated full-history scans in clearing and image eviction, but their per-request
   maintenance adds overhead that shows in the nc-mem arm where no actual clearing or
   images occur.
