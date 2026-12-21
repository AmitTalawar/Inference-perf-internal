# Why B4 lags B2 — and what to change

> Interactive Cursor canvas: see `../canvases/`. Why we ran this: `../CANVAS_CATALOG.md`.

## Purpose
Post-mortem on healthy FI phase-tier cells: gold slight win, silver/bronze tax.

## Source
Derived from `mix-sweep-phase-tier` healthy cells.

## Headline
Fleet looks “behind” because silver/bronze tax outweighs gold’s small win — not because every SLA got worse. hot·bronze is still capacity-LRU’d; DRAM occupancy stuck at ~1.0; GPU admission remains SLA-blind.

## Levers called out
Exclusive eligibility, GPU admission by priority, mirror rules, paused-mass sensitivity — not blind threshold tuning.

## How to open live
`../canvases/policy-gap-vs-baseline.canvas.tsx`
