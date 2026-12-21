# Mix sweep — B2 vs B4 across tier traffic splits

Compares **B2** (tier-blind CPU+SSD, LRU) against **B4** (tiered_lru + eager
write-through for bronze/silver + CPU drop at 85% occupancy, lowest priority
first) under several gold/silver/bronze session mixes.

## Mixes

| slug | gold | silver | bronze |
|------|------|--------|--------|
| g40_s20_b40 | 40% | 20% | 40% |
| g50_s20_b30 | 50% | 20% | 30% |
| g60_s20_b20 | 60% | 20% | 20% |
| g30_s30_b40 | 30% | 30% | 40% |

Default concurrency: **16**. Warmup **300s**, duration **900s**.

## Layout

```
benchmarks/mix-sweep/
  configs/                 # generated client YAMLs
  b2_baseline/<slug>/concurrency_16/
  b4_tiered/<slug>/concurrency_16/
  results_bundle.json      # standardized metrics (after extract)
  sweep.log / sweep.out
  SWEEP_DONE               # present when all cells succeeded
```

B2 configs inject `x-tier` **headers only** (no `kv_transfer_params`) so the
server stays tier-blind while per-tier CDFs stay comparable to B4.

## Launch

```bash
cd /home/ubuntu/amit/Inference-perf-internal
setsid bash scripts/run_mix_sweep.sh >benchmarks/mix-sweep/sweep.out 2>&1 < /dev/null &
tail -f benchmarks/mix-sweep/sweep.out
```

Overrides: `MIXES`, `CONCS`, `POLICIES`, `DURATION`, `WARMUP`, `OUT_ROOT`.

## Extract / refresh bundle

```bash
.venv/bin/python scripts/extract_mix_metrics.py --root benchmarks/mix-sweep
```

Each cell also gets `metrics.json`. Bundle fields include percentile curves
(`ttft_s.p50`, …), per-tier breakdowns, and server churn
(`cpu_store_gb`, `ssd_write_gb`, `ssd_read_share_pct`, promo/cascade peaks).
