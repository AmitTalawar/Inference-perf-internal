# Mix sweep — policy + metrics changes (awaiting approval)

Do **not** launch until this note is approved.

## Policy change (B4 only)

**Before:** when CPU occupancy ≥ `primary_spill_threshold` (0.85), `_drop_under_pressure` could drop **all** spillable keys of a priority class (bronze, then silver) in one shot.

**After (budgeted exclusive drop):**

1. Eager write-through for bronze/silver is unchanged.
2. Gold still uses `kv_load_tiers=[]` / `kv_store_tiers=[]` / priority 2.
3. Exclusive CPU drop still requires occupancy ≥ 0.85 and still prefers bronze → silver; gold-bumped shared blocks are still protected.
4. **New cap:** at most  
   `primary_spill_headroom_factor × (# new primary store chunks this engine step)`  
   keys may be dropped (default factor **2.0**).
5. Budget is shared across `prepare_store` (drop before allocating new slots) and `on_schedule_end` (consume any remaining budget). No whole-class drain beyond the budget.
6. Config knobs (B4 `kv_connector_extra_config`):
   - `primary_spill_threshold=0.85` (unchanged)
   - `primary_spill_headroom_factor=2.0` (new; override via `SPILL_HEADROOM` in `run_mix_sweep.sh`)

**B2 baseline:** still tier-blind LRU + full cascade; no exclusive drop. Same new **logging** applies so we can compare LRU evictions vs B4 exclusive drops.

## Structured logs (server.log, both policies)

| Line | Meaning |
|---|---|
| `KV_POLICY_DROP ...` | Budgeted exclusive drop: occupancy before/after, budget, dropped count, `dropped_by_priority`, step new chunks |
| `KV_POLICY_EVICT source=lru ...` | Capacity LRU eviction during `prepare_store`: count, `by_priority`, occupancy |
| `KV_POLICY_REQ ...` | Per finished request: priority, exclusive flag, prompt/ext query/hit tokens, hit ratio, recompute_tokens, primary/secondary hit/miss, load_filter_skips |

Use `KV_POLICY_REQ` with `eviction_priority=2` to see whether gold often misses a near-full hit (`ext_hit_ratio`, `recompute_tokens`, `load_filter_skips`).

## Prometheus / metrics scrape counters (both policies)

| Metric | Labels | Meaning |
|---|---|---|
| `kv_offload_tiering_primary_occupancy_perc` | — | **True** CPU occupancy (all resident chunks) |
| `kv_offload_tiering_exclusive_drops` | `priority` | Chunks dropped by exclusive pressure path |
| `kv_offload_tiering_exclusive_drop_budget` | — | Sum of drop budgets requested |
| `kv_offload_tiering_lru_evictions` | `priority` | Capacity LRU evictions (`na` on B2) |
| `kv_offload_tiering_load_filter_skips` | `priority` | Secondary lookups skipped by load filter (gold) |
| `kv_offload_tiering_priority_chunk_{queries,hits,misses}` | `priority` | Chunk lookup outcomes by request priority |

`extract_mix_metrics.py` folds these into `metrics.json` / `results_bundle.json` under `server.*` (including `occupancy_peak`, drop/evict totals, and `policy_req_by_priority`).

## Planned sweep (after approval)

```bash
MIXES="10,70,20 40,20,40 50,20,30 60,20,20 30,30,40" \
CONCS=16 WARMUP=300 DURATION=900 SPILL_HEADROOM=2.0 \
setsid bash scripts/run_mix_sweep.sh >benchmarks/mix-sweep/sweep.out 2>&1 < /dev/null &
```

10 cells (2 policies × 5 mixes). Existing `DONE` cells are skipped unless removed — wipe or use a fresh `OUT_ROOT` for a clean re-run.

## Code touchpoints

- `vllm/v1/kv_offload/tiering/manager.py` — budgeted drop + eviction/drop logs
- `vllm/v1/kv_offload/tiering/metrics.py` / `base.py` / `spec.py` — new metrics + headroom config
- `vllm/v1/kv_offload/cpu/manager.py` — `max_keys` on `drop_keys_if_evictable`
- `vllm/distributed/.../offloading/scheduler.py` + `state.py` — `KV_POLICY_REQ`
- `Inference-perf-internal/scripts/{run_mix_sweep,gen_mix_configs,extract_mix_metrics}.py`
