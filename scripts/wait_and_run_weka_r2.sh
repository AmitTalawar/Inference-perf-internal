#!/usr/bin/env bash
# Wait until the GPU is free, then run a clean Weka CC mix sweep (r2).
set -uo pipefail

REPO=/home/ubuntu/amit/Inference-perf-internal
OUT_ROOT="${REPO}/benchmarks/mix-sweep-weka-cc-phase-tier"
LOG="${OUT_ROOT}/wait_gpu.log"
mkdir -p "${OUT_ROOT}"

log() { echo "[$(date '+%F %H:%M:%S')] $*" | tee -a "${LOG}"; }

log "waiting for GPU to free (other compute apps)"
while true; do
  apps=$(nvidia-smi --query-compute-apps=pid --format=csv,noheader 2>/dev/null | sed '/^$/d' | wc -l)
  used=$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits 2>/dev/null | head -1 | tr -d ' ')
  if [[ "${apps}" -eq 0 && "${used}" -lt 2000 ]]; then
    log "GPU free: apps=${apps} used_mib=${used}"
    break
  fi
  log "still busy: apps=${apps} used_mib=${used}; sleep 60"
  sleep 60
done

sleep 15
apps=$(nvidia-smi --query-compute-apps=pid --format=csv,noheader 2>/dev/null | sed '/^$/d' | wc -l)
used=$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits 2>/dev/null | head -1 | tr -d ' ')
if [[ "${apps}" -ne 0 || "${used}" -ge 2000 ]]; then
  log "GPU re-occupied after settle; re-exec"
  exec bash "$0"
fi

export REPO OUT_ROOT
export MIX_TEMPLATE="${REPO}/weka-cc-mistral-100-tiered.yaml"
export SSD_TIER_DIR=/home/ubuntu/offload/weka-cc-mix-ssd
export VLLM_CODE=/home/ubuntu/amit/vllm
export VLLM_BIN="${VLLM_CODE}/.venv/bin/vllm"
export INFER_BIN="${REPO}/.venv/bin/inference-perf"
export CONFIG_DIR="${OUT_ROOT}/configs"

rm -rf "${SSD_TIER_DIR}"
mkdir -p "${SSD_TIER_DIR}"
log "launching clean Weka CC mix sweep r2 -> ${OUT_ROOT}"
cd "${REPO}"
exec bash scripts/run_mix_sweep.sh
