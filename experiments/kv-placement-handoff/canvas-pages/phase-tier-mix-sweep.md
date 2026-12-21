# Phase + tier mix sweep (FreeInference)

> Interactive Cursor canvas: see `../canvases/`. Why we ran this: `../CANVAS_CATALOG.md`.

## Purpose
B4 phase+tier on FI traffic: `priority = tier_base + 3 if hot`; exclusive only when paused; gold mirrors SSD under `phase_aware`.

## Source
`benchmarks/mix-sweep-phase-tier/` → `../results-slim/mix-sweep-phase-tier/`.

## Validity
Do **not** trust 10/70/20 B4 latency if the cell shows mid-run server death / huge fails. Prefer healthy mixes (historically 50/20/30, 60/20/20, 30/30/40) and always check n / fails / RPS.

## Headline
Same knobs later reused on Weka CC. SLA slices + placement counters (lru_by, excl_by, hot/paused) matter more than fleet p50 alone.

## How to open live
`../canvases/phase-tier-mix-sweep.canvas.tsx`
