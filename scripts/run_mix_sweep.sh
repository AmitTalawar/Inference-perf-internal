#!/usr/bin/env bash
# Mix sweep: B2 (tier-blind baseline) vs B4 (phase+tier + budgeted pressure drop)
# across gold/silver/bronze traffic mixes.
#
# Default mixes: 10/70/20, 40/20/40, 50/20/30, 60/20/20, 30/30/40
# Default concurrency: 16 (CPU-pressure regime where placement matters)
# Warmup/duration stay at 300/900 unless overridden.
# B4 exclusive drop budget: primary_spill_headroom_factor × new stores/step (default 2).
# B4 client configs set tier_injection.phase_aware (hot keeps DRAM; paused
# exclusive-drops all tiers including gold; gold mirrors to SSD).
# Each cell wipes SSD_TIER_DIR before start_server (no residue across runs).
# First cell after a SCHEMA_VERSION bump recompiles the weka store.
#
# Self-contained: generates configs, runs cells, extracts metrics_bundle.
# Launch with setsid and leave it; do not attach an interactive waiter.
#
# Example:
#   setsid bash scripts/run_mix_sweep.sh >benchmarks/mix-sweep/sweep.out 2>&1 < /dev/null &
set -uo pipefail

REPO="${REPO:-/home/ubuntu/amit/Inference-perf-internal}"
VLLM_CODE="${VLLM_CODE:-/home/ubuntu/amit/vllm}"
VLLM_BIN="${VLLM_BIN:-${VLLM_CODE}/.venv/bin/vllm}"
INFER_BIN="${INFER_BIN:-${REPO}/.venv/bin/inference-perf}"
PY="${REPO}/.venv/bin/python"
MODEL="${MODEL:-mistralai/Ministral-3-8B-Instruct-2512}"

OUT_ROOT="${OUT_ROOT:-${REPO}/benchmarks/mix-sweep}"
CONFIG_DIR="${CONFIG_DIR:-${OUT_ROOT}/configs}"
SSD_TIER_DIR="${SSD_TIER_DIR:-/home/ubuntu/offload/fi-mix-ssd}"
# Client YAML template for gen_mix_configs.py (FI or Weka CC).
MIX_TEMPLATE="${MIX_TEMPLATE:-${REPO}/free-inf-mistral-100-tiered.yaml}"
PYCOMPAT_DIR="${PYCOMPAT_DIR:-${REPO}/scripts/pycompat}"

PORT="${PORT:-8000}"
BLOCK_SIZE="${BLOCK_SIZE:-256}"
MAX_MODEL_LEN="${MAX_MODEL_LEN:-262144}"
GPU_UTIL="${GPU_UTIL:-0.90}"
CPU_BYTES="${CPU_BYTES:-137438953472}"

NUM_SESSIONS="${NUM_SESSIONS:-100}"
DURATION="${DURATION:-900}"
WARMUP="${WARMUP:-300}"
CONCS="${CONCS:-16}"
MIXES="${MIXES:-10,70,20 40,20,40 50,20,30 60,20,20 30,30,40}"
POLICIES="${POLICIES:-b2_baseline b4_tiered}"
SPILL_HEADROOM="${SPILL_HEADROOM:-2.0}"
READY_TIMEOUT="${READY_TIMEOUT:-1800}"

mkdir -p "${OUT_ROOT}"
RUN_LOG="${OUT_ROOT}/sweep.log"
LOCK_FILE="${OUT_ROOT}/.sweep.lock"
exec 9>"${LOCK_FILE}"
if ! flock -n 9; then
  echo "another mix sweep holds ${LOCK_FILE}; exiting" >&2
  exit 1
fi

log() { echo "[$(date '+%F %H:%M:%S')] $*" | tee -a "${RUN_LOG}"; }

mix_slug() {
  # 40,20,40 -> g40_s20_b40
  local g s b
  IFS=',' read -r g s b <<<"$1"
  echo "g${g}_s${s}_b${b}"
}

kv_cfg_for() {
  local policy="$1"
  case "${policy}" in
    b2_baseline)
      printf '{"kv_connector":"OffloadingConnector","kv_role":"kv_both","kv_connector_extra_config":{"spec_name":"TieringOffloadingSpec","cpu_bytes_to_use":%s,"block_size":%s,"eviction_policy":"lru","secondary_tiers":[{"type":"fs","root_dir":"%s","locality":"LOCAL"}]}}' \
        "${CPU_BYTES}" "${BLOCK_SIZE}" "${SSD_TIER_DIR}" ;;
    b4_tiered)
      printf '{"kv_connector":"OffloadingConnector","kv_role":"kv_both","kv_connector_extra_config":{"spec_name":"TieringOffloadingSpec","cpu_bytes_to_use":%s,"block_size":%s,"eviction_policy":"tiered_lru","primary_spill_threshold":0.85,"primary_spill_headroom_factor":%s,"secondary_tiers":[{"type":"fs","root_dir":"%s","locality":"LOCAL"}]}}' \
        "${CPU_BYTES}" "${BLOCK_SIZE}" "${SPILL_HEADROOM}" "${SSD_TIER_DIR}" ;;
    *) log "unknown policy ${policy}"; return 1 ;;
  esac
}

client_config_for() {
  local policy="$1" slug="$2"
  case "${policy}" in
    b2_baseline) echo "${CONFIG_DIR}/b2_label_${slug}.yaml" ;;
    b4_tiered) echo "${CONFIG_DIR}/b4_policy_${slug}.yaml" ;;
    *) return 1 ;;
  esac
}

stop_server() {
  if [[ -n "${SERVER_PID:-}" ]]; then
    kill -TERM -- "-${SERVER_PID}" 2>/dev/null || true
  fi
  pkill -f "vllm serve" 2>/dev/null || true
  pkill -f "VLLM::Engine" 2>/dev/null || true
  for _ in $(seq 1 30); do
    curl -sf "http://127.0.0.1:${PORT}/v1/models" >/dev/null 2>&1 || break
    sleep 1
  done
  local used=""
  for _ in $(seq 1 90); do
    used="$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits -i 0 2>/dev/null | head -1 | tr -d ' ')"
    if [[ -z "${used}" || "${used}" -lt 2000 ]]; then
      return 0
    fi
    sleep 2
  done
  log "WARN: GPU memory not drained (used=${used} MiB)"
}

clean_shm() { rm -rf /dev/shm/* 2>/dev/null || true; }

wait_ready() {
  local log_file="$1"
  for _ in $(seq 1 "${READY_TIMEOUT}"); do
    if curl -sf "http://127.0.0.1:${PORT}/v1/models" >/dev/null 2>&1; then
      return 0
    fi
    if ! kill -0 "${SERVER_PID}" 2>/dev/null; then
      log "ERROR: server ${SERVER_PID} died; see ${log_file}"
      return 1
    fi
    sleep 1
  done
  log "ERROR: server not ready in ${READY_TIMEOUT}s; see ${log_file}"
  return 1
}

wipe_ssd_tier() {
  # Residue from prior cells (or crashed runs) must not leak into the next
  # cell's SSD hit/promote stats. Always destroy and recreate the tier root.
  local before="missing" after="missing"
  if [[ -e "${SSD_TIER_DIR}" ]]; then
    before="$(du -sh "${SSD_TIER_DIR}" 2>/dev/null | awk '{print $1}')"
  fi
  log "SSD wipe: removing ${SSD_TIER_DIR} (was ${before})"
  rm -rf "${SSD_TIER_DIR}"
  mkdir -p "${SSD_TIER_DIR}"
  after="$(du -sh "${SSD_TIER_DIR}" 2>/dev/null | awk '{print $1}')"
  log "SSD wipe: recreated ${SSD_TIER_DIR} (now ${after})"
}

start_server() {
  local policy="$1" log_file="$2"
  local kv_cfg; kv_cfg="$(kv_cfg_for "${policy}")"
  wipe_ssd_tier
  local serve_argv=(
    "${VLLM_BIN}" serve "${MODEL}"
    --host 0.0.0.0 --port "${PORT}"
    --block-size "${BLOCK_SIZE}"
    --gpu-memory-utilization "${GPU_UTIL}"
    --max-model-len "${MAX_MODEL_LEN}"
    --enable-prefix-caching
    --tensor-parallel-size 1
    --tokenizer-mode mistral --config-format mistral --load-format mistral
    --kv-transfer-config "${kv_cfg}"
  )
  log "starting vLLM policy=${policy} kv='${kv_cfg}'"
  CUDA_VISIBLE_DEVICES=0 PYTHONUNBUFFERED=1 PYTHONHASHSEED=0 \
    PYTHONPATH="${PYCOMPAT_DIR}${PYTHONPATH:+:${PYTHONPATH}}" \
    VLLM_ALLOW_LONG_MAX_MODEL_LEN=1 VLLM_ENGINE_READY_TIMEOUT_S=1800 \
    VLLM_KV_CONNECTOR_HIT_LOG=1 VLLM_SERVER_DEV_MODE=1 \
    setsid "${serve_argv[@]}" >"${log_file}" 2>&1 &
  SERVER_PID=$!
  log "server pid=${SERVER_PID} log=${log_file}"
}

extract_cell() {
  local cell="$1"
  "${PY}" "${REPO}/scripts/extract_mix_metrics.py" --cell "${cell}" \
    >>"${OUT_ROOT}/extract.log" 2>&1 || log "WARN: extract failed for ${cell}"
}

run_one() {
  local policy="$1" mix="$2" conc="$3"
  local slug; slug="$(mix_slug "${mix}")"
  local out_dir="${OUT_ROOT}/${policy}/${slug}/concurrency_${conc}"
  if [[ -f "${out_dir}/DONE" && -s "${out_dir}/summary_lifecycle_metrics.json" ]]; then
    log "skip ${policy}/${slug}/c${conc} (DONE)"
    extract_cell "${out_dir}"
    return 0
  fi
  rm -rf "${out_dir}"
  mkdir -p "${out_dir}"
  local server_log="${out_dir}/server.log"
  local client_log="${out_dir}/client.log"
  local client_config; client_config="$(client_config_for "${policy}" "${slug}")"
  if [[ ! -f "${client_config}" ]]; then
    log "ERROR: missing config ${client_config}"
    return 1
  fi

  stop_server
  clean_shm
  start_server "${policy}" "${server_log}"
  if ! wait_ready "${server_log}"; then
    stop_server
    return 1
  fi
  log "ready; inference-perf ${policy}/${slug} c=${conc} dur=${DURATION} warmup=${WARMUP}"

  local stages="[{\"concurrent_sessions\": ${conc}, \"num_sessions\": ${NUM_SESSIONS}, \"duration\": ${DURATION}, \"warmup\": ${WARMUP}}]"
  "${INFER_BIN}" -c "${client_config}" \
    --load.stages "${stages}" \
    --storage.local_storage.path "${out_dir}" \
    >"${client_log}" 2>&1
  local rc=$?
  stop_server
  sync
  if [[ ${rc} -eq 0 && -s "${out_dir}/summary_lifecycle_metrics.json" ]]; then
    date >"${out_dir}/DONE"
    sync
    log "OK ${policy}/${slug}/c${conc}"
  else
    log "FAIL ${policy}/${slug}/c${conc} rc=${rc}"
  fi
  extract_cell "${out_dir}"
  return ${rc}
}

# --- main ---
log "=== mix sweep START === policies='${POLICIES}' mixes='${MIXES}' concs='${CONCS}'"
log "template=${MIX_TEMPLATE} ssd=${SSD_TIER_DIR}"
log "generating configs into ${CONFIG_DIR}"
"${PY}" "${REPO}/scripts/gen_mix_configs.py" \
  --out-dir "${CONFIG_DIR}" \
  --template "${MIX_TEMPLATE}" \
  --mixes ${MIXES}

fail=0
for mix in ${MIXES}; do
  for policy in ${POLICIES}; do
    for conc in ${CONCS}; do
      if ! run_one "${policy}" "${mix}" "${conc}"; then
        fail=1
      fi
    done
  done
done

stop_server
log "extracting results_bundle.json"
"${PY}" "${REPO}/scripts/extract_mix_metrics.py" --root "${OUT_ROOT}" \
  | tee -a "${RUN_LOG}"
if [[ ${fail} -eq 0 ]]; then
  date >"${OUT_ROOT}/SWEEP_DONE"
  log "=== mix sweep DONE (all cells ok) ==="
else
  log "=== mix sweep DONE WITH FAILURES ==="
  exit 1
fi
