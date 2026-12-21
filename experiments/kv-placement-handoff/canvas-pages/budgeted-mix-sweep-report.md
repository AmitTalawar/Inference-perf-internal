# Budgeted exclusive-drop mix sweep

> Interactive Cursor canvas: see `../canvases/`. Why we ran this: `../CANVAS_CATALOG.md`.

## Purpose
Same matrix with B4 exclusive-drop budgeted to `primary_spill_headroom_factor × new stores/step` (default 2) at occupancy ≥ 0.85.

## Source
`benchmarks/mix-sweep-budgeted/` (10/10 cells) → `../results-slim/mix-sweep-budgeted/`.

## Headline
Fleet TTFT median still favored B2 on most mixes; gold median favored B4 on a subset. True primary occupancy peaked at 1.0 everywhere — pressure is real. Budgeting alone did not close the gap → motivated **phase-gated** exclusive (hot keeps DRAM; paused may exclusive-drop).

## How to open live
`../canvases/budgeted-mix-sweep-report.canvas.tsx`
