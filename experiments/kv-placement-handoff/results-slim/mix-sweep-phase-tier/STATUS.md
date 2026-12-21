# Phase-tier mix sweep status

```bash
ROOT=/home/ubuntu/amit/Inference-perf-internal/benchmarks/mix-sweep-phase-tier \
  bash /home/ubuntu/amit/Inference-perf-internal/scripts/mix_sweep_status.sh

# or:
tail -n 30 /home/ubuntu/amit/Inference-perf-internal/benchmarks/mix-sweep-phase-tier/sweep.out
find /home/ubuntu/amit/Inference-perf-internal/benchmarks/mix-sweep-phase-tier -name DONE | wc -l
test -f /home/ubuntu/amit/Inference-perf-internal/benchmarks/mix-sweep-phase-tier/SWEEP_DONE && echo FINISHED || echo RUNNING
```

Expected: 5 mixes × 2 policies × 1 concurrency = **10 cells**.

Per-cell eviction rollups land in `metrics.json` → `server.eviction_by_storage_tier`
(GPU hit rate; CPU LRU + exclusive drops by priority; SSD writes / uncapped).


---
Handoff package (canvases, chat, slim metrics): `experiments/kv-placement-handoff/`.
