# User-Tier-Aware KV Placement — Implementation Reference

This document describes the end-to-end design of the tier-aware KV-cache
placement policy built on vLLM's `OffloadingConnector` /
`TieringOffloadingSpec`, and the loadgen-side plumbing in inference-perf.
It is the reference for what was implemented, why, and how to re-run
experiments.

Related artifacts:
- Results: [`RESULTS.md`](RESULTS.md)
- Sweep runner: `scripts/run_placement_baselines.sh`
- Client configs: `free-inf-mistral-100.yaml`, `*-tieraware.yaml`, `*-tiered.yaml`
- Summarizers: `scripts/summarize_baselines.py`, `scripts/summarize_tiers.py`

---

## 1. Goals

Place KV by **user tier** under a fixed topology (GPU → CPU/DRAM primary →
local SSD secondary):

| Tier   | Intent |
|--------|--------|
| **gold**   | Stay in the fast path (GPU/CPU). Never spill to SSD. Highest CPU eviction protection. |
| **silver** | Write-through to SSD; mid CPU eviction priority. |
| **bronze** | Lowest priority. Stay in DRAM until CPU is under pressure; then cascade to SSD and drop from CPU (mutual exclusivity). |

Constraints from the product design:
- Local SSD only (no GDS / remote file server in this experiment).
- Treat GPU+CPU as one fast entity for gold; lower tiers may live on SSD.
- No hard pinning — gold is protected by eviction priority + no-SSD cascade, not by a pin bit.
- Tier assignment is **loadgen-side** (controllable proportions), not hardcoded in the trace.
- Blocks are **content-addressed** and shared across sessions → ownership is approximate (max-priority / first-writer semantics).

---

## 2. Architecture overview

```
  inference-perf (loadgen)
       │  per-session x-tier + kv_transfer_params in chat body
       ▼
  vLLM OpenAI API  ──►  OffloadingConnectorScheduler
                              │  parses kv_* params → ReqContext
                              ▼
                    TieringOffloadingManager
                       │
          ┌────────────┼────────────────┐
          ▼            ▼                ▼
   CPU primary    FS secondary     (optional more tiers)
   (tiered_lru)   (LOCAL SSD)
```

**Roles**
- **Scheduler / manager (brains):** lookup, eviction, cascade/promotion jobs, pressure spill.
- **Worker (hands):** GPU↔CPU DMA; FS tier does CPU↔SSD I/O.

**Data path**
- Store: GPU → CPU primary; then (policy permitting) cascade CPU → SSD.
- Load: GPU miss → CPU hit, or SSD hit → promote SSD → CPU → GPU.

---

## 3. Request parameters (`kv_transfer_params`)

Parsed in
`vllm/distributed/kv_transfer/kv_connector/v1/offloading/scheduler.py`
(`_create_req_context`) into fields on `ReqContext`
(`vllm/v1/kv_offload/base.py`):

| JSON key | `ReqContext` field | Meaning |
|----------|--------------------|---------|
| `kv_load_tiers` | `load_tier_filter` | Which secondary tiers may serve reads. `[]` = none (CPU-only loads). |
| `kv_store_tiers` | `store_tier_filter` | Which secondary tiers may receive cascades. `[]` = none (CPU-only stores). |
| `kv_eviction_priority` | `eviction_priority` | Integer; higher = evicted later by `tiered_lru`. |
| `kv_exclusive_to_secondary` | `exclusive_to_secondary` | Pressure-gated cascade+drop (bronze). |

Defaults preserve legacy behavior: filters = ALL, priority = 0, exclusive = false.

### B4 assignment (loadgen)

Config: `free-inf-mistral-100-tiered.yaml` → `data.weka_trace_replay.tier_injection`:

```yaml
proportions: { gold: 0.2, silver: 0.6, bronze: 0.2 }  # realized ~15/70/15 at N=100
sticky_header: "x-session-sticky-nonexistent"         # → per-session source_id
transfer_params:
  gold:
    kv_load_tiers: []
    kv_store_tiers: []
    kv_eviction_priority: 2
  silver:
    kv_eviction_priority: 1
  bronze:
    kv_eviction_priority: 0
    kv_exclusive_to_secondary: true
```

Per-session assignment (absent sticky header → `session.source_id`) holds
proportions fixed. Sticky-on-tenant (`x-fi-user-id`) was abandoned for
experiments because a few large tenants skew the mix.

Plumbing:
- `inference_perf/datagen/weka_trace_replay_datagen.py` assigns tier, sets
  session headers + `kv_transfer_params`, logs
  `Tier assignment map (json): {...}` for per-tier latency joins.
- `inference_perf/apis/chat.py` puts `kv_transfer_params` into the request body.

---

## 4. Server policy pieces

### 4.1 Cascade gate (`store_tier_filter`) — B3

In `TieringOffloadingManager.complete_store` and
`_cascade_existing_chunks_to_request_level_tiers`:

```text
if not req_context.store_tier_filter.allows(tier.medium, tier.locality):
    skip cascade
```

Gold with `kv_store_tiers: []` never cascades → KV stays in CPU primary.

### 4.2 Tier-aware CPU eviction (`tiered_lru`) — B4

File: `vllm/v1/kv_offload/cpu/policies/tiered_lru.py`  
Registered as `"tiered_lru"` in `cpu/policies/factory.py`.  
Selected via `eviction_policy: tiered_lru` in `kv_connector_extra_config`.

Eviction order key: `(priority, recency…)` so **bronze → silver → gold**,
LRU within a priority. Implemented by overriding `LRUCachePolicy._order_key`
(default LRU is identity → unchanged).

Shared blocks: each key keeps **max** priority of any store/access
(`peek_priority` / `_bump`). Priority only rises (gold-touched block stays
protected even if bronze also used it).

### 4.3 Pressure-gated CPU drop after eager write-through — B4

**Problem (eager drop):** Cascading then immediately dropping bronze from CPU
caused SSD→CPU promote storms even when DRAM was mostly empty (c8).

**Problem (cascade-on-pressure):** Delaying bronze cascade until 85% occupancy,
then async-spilling *all* spillable keys, **pinned** bronze via `prepare_read`
and forced silver onto the SSD promote path (c16 regression, promo peak ~70).

**Current fix:** Eager write-through cascade for **bronze and silver**; drop
CPU copies only when occupancy ≥ `primary_spill_threshold` (**0.85**),
**lowest `eviction_priority` first** (bronze → silver). Gold never cascades.

| Tier | Cascade | CPU drop |
|------|---------|----------|
| gold | Never (`kv_store_tiers: []`) | N/A (CPU-only) |
| silver | Eager write-through + `exclusive_to_secondary` | Only at ≥0.85, after bronze |
| bronze | Eager write-through + `exclusive_to_secondary` | Only at ≥0.85, first |

On cascade success, keys enter `_spillable_priority`. `_drop_under_pressure()`
(from cascade completion, `prepare_store`, `on_schedule_end`) drops ready
unpinned keys while occupancy stays ≥ threshold. Shared blocks elevated by
gold are removed from the spill set and kept in CPU.

Occupancy: `(allocated - len(free_list)) / num_chunks`. Threshold `0.0` =
legacy drop-as-soon-as-cascaded.

### 4.4 Mutual exclusivity drop

`CPUOffloadingManager.drop_keys_if_evictable(keys, max_priority=…)` removes
ready, unpinned chunks. Called when an exclusive cascade completes. Skips
chunks with retained priority above `max_priority`.

---

## 5. Backend matrix (experiments)

| Backend | Server topology | Client config | Policy |
|---------|-----------------|---------------|--------|
| **B0** `b0_nooffload` | GPU only | baseline | — |
| **B1** `b1_cpu` | CPUOffloadingSpec, LRU, 128 GiB | baseline | — |
| **B2** `b2_cpu_ssd` | Tiering + FS SSD, LRU | baseline | tier-blind |
| **B3** `b3_tieraware` | same as B2, LRU | tieraware yaml | gold no-SSD cascade |
| **B4** `b4_tiered` | same + `tiered_lru` + `primary_spill_threshold=0.85` | tiered yaml | + priority eviction + pressure-gated bronze spill |

Common server knobs: `--block-size 256`, `--gpu-memory-utilization 0.90`,
`--max-model-len 262144`, prefix caching on, Ministral-3-8B-Instruct,
`PYTHONPATH` includes `scripts/pycompat` (`os.memfd_create` shim for uv CPython).

---

## 6. Content-addressing caveats

- Blocks are shared across requests/sessions. Cascade is gated by the
  **storing** request’s filters (first-writer approximation).
- Eviction priority is **max over touchers** (first-higher-wins / never demote).
- Tier ownership is therefore approximate, not exact per-session.
- Over long runs priority can drift upward; acceptable while gold is a small
  fraction and CPU-only.

---

## 7. How to measure

### Overall cell metrics
```bash
cd /home/ubuntu/amit/Inference-perf-internal
.venv/bin/python scripts/summarize_baselines.py
```
Reads `summary_lifecycle_metrics.json` + greps server.log for GPU/external
hit rates and summed `kv_offload_store_bytes`.

### Per-tier latency
```bash
.venv/bin/python scripts/summarize_tiers.py \
  --map benchmarks/placement-baselines/b4_tiered/concurrency_16 \
  benchmarks/placement-baselines/b2_cpu_ssd/concurrency_16 \
  benchmarks/placement-baselines/b3_tieraware/concurrency_16 \
  benchmarks/placement-baselines/b4_tiered/concurrency_16
```
Joins `per_request_lifecycle_metrics.json` to the
`Tier assignment map (json)` line in `client.log`. TTFT =
`output_token_times[0] - start_time`. Use `--map` so tier-blind B2 gets the
same session→tier assignment as B4.

### Confirm policy at server boot
Look in `server.log` for:
```text
Created TieringOffloadingManager with primary tier (tiered_lru, …)
Primary spill threshold=0.85 …
```

### Confirm tier split
In `client.log`:
```text
Tier injection via header 'x-tier' over 100 session(s): {'bronze': 15, 'gold': 15, 'silver': 70}
```

---

## 8. File map (code)

### vLLM
| Path | Role |
|------|------|
| `vllm/v1/kv_offload/base.py` | `ReqContext` filters, `eviction_priority`, `exclusive_to_secondary` |
| `vllm/distributed/.../offloading/scheduler.py` | Parse `kv_*` params |
| `vllm/v1/kv_offload/cpu/policies/lru.py` | `_order_key` hook |
| `vllm/v1/kv_offload/cpu/policies/tiered_lru.py` | Priority-aware LRU |
| `vllm/v1/kv_offload/cpu/policies/factory.py` | Register `tiered_lru` |
| `vllm/v1/kv_offload/cpu/manager.py` | `occupancy()`, `drop_keys_if_evictable` |
| `vllm/v1/kv_offload/tiering/manager.py` | Cascade gate, spill threshold, `_spill_under_pressure` |
| `vllm/v1/kv_offload/tiering/spec.py` | `primary_spill_threshold` config |

### inference-perf
| Path | Role |
|------|------|
| `inference_perf/config/datagen/replay.py` | `TierInjectionConfig.transfer_params` |
| `inference_perf/datagen/weka_trace_replay_datagen.py` | Assign tier, kv params, assignment map log |
| `inference_perf/apis/base.py` / `chat.py` | Attach `kv_transfer_params` to body |
| `scripts/run_placement_baselines.sh` | Resumable B0–B4 sweep |
| `scripts/pycompat/sitecustomize.py` | `memfd_create` shim |
| `scripts/summarize_baselines.py` / `summarize_tiers.py` | Reporting |

---

## 9. Re-run commands

The sweep **skips** cells that already have `DONE` + non-empty summary.
Clear B4 outputs before a fresh pressure-gated run.

**B4 only, concurrency 8 then 16 (~40+ min wall clock):**

```bash
cd /home/ubuntu/amit/Inference-perf-internal

# Clear prior B4 results so cells are not skipped
rm -rf benchmarks/placement-baselines/b4_tiered

BACKENDS="b4_tiered" CONCS="8 16" \
  setsid bash scripts/run_placement_baselines.sh \
  >benchmarks/placement-baselines/sweep_b4_pressure.out 2>&1 < /dev/null &

# Follow progress
tail -f benchmarks/placement-baselines/sweep_b4_pressure.out
```

**Single concurrency:**

```bash
BACKENDS="b4_tiered" CONCS="8" setsid bash scripts/run_placement_baselines.sh \
  >benchmarks/placement-baselines/sweep_b4_c8.out 2>&1 < /dev/null &

BACKENDS="b4_tiered" CONCS="16" setsid bash scripts/run_placement_baselines.sh \
  >benchmarks/placement-baselines/sweep_b4_c16.out 2>&1 < /dev/null &
```

(Only one sweep at a time — script holds a flock on
`benchmarks/placement-baselines/.sweep.lock`.)

**After the run:**

```bash
.venv/bin/python scripts/summarize_baselines.py
.venv/bin/python scripts/summarize_tiers.py \
  --map benchmarks/placement-baselines/b4_tiered/concurrency_8 \
  benchmarks/placement-baselines/b2_cpu_ssd/concurrency_8 \
  benchmarks/placement-baselines/b3_tieraware/concurrency_8 \
  benchmarks/placement-baselines/b4_tiered/concurrency_8
```

Env overrides of interest: `CPU_BYTES`, `SSD_TIER_DIR`, `DURATION`, `WARMUP`,
`NUM_SESSIONS`, `PORT`, `VLLM_BIN`, `CONFIG_TIERED`.

---

## 10. Expected qualitative outcomes

| Regime | What pressure gate should do |
|--------|------------------------------|
| **c8** (CPU ~20% full) | Bronze stays in DRAM → SSD write/read-share should look more like B3 (less bronze SSD traffic than eager B4). Aggregate latency closer to B2/B3 without the old exclusive-drop tax. |
| **c16** (CPU pressured) | Occupancy crosses 0.85 → bronze cascades + drops; `tiered_lru` evicts bronze before silver/gold. Per-tier TTFT should still order gold ≪ silver ≪ bronze. |

---

## 11. Known limitations / next levers

1. **Spill is async** — crossing the watermark submits cascades; free space
   appears after I/O completes. A sudden multi-GB allocate can still hard-evict
   not-yet-cascaded bronze (same as any non-persisted CPU block).
2. **Silver is still eager write-through** — only bronze is pressure-gated via
   `exclusive_to_secondary`. Silver could be gated the same way if desired.
3. **No export-on-`finish_reason=stop`** yet — finished sessions are not
   actively demoted; they age out via LRU/tiered_lru.
4. **Per-tier latency at c8 is underpowered** — few giant sessions finish in
   the measurement window; treat per-tier tables as suggestive, server-side
   SSD/CPU metrics as the hard evidence.
5. **Priority only rises** — long runs can over-protect shared prefixes.

---

## 12. Changelog (policy evolution)

1. **B0–B2:** Tier-blind baselines; established GPU ≪ CPU < SSD capacity story.
2. **B3:** `kv_store_tiers` cascade gate — gold CPU-only; cut SSD writes ~50% at c8 / ~21% at c16; c16 aggregate slightly worse (tier-blind LRU).
3. **B4:** `tiered_lru` + eager exclusive drop — clear gold/silver/bronze SLA split at c16; eager drop hurt c8.
4. **B4 + pressure gate:** Exclusive cascade/drop only at `primary_spill_threshold` (0.85) — removes low-pressure SSD tax while keeping high-pressure demotion of bronze.
