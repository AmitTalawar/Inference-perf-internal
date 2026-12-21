# Why Weka looks better — percentiles & invariants

> Interactive Cursor canvas: see `../canvases/`. Why we ran this: `../CANVAS_CATALOG.md`.

## Purpose
Cross-dataset autopsy: same B4 code, FI vs Weka; full CDF; invariants vs variables; session selection.

## Embedded deep dive (from r1)

# FI vs Weka CC — deep dive (B2 vs B4)

## Status
- Usable Weka cells: 10/70, 40/20, 50/20 (paired). 60/20 B4 invalid (98 fails). 30/30 both failed at server start.
- Retry waiter: `scripts/retry_weka_failed_cells.sh` (waits for GPU free, then g60 B4 + g30 B2/B4).

## Full fleet TTFT Δ% (B4 vs B2)

### Weka CC
| Mix | p10 | p25 | p50 | p75 | p90 | p95 | p99 |
|-----|-----|-----|-----|-----|-----|-----|-----|
| 10/70/20 | −37 | −88 | −38 | +5 | +25 | +30 | +61 |
| 40/20/40 | +167 | +1910 | +117 | −19 | −64 | −69 | −77 |
| 50/20/30 | −26 | +17 | −6 | −3 | −21 | −32 | −50 |

### FreeInference (healthy)
| Mix | p10 | p25 | p50 | p75 | p90 | p95 | p99 |
|-----|-----|-----|-----|-----|-----|-----|-----|
| 50/20/30 | +63 | +16 | +3 | +4 | +7 | +7 | +5 |
| 60/20/20 | +5 | +3 | +5 | +4 | −4 | −2 | −1 |
| 30/30/40 | −34 | −8 | −5 | +17 | +22 | +7 | +7 |

## Invariants
Model Ministral-3-8B, conc 16, 100 sessions, 900/300s, seed 1787548644060, 128GiB CPU, SSD wipe/cell, server block 256, B2 plain LRU vs B4 tiered_lru+phase exclusive, same mix proportions.

## Variables that moved numbers
| Factor | FI | Weka | Effect |
|--------|----|------|--------|
| hash_id_scope | global | local | Local = no cross-session share; priority/exclusive not diluted |
| Compiled calls | 15963 | 8914 | FI longer loops |
| in tok p90 | 142k | 333k | Weka heavier KV per call |
| peak in max | 230k | 894k | Extreme Weka contexts |
| hot% | 90.8 | 81.4 | Weka more paused fuel for exclusive |
| wait_ms p50 | 2.9s | 10.9s | More time to cascade/drop |
| dialect | finish_reason/tools | stop/types | No ask_user on Weka |
| Session set | FI file | 042026 file | Zero ID overlap |

## Session selection
Both: qualify min_events≥20 until ~100 raw, compile (152 artifacts), seed-shuffle sample 100. Same method, different corpora — not cherry-picking within one distribution.

## Why Weka looks more promising
1. Score p75–p95, not p50: Weka 50/20 body wins hard; 40/20 trades median for huge tail cut.
2. B2 on FI is flat/tight — hard to beat. B2 on Weka often soft-median + fat tail — B4’s exclusive path is aligned with that pathology.
3. Local hashes + ~2× paused mass + larger contexts give exclusive-on-pause real headroom (excl drops 1.5–2.8k vs ~1.1k on FI 50/20).
4. Policy code path is the same; domain transfer explains the Δ, not a silent B4 change.


## How to open live
`../canvases/dataset-policy-deep-dive.canvas.tsx`
