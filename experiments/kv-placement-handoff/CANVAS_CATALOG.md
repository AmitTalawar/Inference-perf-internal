# Canvas catalog — why each experiment view exists

Each canvas is a durable analysis surface from the FreeInference → WEKA KV
placement work (B2 plain LRU vs B4 phase+tier). Sources live next to this file
in [`canvases/`](./canvases/) and as shareable markdown mirrors in
[`canvas-pages/`](./canvas-pages/).

**How to get a link**

1. **Portable (works anywhere):** use the GitHub `canvas-pages/*.md` URLs after
   push (listed under each canvas below).
2. **Cursor live canvas:** copy `canvases/*.canvas.tsx` into the other VM’s
   `~/.cursor/projects/<workspace>/canvases/`, open the file, then use the
   canvas toolbar **Publish** to mint a team share link. Paste that URL into
   [`CANVAS_SHARE_LINKS.md`](./CANVAS_SHARE_LINKS.md).

---

## 1. [`mix-sweep-b2-vs-b4`](./canvas-pages/mix-sweep-b2-vs-b4.md)

**Experiment:** First FI→WEKA mix sweep at concurrency 16
(`benchmarks/mix-sweep`). B2 = tier-blind LRU CPU+SSD with sticky SLA labels;
B4 = early `tiered_lru` + eager write-through + occupancy drop (pre–phase-aware /
pre–budgeted exclusive).

1. Establish whether any tier-aware placement beats plain LRU on fleet TTFT
   under gold-heavy traffic mixes (40/20/40 … 30/30/40).
2. Separate **fleet median** from **gold SLA** — early suspicion that gold wins
   can hide silver/bronze tax.
3. Quantify SSD write volume and promo/cascade storms as secondary costs of B2’s
   always-mirror behavior.
4. Lock the loadgen contract: 100 sessions, 300s warmup / 900s duration,
   Ministral-3-8B remap, sticky nonexistent header → seeded tier assignment.
5. Produce the baseline numbers later policy revisions (budgeted / phase+tier)
   must beat or explain.

**GitHub page:** after push —
`https://github.com/AmitTalawar/Inference-perf-internal/blob/main/experiments/kv-placement-handoff/canvas-pages/mix-sweep-b2-vs-b4.md`

---

## 2. [`budgeted-mix-sweep-report`](./canvas-pages/budgeted-mix-sweep-report.md)

**Experiment:** Same matrix with B4 exclusive-drop **budgeted** to
`primary_spill_headroom_factor × new stores/step` (default 2) once primary
occupancy ≥ 0.85 (`benchmarks/mix-sweep-budgeted`, 10/10 cells).

1. Test the hypothesis that unbounded exclusive-drop was draining too much DRAM
   and hurting non-gold traffic.
2. Confirm pressure is real (true primary occupancy peaks at 1.0 on every cell).
3. Measure whether budgeting restores fleet TTFT while keeping gold protection.
4. Count exclusive-drops under budget vs SSD writes / load_filter_skips (SSD
   invisible to some loads) to see if the drop path is actually helping hits.
5. Decide whether budgeting alone is enough or whether **phase** (hot vs paused)
   must gate exclusivity — this canvas motivated the phase+tier design.

**GitHub page:**
`https://github.com/AmitTalawar/Inference-perf-internal/blob/main/experiments/kv-placement-handoff/canvas-pages/budgeted-mix-sweep-report.md`

---

## 3. [`phase-tier-mix-sweep`](./canvas-pages/phase-tier-mix-sweep.md)

**Experiment:** B4 = phase+tier policy on FreeInference traffic
(`benchmarks/mix-sweep-phase-tier`): `priority = tier_base + 3 if hot`; exclusive
only when paused; gold mirrors to SSD under `phase_aware`.

1. Validate end-to-end wiring: loadgen phase dialect (`finish_reason` /
   `tool_names`) → scheduler phase log → `tiered_lru` priority / exclusive.
2. Compare B2 vs B4 on the same five mixes at c16 with per-tier eviction at
   GPU/CPU/SSD and SSD wipe between cells.
3. Flag invalid cells honestly (e.g. 10/70 B4 mid-run death) so latency “wins”
   are not trusted.
4. Read SLA slices (gold/silver/bronze TTFT) and placement counters (lru_by,
   excl_by, hot/paused) — not just fleet p50.
5. Produce the FI reference distribution that later Weka runs are compared
   against under **identical** engine/policy knobs.

**GitHub page:**
`https://github.com/AmitTalawar/Inference-perf-internal/blob/main/experiments/kv-placement-handoff/canvas-pages/phase-tier-mix-sweep.md`

---

## 4. [`policy-gap-vs-baseline`](./canvas-pages/policy-gap-vs-baseline.md)

**Experiment:** Post-mortem on healthy FI phase-tier cells only (50/20, 60/20,
30/30) — why B4 still lags B2 on fleet median.

1. Decompose fleet regression into **gold slight win** vs **silver/bronze tax**.
2. Show hot·bronze is still capacity-LRU’d (priority order puts hot bronze below
   paused gold) — capacity pressure is SLA-blind on the GPU side.
3. Document DRAM occupancy stuck at 1.0 and exclusive counts ~1k/cell — policy
   is active but not buying fleet wins on FI.
4. List concrete policy levers (exclusive eligibility, GPU admission, mirror
   rules) rather than “tune thresholds blindly.”
5. Set the research question for the Weka corpus: is FI’s `hash_id_scope=global`
   + short gaps + low paused mass the reason B4 looks weak?

**GitHub page:**
`https://github.com/AmitTalawar/Inference-perf-internal/blob/main/experiments/kv-placement-handoff/canvas-pages/policy-gap-vs-baseline.md`

---

## 5. [`weka-cc-mix-sweep`](./canvas-pages/weka-cc-mix-sweep.md)

**Experiment:** Same phase+tier matrix on public Weka CC traces
(`semianalysisai/cc-traces-weka-042026`), template
`weka-cc-mistral-100-tiered.yaml`, root
`benchmarks/mix-sweep-weka-cc-phase-tier-r1` (archived r1; empty r2 dir was a
cancelled re-run).

1. Transfer the FI experiment to a corpus with finish/tool-like fields
   (`stop` / `output_types`) after leaner dumps proved phase-blind.
2. Exercise modular phase helper (`kv_session_phase.py`) and
   `hash_id_scope: local` (session) vs FI global.
3. Compare B2 vs B4 across the five mixes with full percentile TTFT and SLA
   slices — early cells looked more B4-favorable than FI.
4. Surface cell health (n, fails, RPS) so partial runs (e.g. g60 B4 half
   throughput) are not treated as latency evidence.
5. Freeze the numbers that later looked “ridiculous” (extreme Δ%, mismatched n)
   and motivate a clean re-run on a free GPU.

**GitHub page:**
`https://github.com/AmitTalawar/Inference-perf-internal/blob/main/experiments/kv-placement-handoff/canvas-pages/weka-cc-mix-sweep.md`

---

## 6. [`dataset-policy-deep-dive`](./canvas-pages/dataset-policy-deep-dive.md)

**Experiment:** Cross-dataset autopsy — same B4 code, FI vs Weka outcomes;
full CDF (p10–p99), invariants vs variables, session selection.

1. Stop hanging on p50: show body/tail (p25–p95) where Weka often improves even
   when median is mixed.
2. Table the variables that moved (hash scope, paused %, context length,
   wait_ms, dialect) under a fixed invariant list (model, c16, 100 sessions,
   SSD wipe, etc.).
3. Prove session selection is the same procedure on different files — not
   cherry-picking within one distribution.
4. Explain why Weka looks more promising without claiming a silent B4 code
   change.
5. Record which Weka cells were invalid/incomplete at analysis time and what a
   trustworthy re-run must reproduce.

**GitHub page:**
`https://github.com/AmitTalawar/Inference-perf-internal/blob/main/experiments/kv-placement-handoff/canvas-pages/dataset-policy-deep-dive.md`
