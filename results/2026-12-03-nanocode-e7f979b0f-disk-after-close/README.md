# nanocode native SQLite: disk after close at 52ef9871a and e7f979b0f

nanocode-driver (bench a143015, with an `NC_CODEC=plain` switch for the Plain-codec rows) and omp-driver on one f4-metal-small (FRA2, AMD EPYC 4484PX, 24 threads). Dist builds of five trees, all on nanocode c43917f15 (`variants.sh`):

- **base**: c43917f15 (master before this lane).
- **after**: base plus 52ef9871a (fold snapshot only when it is smaller than its gates) and e7f979b0f (compressed template encoding, held). This is what master writes by default.
- **flip**: after with `formats::DEFAULT_TEMPLATE = Some(1)`, which the scoreboard does not measure until a release reads `gatelog_template 1` and it is deployed.
- **p512**, **flip512**: after and flip with `PRAGMA page_size = 512` (experiment, not landed).

The commits landed on d90bda031; the two master commits between c43917f15 and d90bda031 do not touch the template or the fold snapshot. Run mode 5 repeats, arm order rotated per repeat, medians (`measure.py ~/main.jsonl 5 base,after,flip,p512,flip512,omp 1,1000,6400`). Resume mode 5 repeats on a fresh run directory each.

## Disk after close (B) and turn ms

| arm | N | base | after | flip | p512 | flip512 |
|---|---|---|---|---|---|---|
| nc-gatelog-sqlite-process | 1 | 16384 / 0.995 | **12288** / 1.035 | **10240** / 1.095 | 10240 / 1.027 | 8192 / 1.014 |
| nc-gatelog-sqlite-process | 1000 | 599040 / 0.565 | 599040 / 0.565 | 596992 / 0.564 | 602624 / 0.564 | 600576 / 0.566 |
| nc-gatelog-sqlite-process | 6400 | 3740672 / 1.315 | 3740672 / 1.331 | 3738624 / 1.317 | 3781120 / 1.348 | 3779072 / 1.335 |
| nc-gatelog-sqlite-strict | 1 | 16384 / 1.235 | **12288** / 1.265 | **10240** / 1.479 | 10240 / 1.298 | 8192 / 1.494 |
| nc-gatelog-sqlite-strict | 1000 | 599040 / 0.604 | 599040 / 0.608 | 596992 / 0.604 | 602624 / 0.608 | 600576 / 0.606 |
| nc-gatelog-sqlite-strict | 6400 | 3740672 / 1.362 | 3740672 / 1.366 | 3738624 / 1.360 | 3781120 / 1.384 | 3779072 / 1.375 |
| omp-jsonl | 1 / 1000 / 6400 | 5522 / 56.0, 3830165 / 7.00, 24519969 / 37.3 | | | | |

Every nanocode run leaves only `nanocode.sqlite` after close: the WAL is checkpointed and removed at the last connection's close, so item 4 of the lane needed no change.

At N=1 the 16 pages of base were: page 1, `nanocode_formats` and its autoindex, `mws_root`, `mws_gate`, the empty `mws_spill`, and `mws_template` with 10 pages (the 5,041 B template: a leaf and 5 overflow pages; the 3,519 B fold snapshot: 4 overflow pages). 52ef9871a drops the snapshot's 4 pages (12288). e7f979b0f seals the template to about 2.6 KB when its default flips (10240).

## Resume (process, resume_ms cold / warm)

| N | base | after |
|---|---|---|
| 1 | 1.332 / 0.410 | 1.194 / 0.480 |
| 10 | 1.474 / 0.584 | 1.790 / 0.595 |
| 100 | 3.806 / 2.087 | 3.854 / 2.122 |
| 1000 | 24.725 / 20.885 | 24.853 / 16.064 |

With the bench's zstd sessions the snapshot is skipped below about 10 turns (at 10 turns it is 4,467 B against 4,450 B of gates) and written from there on (100 turns: 10,301 B against 43,129 B).

## Codec::Plain (agent-host's codec), `NC_CODEC=plain`

| N | disk base -> after | resume cold / warm base -> after |
|---|---|---|
| 1 | 24576 -> 14336 | 1.294 / 0.388 -> 1.340 / 0.463 |
| 1000 | 4293632 -> 1168384 | 30.045 / 26.872 -> 35.661 / 28.999 |

A plain snapshot is about three times its gates (the fold state repeats the messages and the live gates), so it is never written now: 3.7x less disk at 1,000 turns for 19% slower cold resume.

## What is left

- `mws_spill` created lazily, and `nanocode_formats` without its autoindex (`WITHOUT ROWID`): both are SQL schema changes. The `gatelog` component's migration 1 and the shared `nanocode_formats` statement are frozen in the golden corpus (`sql_schema-*.fixture`), so neither can be edited. A new migration cannot remove a page a fresh database already allocated. Together they are 2 of the 10 pages left at N=1 when the template default flips.
- `page_size = 512`: -2 KiB at N=1, +40 KiB (+1.1%) disk and about +1% turn ms at N=6400 (a 538 B gate overflows a 512 B page). Not landed.
- A shipped zstd dictionary built from the pinned Claude system prompt would take the template to about 630 B (`zstd -3 -D` estimate). It would freeze that dictionary as a format, so it waits for a decision.
- Flipping `DEFAULT_TEMPLATE` needs a release that reads `gatelog_template 1` deployed on every consumer (docs/FORMATS.md).

Files: `main.jsonl` (run mode), `resume.jsonl`, `resume-plain.jsonl`, `measure.py`, `variants.sh`.
