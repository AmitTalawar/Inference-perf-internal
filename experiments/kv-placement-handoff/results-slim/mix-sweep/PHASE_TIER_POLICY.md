# Phase + tier KV placement (B4)

## Policy

| State | Priority | Exclusive drop | SSD |
|---|---|---|---|
| hot · gold | 5 | No | Mirror (write-through) |
| hot · silver | 4 | No | Mirror |
| hot · bronze | 3 | No | Mirror |
| paused · gold | 2 | Yes (budgeted) | Mirror + retain |
| paused · silver | 1 | Yes | Mirror + retain |
| paused · bronze | 0 | Yes | Mirror + retain |

- **Phase** from this call’s trace fields: `finish_reason=tool_calls` → hot;
  `stop` or ask-user tools → paused.
- **Exclusive** only when paused (all tiers, including gold).
- Under pressure (≥ `primary_spill_threshold`), drop order is lowest priority
  first, capped by `primary_spill_headroom_factor × new_primary_stores/step`.
- Same-tier hot→paused may demote retained priority by clearing the +3 hot
  bonus so a pausing session’s mirrored prefix becomes drop-eligible without
  letting a lower tier demote a higher tier’s block.

## Gold + SSD

Paused-gold exclusive drop requires an SSD copy. Empty `kv_load_tiers` /
`kv_store_tiers` are **not** used under `phase_aware`; gold always mirrors so
shared prefixes remain loadable after a lower-tier exclusive drop.

## Loadgen / compile

- `tier_injection.phase_aware: true` on B4 client YAMLs.
- `GraphCall.attributes` carry `finish_reason` / `step_trigger` / `tool_names`
  (compiled-store `SCHEMA_VERSION=2`). Delete or repath
  `compiled_store_path` if an old v1 store is still present and the run fails
  identity/schema checks — the first cell will recompile.

## Ops

- `run_mix_sweep.sh` / `run_placement_baselines.sh` wipe `SSD_TIER_DIR` before
  every server start and log before/after size.
- Do **not** launch a new mix sweep until this policy is reviewed.
