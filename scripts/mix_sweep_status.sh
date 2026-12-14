#!/usr/bin/env bash
# Quick status for the mix sweep (no waiting).
ROOT="${ROOT:-/home/ubuntu/amit/Inference-perf-internal/benchmarks/mix-sweep}"
echo "=== sweep.out (tail) ==="
tail -n 12 "${ROOT}/sweep.out" 2>/dev/null || echo "(no sweep.out)"
echo
echo "=== DONE cells ==="
find "${ROOT}" -name DONE 2>/dev/null | sort
echo
echo "=== SWEEP_DONE? ==="
[[ -f "${ROOT}/SWEEP_DONE" ]] && echo yes || echo no
echo
echo "=== bundle ==="
if [[ -f "${ROOT}/results_bundle.json" ]]; then
  /home/ubuntu/amit/Inference-perf-internal/.venv/bin/python - <<PY
import json
b=json.load(open("${ROOT}/results_bundle.json"))
print(f"n_done={b.get('n_done')}/{b.get('n_total')}")
for c in b.get("cells",[]):
    print(f"  {c.get('policy')}/{c.get('mix')}/c{c.get('concurrency')} done={c.get('done')}")
PY
else
  echo "(no results_bundle.json yet)"
fi
