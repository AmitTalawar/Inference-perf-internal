# KV placement mix sweep — B2 vs B4

> Interactive Cursor canvas: see `../canvases/`. Why we ran this: `../CANVAS_CATALOG.md`.

## Purpose
First FI→WEKA mix sweep at c16. B2 = tier-blind LRU; early B4 = tiered_lru + eager write-through + occupancy drop.

## Source
`benchmarks/mix-sweep/results_bundle.json` (also in `../results-slim/mix-sweep/`).

## Headline
Across higher-gold mixes, B4 often loses fleet TTFT median vs B2 while cutting SSD write volume. Inspect per-mix CDFs in the live canvas — gold is not uniformly faster.

## How to open live
Copy `../canvases/mix-sweep-b2-vs-b4.canvas.tsx` into the workspace `canvases/` directory.


Raw bundle keys: `['root', 'percentiles', 'cells', 'n_done', 'n_total']`
