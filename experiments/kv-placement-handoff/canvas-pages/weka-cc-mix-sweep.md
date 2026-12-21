# Weka CC mix sweep — B2 vs B4

> Interactive Cursor canvas: `../canvases/weka-cc-mix-sweep.canvas.tsx`. Why we ran this: `../CANVAS_CATALOG.md`.

## Source

Canonical r1 archive: `benchmarks/mix-sweep-weka-cc-phase-tier-r1/` (`n_done=10`, complete=True).
Slim metrics: `../results-slim/mix-sweep-weka-cc-phase-tier-r1/`.

## Caveat

Some Δ% look non-physical (extreme low-percentile swings; mismatched n/RPS). Prefer full CDF + cell health; plan a clean r2 re-run before trusting outliers.

## Cell health

| Mix | B2 n | B2 fails | B2 RPS | B4 n | B4 fails | B4 RPS |
|-----|------|----------|--------|------|----------|--------|
| 10/70/20 | 168 | 1 | 0.284 | 170 | 1 | 0.292 |
| 30/30/40 | 165 | 1 | 0.277 | 171 | 1 | 0.292 |
| 40/20/40 | 147 | 1 | 0.248 | 178 | 1 | 0.301 |
| 50/20/30 | 146 | 1 | 0.247 | 168 | 1 | 0.281 |
| 60/20/20 | 124 | 0 | 0.208 | 59 | 1 | 0.104 |

## Fleet TTFT Δ% (B4 vs B2, negative = B4 faster)

| Mix | p10 | p25 | p50 | p75 | p90 | p95 | p99 |
|-----|------|------|------|------|------|------|------|
| 10/70/20 | -37.5 | -87.9 | -38.2 | +4.6 | +24.6 | +29.9 | +60.5 |
| 30/30/40 | -82.5 | -73.8 | -14.3 | +13.9 | +46.1 | +44.8 | +69.7 |
| 40/20/40 | +166.7 | +1926.4 | +116.4 | -18.5 | -64.1 | -69.3 | -77.1 |
| 50/20/30 | -25.8 | +17.0 | -6.2 | -2.7 | -20.7 | -32.4 | -50.3 |
| 60/20/20 | +13534.5 | +12530.6 | +505.1 | +165.0 | +50.9 | +9.3 | -28.2 |

## Placement snapshot (B4)

| Mix | GPU hit% | Ext hit% | SSD GB | LRU | Exclusive |
|-----|----------|----------|--------|-----|-----------|
| 10/70/20 | 17.0 | 85.5 | 570.7 | 4297 | 2824 |
| 30/30/40 | 9.9 | 85.7 | 424.4 | 4472 | 1621 |
| 40/20/40 | 4.8 | 88.6 | 375.7 | 4013 | 1596 |
| 50/20/30 | 7.9 | 87.4 | 430.1 | 3674 | 1585 |
| 60/20/20 | 1.1 | 80.7 | 268.5 | 2188 | 1669 |

## How to open live
`../canvases/weka-cc-mix-sweep.canvas.tsx`
