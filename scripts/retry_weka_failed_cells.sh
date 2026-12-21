#!/usr/bin/env bash
# Retry only the failed Weka CC mix-sweep cells once GPU memory is free.
# Failed: g30_s30_b40 B2+B4 (startup), g60_s20_b20 B4 (mid-run death).
set -uo pipefail

REPO="${REPO:-/home/ubuntu/amit/Inference-perf-internal}"
OUT_ROOT="${OUT_ROOT:-${REPO}/benchmarks/mix-sweep-weka-cc-phase-tier}"
SSD_TIER_DIR="${SSD_TIER_DIR:-/home/ubuntu/offload/weka-cc-mix-ssd}"
MIX_TEMPLATE="${MIX_TEMPLATE:-${REPO}/weka-cc-mistral-100-tiered.yaml}"
CONFIG_DIR="${OUT_ROOT}/configs"
PORT="${PORT:-8000}"
GPU_FREE_MIB="${GPU_FREE_MIB:-5000}"
WAIT_LOG="${OUT_ROOT}/retry_failed.log"

log() { echo "[$(date '+%F %H:%M:%S')] $*" | tee -a "${WAIT_LOG}"; }

wait_gpu() {
  log "waiting for GPU memory.used < ${GPU_FREE_MIB} MiB (and port ${PORT} free)"
  while true; do
    used="$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits -i 0 2>/dev/null | head -1 | tr -d ' ')"
    port_busy=0
    if ss -ltn | grep -q ":${PORT} "; then port_busy=1; fi
    if [[ -n "${used}" && "${used}" -lt "${GPU_FREE_MIB}" && "${port_busy}" -eq 0 ]]; then
      log "GPU free (used=${used} MiB); starting retries"
      return 0
    fi
    log "still busy used=${used:-?}MiB port_busy=${port_busy}; sleep 60"
    sleep 60
  done
}

# Clear DONE only for cells we must redo; remove partial dirs so run_one won't skip.
prepare_cells() {
  # g30 both policies never got DONE — just ensure no stale lock
  rm -rf "${OUT_ROOT}/b2_baseline/g30_s30_b40/concurrency_16"
  rm -rf "${OUT_ROOT}/b4_tiered/g30_s30_b40/concurrency_16"
  # g60 B4 had DONE-like summary? it had DONE but with 98 fails — force redo
  rm -rf "${OUT_ROOT}/b4_tiered/g60_s20_b20/concurrency_16"
  log "cleared failed cell dirs for retry"
}

wait_gpu
prepare_cells

# Restrict sweep to remaining cells only via env overrides.
# Order in run_mix_sweep: for mix in MIXES; for policy in POLICIES
# We need: g60 B4 only, then g30 B2, g30 B4.
# Easiest: run three targeted invocations.

export REPO OUT_ROOT CONFIG_DIR SSD_TIER_DIR MIX_TEMPLATE
export POLICIES MIXES
export CONCS=16

run_subset() {
  local policies="$1" mixes="$2"
  log "=== retry subset policies='${policies}' mixes='${mixes}' ==="
  POLICIES="${policies}" MIXES="${mixes}" \
    bash "${REPO}/scripts/run_mix_sweep.sh" >>"${OUT_ROOT}/retry_failed.out" 2>&1
  local rc=$?
  log "subset rc=${rc}"
  return ${rc}
}

fail=0
# g60 B4 alone
if ! run_subset "b4_tiered" "60,20,20"; then fail=1; fi
# g30 both
if ! run_subset "b2_baseline b4_tiered" "30,30,40"; then fail=1; fi

# refresh bundle
"${REPO}/.venv/bin/python" "${REPO}/scripts/extract_mix_metrics.py" --root "${OUT_ROOT}" \
  | tee -a "${WAIT_LOG}"

if [[ ${fail} -eq 0 ]]; then
  date >"${OUT_ROOT}/RETRY_DONE"
  log "=== retry DONE ok ==="
else
  log "=== retry DONE WITH FAILURES ==="
  exit 1
fi
