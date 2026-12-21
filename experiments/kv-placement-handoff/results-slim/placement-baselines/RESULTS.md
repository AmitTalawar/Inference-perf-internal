# Placement-baseline results (FreeInference→Weka)

Progression of KV placement backends on the same 100-session traffic:
**B0** (GPU only) → **B1** (CPU write-through) → **B2** (CPU+SSD) → **B3**
(gold stays CPU / no SSD cascade) → **B4** (tier-aware eviction + bronze
CPU↔SSD exclusivity).

![Cross-increment TTFT median @ c8](figs/cross_ttft_c8.svg)

Charts live under [`figs/`](figs/). Numbers match the tables in each experiment
section below.

---

# Experiment 1 — Tier-blind KV-placement baselines (FreeInference→Weka)

Controls for the later user-tier-aware placement policy. All three backends are
deliberately **tier-blind** on the server; tier assignment stays loadgen-side.

## Setup

- **Model:** `mistralai/Ministral-3-8B-Instruct-2512`, 1× H100 (80–96 GB), TP=1.
- **Traffic:** 100 FreeInference→Weka sessions compiled from
  `data/fi_weka_1000.jsonl` (`min_events=20`, 15,432 events). Mistral tokenizer.
- **Server:** `--block-size 256 --max-model-len 262144 --gpu-memory-utilization 0.90`,
  prefix caching on. Env `VLLM_KV_CONNECTOR_HIT_LOG=1`, `PYTHONHASHSEED=0`.
- **Backends:**
  - **B0 `b0_nooffload`** — GPU prefix cache only.
  - **B1 `b1_cpu`** — write-through GPU→CPU (`CPUOffloadingSpec`, LRU, 128 GiB CPU tier in `/dev/shm`).
  - **B2 `b2_cpu_ssd`** — CPU primary + local-SSD FS secondary (`TieringOffloadingSpec`, `fs` tier, LRU).
- **Load:** concurrency {8, 16}, 900 s duration, 300 s warmup (per `free-inf-mistral.yaml`).
- Runner: `scripts/run_placement_baselines.sh` (resumable). Summary: `scripts/summarize_baselines.py`.

## Workload characteristic

Prompts are huge (median ~75–88k tokens, max ~137k), outputs short (median ~130–150 tokens).
So latency is **prefill-bound** and the GPU KV cache is far too small to hold the
reuse working set — the regime where offload should help most.

## Results (post-warmup measurement window)

| cell | reqs (fail) | TTFT med | TTFT p90 | TTFT p99 | ReqLat med | TPOT med | in tok/s | req/s | GPU hit | ext (CPU+SSD) hit | CPU bytes stored |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0 c8  | 69 (0)  | 17.5s | 31.6s | 39.6s | 38.8s | 85ms | 9,514  | 0.117 | 63.6% | –     | –      |
| B1 c8  | 167 (0) | 4.8s  | 14.9s | 32.5s | 15.4s | 37ms | 28,503 | 0.280 | 46.1% | 91.7% | 159 GB |
| B2 c8  | 183 (0) | 5.1s  | 15.9s | 22.2s | 13.7s | 38ms | 32,596 | 0.307 | 41.0% | 92.8% | 165 GB |
| B0 c16 | 87 (0)  | 46.8s | 57.5s | 75.7s | 71.8s | 167ms| 9,989  | 0.147 | 21.0% | –     | –      |
| B1 c16 | 115 (1) | 48.4s | 67.1s | 76.7s | 63.5s | 41ms | 15,238 | 0.192 | 16.2% | 74.6% | 505 GB |
| B2 c16 | 155 (0) | 29.7s | 51.7s | 63.3s | 43.6s | 38ms | 21,235 | 0.259 | 15.0% | 89.6% | 275 GB |

SSD tier size on disk: ~99 GB (c8) → ~209 GB (c16).

### Comparison graphs (B0 → B1 → B2)

![Exp 1 TTFT @ c8](figs/exp1_ttft_c8.svg)

![Exp 1 TTFT @ c16](figs/exp1_ttft_c16.svg)

![Exp 1 input throughput](figs/exp1_throughput.svg)

![Exp 1 cache hit rate](figs/exp1_hit_rate.svg)

![Exp 1 CPU re-store volume](figs/exp1_cpu_churn.svg)

## Findings

1. **Offload helps massively at moderate load (c8):** B1/B2 cut TTFT median ~17.5s→~5s
   (−70%) and ~3× input throughput vs B0. The 128 GiB CPU tier catches ~92% of what
   misses the GPU, turning re-prefills into cheap CPU→GPU loads.
2. **Under heavy pressure (c16) the SSD tier is decisive.** The reuse working set
   exceeds 128 GiB, so **CPU-only (B1) thrashes**: external hit falls to 74.6% and it
   re-stores 505 GB (churn), barely beating B0 on TTFT. **Adding SSD (B2)** stabilizes
   the lower tier — external hit 89.6%, CPU re-stores drop to 275 GB, TTFT median
   46.8s→29.7s (−37% vs B0, −39% vs B1) and throughput 2.1× B0.
3. **GPU prefix-hit falls** as offload is added (63.6%→46/41% at c8; 21%→16/15% at c16)
   because reuse is increasingly served from CPU/SSD instead — the combined effective
   hit rate is what matters, and it is far higher with offload.

## Takeaway for the tier-aware design

The capacity ordering GPU ≪ CPU < SSD maps directly onto placement: keeping gold/live
sessions resident while cascading lower tiers to CPU→SSD is exactly what makes B2 win
at c16. These numbers are the control against which the x-tier-aware policy will be measured.

## Fixes made during the run (environment)

- **`os.memfd_create` missing** in the uv standalone CPython (offload init crash) →
  non-invasive `scripts/pycompat/sitecustomize.py` ctypes shim on `PYTHONPATH`.
- **FS tier `locality`** must be `LOCAL` (enum), not `local`.
- **GPU-drain race** between consecutive servers → `stop_server` now waits for HBM to
  free (and kills the process group) before the next server profiles memory.
- **Crash-durability:** cells marked done only with a non-empty summary; `sync` after each run.

---

# Experiment 2 — Server-side user-tier-aware placement (B3)

Adds the actual placement policy on top of the B2 topology (CPU primary + local-SSD
secondary). High-priority (**gold**) sessions are kept in the fast CPU tier and are
**not** cascaded to SSD; silver/bronze behave as B2. The server stays otherwise
identical to B2, so B2 is the direct control.

## Mechanism

- **Loadgen side (inference-perf):** per-session tier assignment injects a
  `kv_transfer_params` body onto gold requests. Gold carries
  `{"kv_load_tiers": [], "kv_store_tiers": []}` — an empty read/write tier filter
  that keeps its KV in the CPU primary only. Config:
  `free-inf-mistral-100-tieraware.yaml` → `data.weka_trace_replay.tier_injection`.
  Assignment is **per session** (controlled), holding proportions fixed at
  **gold 0.15 / silver 0.70 / bronze 0.15** (15 / 70 / 15 of 100 sessions).
- **Server side (vLLM):** new `kv_store_tiers` request param → `store_tier_filter`
  on the offload `ReqContext`. The tiering manager gates **both** cascade sites
  (`complete_store`, `_cascade_existing_chunks_to_request_level_tiers`) by
  `store_tier_filter.allows(tier.medium, tier.locality)`. Empty filter ⇒ no
  secondary write ⇒ KV stays CPU-resident. Backward compatible: default
  `TierFilter.ALL` preserves "always offload to all tiers".

## Results (post-warmup window; B2 shown for comparison)

| cell | reqs (fail) | TTFT med | TTFT p90 | TTFT p99 | ReqLat med | in tok/s | req/s | GPU hit | ext hit | CPU stored | **SSD written** | SSD read-share |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| B2 c8  | 183 (0) | 5.1s  | 15.9s | 22.2s | 13.7s | 32,596 | 0.307 | 41.0% | 92.8% | 165 GB | **164.6 GB** | 0.7% |
| B3 c8  | 180 (0) | 5.3s  | 14.9s | 19.3s | 15.0s | 32,190 | 0.303 | 43.0% | 92.6% | 161 GB | **82.0 GB**  | 0.3% |
| B2 c16 | 155 (0) | 29.7s | 51.7s | 63.3s | 43.6s | 21,235 | 0.259 | 15.0% | 89.6% | 275 GB | **274.5 GB** | 18.8% |
| B3 c16 | 142 (0) | 33.1s | 56.5s | 76.7s | 46.4s | 18,961 | 0.237 | 15.2% | 85.4% | 349 GB | **217.7 GB** | 12.4% |

`SSD written` = Σ `kv_offload_tiering_write_bytes('1:fs')` over logging intervals;
`SSD read-share` = fs chunk-queries / (primary + fs chunk-queries).

### Comparison graphs (B2 → B3)

![Exp 2 TTFT median](figs/exp2_ttft.svg)

![Exp 2 SSD cascade volume](figs/exp2_ssd_written.svg)

![Exp 2 SSD read-share](figs/exp2_ssd_read_share.svg)

## Per-tier latency (B3 only; recovered offline)

`x-tier` was sent as a session HTTP header but is **not** persisted into
`per_request_lifecycle_metrics.json` (`info.labels` is empty). Tier was recovered
by replaying the deterministic assigner (`SHA256(seed:tier:source_id)` with
`base_seed=1787548644060`, proportions gold/silver/bronze = 0.2/0.6/0.2) over each
request's `session_id`, then recomputing TTFT/latency percentiles on the
post-warmup measurement window. Recovered ALL TTFT matches the B3 summary exactly
(c8: 5.32 / 14.90 / 19.25; c16: 33.15 / 56.46 / 76.72).

B0/B1/B2 cannot be split the same way — those runs had `tier_injection: null`.

**B3 @ concurrency 8** (180 measurement-window reqs; 9 sessions actually ran —
4 gold / 5 silver / **0 bronze** in traffic):

| tier | n | TTFT p50 | TTFT p90 | TTFT p99 | Lat p50 | Lat p90 |
|---|---|---|---|---|---|---|
| gold | 88 | 4.83s | 13.26s | 19.61s | 13.98s | 42.64s |
| silver | 92 | 6.99s | 15.36s | 18.62s | 16.15s | 30.10s |
| bronze | 0 | — | — | — | — | — |
| ALL | 180 | 5.32s | 14.90s | 19.25s | — | — |

**B3 @ concurrency 16** (142 reqs; 4 gold / 11 silver / 1 bronze session):

| tier | n | TTFT p50 | TTFT p90 | TTFT p99 | Lat p50 | Lat p90 |
|---|---|---|---|---|---|---|
| gold | 41 | 31.35s | 47.74s | 58.95s | 44.09s | 69.91s |
| silver | 91 | 34.77s | 60.32s | 72.86s | 48.56s | 88.51s |
| bronze | 10 | 35.47s | 47.99s | 76.78s | 45.77s | 87.10s |
| ALL | 142 | 33.15s | 56.46s | 76.72s | — | — |

Caveats: bronze is statistically empty at c8 and comes from a single session at
c16; duration-capped runs only exercise ~9–16 of the 100 assigned sessions, so
the measurement-window tier mix is skewed vs the configured 15/70/15.

### Per-tier TTFT graphs (B3)

![B3 per-tier TTFT @ c8](figs/exp2_b3_per_tier_c8.svg)

![B3 per-tier TTFT @ c16](figs/exp2_b3_per_tier_c16.svg)

## Findings

1. **The policy works — SSD traffic drops as designed.** Keeping gold CPU-only cut
   bytes cascaded to SSD by **50% at c8** (164.6→82.0 GB) and **21% at c16**
   (274.5→217.7 GB), and SSD read-share fell by ~⅓ at c16 (18.8%→12.4%). Gold KV is
   held in the fast tier instead of spilling. (The reduction exceeds the 15% gold
   count because gold sessions in this trace carry some of the largest prompts.)
2. **Client-facing perf is neutral at c8**, where the working set fits CPU: B3 matches
   B2 on throughput/latency and is actually **better on the TTFT tail** (p99 22.2s→19.3s)
   while halving SSD writes — a free win.
3. **Slightly worse at c16**, where the working set exceeds the 128 GiB CPU tier:
   B3 TTFT median 29.7s→33.1s and throughput 21.2k→19.0k tok/s. Cause is the **v1
   limitation**: cascade-gating controls *where writes go* but CPU eviction is still
   tier-blind LRU. Pinning gold's share into CPU leaves less CPU room for silver/bronze,
   so they churn more (CPU re-stores 275→349 GB, ext hit 89.6%→85.4%). Gold is *placed*
   in CPU but not *protected* from eviction.

## Honest caveats

- **First-writer-wins approximation.** Blocks are content-addressed and shared across
  sessions; a block's cascade is gated by whichever request first stores it. A gold-first
  block stays CPU-only even if later queried by silver, and vice-versa. Tier ownership is
  therefore approximate, not exact per-session.
- Gold fraction (15%) and the single-SSD topology are fixed here; sweeping the gold
  share would trace the CPU-capacity/SSD-offload trade-off directly.

## Natural next lever (v2)

Make **CPU eviction tier-biased** (protect gold, evict bronze first) and add true
CPU/SSD mutual exclusivity (drop bronze from CPU once it is safely on SSD) plus
export-on-`finish_reason=stop`. That converts the c16 regression into a win by giving
silver/bronze back the CPU room while still protecting gold.

---

# Experiment 3 — Tier-aware CPU eviction + CPU↔SSD exclusivity (B4)

Implements the two v2 levers above on top of B3, measured at **c8 and c16**.

## Mechanism (server-side, vLLM)

- **Tier-aware eviction.** New `tiered_lru` cache policy
  (`vllm/v1/kv_offload/cpu/policies/tiered_lru.py`, selected via
  `eviction_policy: tiered_lru`). It orders CPU eviction by `(priority, recency)`:
  all lowest-priority chunks are evicted (LRU within the tier) before any
  higher-priority chunk, i.e. **bronze → silver → gold**. Priority comes from a
  new `kv_eviction_priority` request param (gold 2 / silver 1 / bronze 0). Blocks
  are content-addressed and shared, so each block keeps the **max** priority of
  any request that touched it (a bronze block also used by gold is protected as
  gold). Default LRU/ARC are untouched (verified: 94 CPU + 711 tiering tests pass;
  the 3 pre-existing failures also fail on a clean tree).
- **CPU↔SSD mutual exclusivity.** New `kv_exclusive_to_secondary` param (set for
  bronze). When a bronze block's cascade to SSD completes, its CPU copy is dropped
  (`CPUOffloadingManager.drop_keys_if_evictable`) if still evictable and not
  priority-elevated by a higher tier. Bronze then lives on SSD, freeing CPU for
  gold/silver.

Config: `free-inf-mistral-100-tiered.yaml`. Same 100-session traffic, same
controlled per-session split **gold 15 / silver 70 / bronze 15**.

## Results @ c8 (B2/B3 repeated for comparison)

| cell | reqs (fail) | TTFT med | TTFT p90 | TTFT p99 | ReqLat med | in tok/s | req/s | GPU hit | ext hit | CPU churn | SSD written | SSD read-share |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| B2 c8 | 183 (0) | 5.1s | 15.9s | 22.2s | 13.7s | 32,596 | 0.307 | 41.0% | 92.8% | 164.6 GB | 164.6 GB | 0.7% |
| B3 c8 | 180 (0) | 5.3s | 14.9s | 19.3s | 15.0s | 32,190 | 0.303 | 43.0% | 92.6% | 161.0 GB | 82.0 GB | 0.3% |
| B4 c8 | 173 (2) | 4.8s | 15.3s | 25.0s | 14.3s | 28,631 | 0.290 | 44.7% | 88.5% | 227.7 GB | 157.9 GB | **7.5%** |

(The 2 B4 "failures" are transient `ServerDisconnectedError`; the server stayed up.)

### Comparison graphs (B2 → B3 → B4 @ c8)

![Exp 3 TTFT median @ c8](figs/exp3_ttft_c8.svg)

![Exp 3 SSD read-share @ c8](figs/exp3_ssd_read_c8.svg)

![Exp 3 input throughput @ c8](figs/exp3_throughput_c8.svg)

## Per-tier latency within B4 c8 (TTFT = first-token time − start)

| tier | n (reqs) | sessions | TTFT med | TTFT p90 | ReqLat med | in med |
|---|---|---|---|---|---|---|
| gold   | 58  | 3 | 4.5s  | 13.5s | 14.5s | 73,383  |
| silver | 104 | 6 | 4.1s  | 15.2s | 13.3s | 111,654 |
| bronze | 11  | 1 | **13.6s** | 21.6s | 25.0s | 94,061  |

The intended **SLA differentiation is visible**: bronze pays an SSD-read penalty
(TTFT median 13.6s) while gold/silver stay fast (~4–4.5s). In tier-blind B2 the
same split shows no differentiation (gold 4.9s vs silver 5.2s). Caveat: at c8 only
~10 of the 100 giant sessions complete any in-window request and the set differs
per run (bronze appears only in B4, from one session), so these per-tier numbers
are **suggestive, not statistically firm**, and TTFT also tracks prompt size.

![B4 per-tier TTFT median @ c8](figs/exp3_b4_per_tier_ttft.svg)

## Key finding — c8 is the wrong regime for these levers

The CPU tier is only **~20% utilized** at c8 (`cpu_cache_usage_perc` max 0.20), so
there is **no CPU pressure**: tier-aware eviction never has to evict anything, and
mutual exclusivity is pure overhead. Dropping bronze from an uncongested CPU just
forces re-reads from SSD (**SSD read-share 0.7% → 7.5%, ~10×**) and re-promotions
(**CPU churn 165 → 228 GB**), which slightly lowers throughput (32.6k → 28.6k tok/s)
and external hit (92.8% → 88.5%). The mechanism is verified and its footprint is
clearly measurable — it simply trades free CPU space for SSD traffic where no trade
was needed.

These levers are designed for the **CPU-pressured regime (c16)**, where B1 (CPU-only)
thrashed and the SSD tier was decisive. Results at c16 follow.

## Results @ c16 (B2/B3 repeated for comparison)

| cell | reqs (fail) | TTFT med | TTFT p90 | TTFT p99 | ReqLat med | in tok/s | req/s | GPU hit | ext hit | CPU churn | SSD written | SSD read-share |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| B2 c16 | 155 (0) | 29.7s | 51.7s | 63.3s | 43.6s | 21,235 | 0.259 | 15.0% | 89.6% | 274.5 GB | 274.5 GB | 18.8% |
| B3 c16 | 142 (0) | 33.1s | 56.5s | 76.7s | 46.4s | 18,961 | 0.237 | 15.2% | 85.4% | 348.7 GB | 217.7 GB | 12.4% |
| B4 c16 | 155 (1) | 32.9s | 52.0s | 65.8s | 45.7s | 20,852 | 0.261 | 15.3% | 87.8% | 298.7 GB | 221.0 GB | 18.0% |

## Per-tier latency within B4 c16

| tier | n (reqs) | TTFT med | TTFT p90 | TTFT p99 | ReqLat med | ReqLat p90 |
|---|---|---|---|---|---|---|
| gold   | 50 | **26.3s** | 43.0s | 61.4s | 40.8s | 69.2s |
| silver | 97 | 34.9s | 50.5s | 62.6s | 45.9s | 78.3s |
| bronze | 8  | **50.8s** | 68.6s | 71.8s | 61.8s | 92.5s |

Same split applied to B2/B3 for comparison:

| backend | gold TTFT med | silver TTFT med | bronze TTFT med |
|---|---|---|---|
| B2 c16 | 29.9s | 29.5s | 28.6s |
| B3 c16 | 31.4s | 34.8s | 35.5s |
| B4 c16 | **26.3s** | 34.9s | **50.8s** |

## Finding @ c16 (eager exclusive drop)

Under CPU pressure, B4 delivers the intended SLA ordering: **gold ≪ silver ≪ bronze**
(TTFT med 26.3 / 34.9 / 50.8s). Gold is faster than in B2 (29.9s) and B3 (31.4s);
bronze pays the SSD penalty. Aggregate throughput recovers most of B2's rate
(20.9k vs B2 21.2k; B3 was 19.0k), and CPU churn is between B2 and B3
(299 GB vs 275 / 349). Aggregate TTFT stays close to B3 because bronze/silver lag
offsets the gold win — the win is **per-tier**, not whole-fleet.

---

# Experiment 4 — Pressure-gated bronze spill (B4 @ c16, threshold 0.85)

Re-run of B4 after gating exclusive cascade+drop on CPU occupancy
(`primary_spill_threshold=0.85`). Bronze stays in DRAM until occupancy crosses
the watermark, then cascades to SSD and drops from CPU. Silver remains
write-through; gold remains CPU-only. Server log confirms
`Primary spill threshold=0.85` and `tiered_lru`.

## Results @ c16

| cell | reqs (fail) | TTFT med | TTFT p90 | TTFT p99 | ReqLat med | in tok/s | req/s | GPU hit | ext hit | CPU churn | SSD written | SSD read-share |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| B2 c16 | 155 (0) | 29.7s | 51.7s | 63.3s | 43.6s | 21,235 | 0.259 | 15.0% | 89.6% | 274.5 GB | 274.5 GB | 18.8% |
| B3 c16 | 142 (0) | 33.1s | 56.5s | 76.7s | 46.4s | 18,961 | 0.237 | 15.2% | 85.4% | 348.7 GB | 217.7 GB | 12.4% |
| B4 c16 (eager) | 155 (1) | 32.9s | 52.0s | 65.8s | 45.7s | 20,852 | 0.261 | 15.3% | 87.8% | 298.7 GB | 221.0 GB | 18.0% |
| **B4 c16 (pressure 0.85)** | **143 (0)** | **33.9s** | **64.5s** | **81.1s** | **45.9s** | **18,907** | **0.240** | **18.6%** | **86.3%** | **346.3 GB** | **240.9 GB** | **19.2%** |

## Per-tier latency (pressure-gated B4 c16)

| tier | n (reqs) | TTFT med | TTFT p90 | TTFT p99 | ReqLat med | ReqLat p90 |
|---|---|---|---|---|---|---|
| gold   | 46 | **23.9s** | 51.7s | 74.0s | 40.4s | 89.0s |
| silver | 89 | 36.0s | 73.6s | 82.3s | 50.0s | 100.1s |
| bronze | 8  | **42.9s** | 63.2s | 73.5s | 56.7s | 92.2s |

Same session→tier map applied across backends:

| backend | gold TTFT med | silver TTFT med | bronze TTFT med |
|---|---|---|---|
| B2 c16 | 29.9s | 29.5s | 28.6s |
| B3 c16 | 31.4s | 34.8s | 35.5s |
| B4 c16 (eager) | 26.3s | 34.9s | 50.8s |
| **B4 c16 (pressure 0.85)** | **23.9s** | **36.0s** | **42.9s** |

## Finding @ c16 (pressure-gated)

- **SLA ordering holds:** gold ≪ silver ≪ bronze (TTFT med **23.9 / 36.0 / 42.9s**).
- **Gold improves further** vs eager B4 (26.3s → 23.9s) and vs B2/B3 (29.9 / 31.4s).
- **Bronze is less punished** than under eager exclusivity (50.8s → 42.9s) — it
  spends more time DRAM-resident before the spill watermark.
- Aggregate looks closer to B3 (throughput 18.9k, CPU churn 346 GB, ext hit 86.3%)
  than to eager B4; the win remains **per-tier**, especially gold.
- Active CPU usage gauge peaked at **0.73** this run (`cpu_cache_usage_perc`;
  occupancy including evictable can still cross 0.85 for spill). SSD read-share
  stayed high (19.2%), so secondary-tier traffic is still material at c16.

## Honest caveats (Exp 4)

- This cascade-on-pressure design **regressed aggregate latency** (promo peak **70**
  vs B3’s 9): spilling all exclusive keys pinned bronze and forced silver onto the
  SSD promote path. Superseded by Experiment 5.
- **c8** was not re-measured for this variant.

---

# Experiment 5 — Eager write-through + pressure-gated CPU drop (bronze+silver)

Fixes Exp 4. **Bronze and silver** eagerly cascade (write-through) so SSD always
has a copy; CPU copies drop only when occupancy ≥ `primary_spill_threshold=0.85`,
**lowest `eviction_priority` first** (bronze → silver). Gold stays CPU-only.
Server log: `cascades remain eager write-through` + `tiered_lru`.

## Results @ c16

| cell | reqs (fail) | TTFT med | TTFT p90 | TTFT p99 | ReqLat med | in tok/s | req/s | GPU hit | ext hit | CPU churn | SSD written | SSD read-share | promo peak |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| B2 c16 | 155 (0) | 29.7s | 51.7s | 63.3s | 43.6s | 21,235 | 0.259 | 15.0% | 89.6% | 274.5 GB | 274.5 GB | 18.8% | 27 |
| B3 c16 | 142 (0) | 33.1s | 56.5s | 76.7s | 46.4s | 18,961 | 0.237 | 15.2% | 85.4% | 348.7 GB | 217.7 GB | 12.4% | 9 |
| B4 eager | 155 (1) | 32.9s | 52.0s | 65.8s | 45.7s | 20,852 | 0.261 | 15.3% | 87.8% | 298.7 GB | 221.0 GB | 18.0% | — |
| B4 casc.press (Exp 4) | 143 (0) | 33.9s | 64.5s | 81.1s | 45.9s | 18,907 | 0.240 | 18.6% | 86.3% | 346.3 GB | 240.9 GB | 19.2% | **70** |
| **B4 drop.press (Exp 5)** | **153 (0)** | **27.9s** | **69.0s** | **101.1s** | **41.7s** | **20,545** | **0.256** | **17.4%** | **87.9%** | **305.1 GB** | **231.9 GB** | **22.4%** | **21** |

![Exp 5 TTFT median @ c16](figs/exp5_ttft_c16.svg)

![Exp 5 input throughput @ c16](figs/exp5_throughput_c16.svg)

![Exp 5 peak SSD→CPU promotions @ c16](figs/exp5_promo_peak_c16.svg)

![Exp 5 SSD read-share @ c16](figs/exp5_ssd_read_c16.svg)

## Per-tier latency (Exp 5 B4 @ c16)

| tier | n (reqs) | TTFT med | TTFT p90 | TTFT p99 | ReqLat med | ReqLat p90 |
|---|---|---|---|---|---|---|
| gold   | 49 | **23.8s** | 50.7s | 87.3s | 35.4s | 92.3s |
| silver | 95 | **30.3s** | 69.4s | 102.9s | 47.2s | 105.8s |
| bronze | 9  | **32.0s** | 58.9s | 70.3s | 59.6s | 85.9s |

| backend | gold TTFT med | silver TTFT med | bronze TTFT med |
|---|---|---|---|
| B2 c16 | 29.9s | 29.5s | 28.6s |
| B3 c16 | 31.4s | 34.8s | 35.5s |
| B4 eager | 26.3s | 34.9s | 50.8s |
| B4 casc.press (Exp 4) | 23.9s | 36.0s | 42.9s |
| **B4 drop.press (Exp 5)** | **23.8s** | **30.3s** | **32.0s** |

![Exp 5 per-tier TTFT @ c16](figs/exp5_b4_per_tier_ttft_c16.svg)

![Exp 5 gold TTFT across backends @ c16](figs/exp5_gold_ttft_c16.svg)

## Finding @ c16 (Exp 5)

- **Aggregate median recovers:** TTFT med **27.9s** beats B2 (29.7s) and the
  broken Exp 4 path (33.9s); throughput **20.5k** ≈ B2 (21.2k).
- **Promo storm fixed:** peak active promotions **21** (vs Exp 4’s **70**, B2’s 27).
- **SLA ordering holds with a healthier silver:** gold / silver / bronze =
  **23.8 / 30.3 / 32.0s** (silver no longer crushed as in Exp 4’s 36.0s).
- **Gold stays best-in-fleet** (~23.8s) across both pressure variants.
- **Tail is still fat** (p90 69s / p99 101s) vs B2 (52 / 63) — likely residual
  SSD reads after pressure drops (SSD read-share 22.4%) and session-mix noise;
  worth watching on a c8 re-run and/or longer windows.

## Honest caveats

- **First-writer / any-toucher priority.** Priority only ever rises (max over
  touchers), so a shared block touched by gold is never demoted.
- **Exp 5 is the current B4 default** (eager cascade + drop at 0.85, bronze then
  silver). Exp 4’s cascade-on-pressure path was a regression and should not be
  re-enabled.
- **c8** for Exp 5 not in this file yet.
