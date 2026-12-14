#!/usr/bin/env bash
# Experiment 1 - tier-blind placement baselines for the FreeInference->Weka trace.
#
#   B0 (b0_nooffload) : GPU prefix cache only, no KV offloading.
#   B1 (b1_cpu)       : write-through GPU->CPU (CPUOffloadingSpec, LRU).
#   B2 (b2_cpu_ssd)   : CPU primary + local-SSD FS secondary tier (TieringOffloadingSpec).
#
# Each (backend x concurrency) pair gets a fresh vLLM server and a fresh
# inference-perf run. The first run compiles the 100-session store; later runs
# reuse it. Runs are resumable: a finished run drops a DONE marker and is skipped.
#
# Tier assignment stays loadgen-side (x-tier header); these baselines are
# deliberately tier-blind on the server so later tier-aware policies have a
# controlled reference point.
set -uo pipefail

REPO="${REPO:-/home/ubuntu/amit/Inference-perf-internal}"
VLLM_CODE="${VLLM_CODE:-/home/ubuntu/amit/vllm}"
VLLM_BIN="${VLLM_BIN:-${VLLM_CODE}/.venv/bin/vllm}"
INFER_BIN="${INFER_BIN:-${REPO}/.venv/bin/inference-perf}"
CONFIG="${CONFIG:-${REPO}/free-inf-mistral-100.yaml}"
CONFIG_TIERAWARE="${CONFIG_TIERAWARE:-${REPO}/free-inf-mistral-100-tieraware.yaml}"
CONFIG_TIERED="${CONFIG_TIERED:-${REPO}/free-inf-mistral-100-tiered.yaml}"
MODEL="${MODEL:-mistralai/Ministral-3-8B-Instruct-2512}"
OUT_ROOT="${OUT_ROOT:-${REPO}/benchmarks/placement-baselines}"

PORT="${PORT:-8000}"
BLOCK_SIZE="${BLOCK_SIZE:-256}"
MAX_MODEL_LEN="${MAX_MODEL_LEN:-262144}"
GPU_UTIL="${GPU_UTIL:-0.90}"
CPU_BYTES="${CPU_BYTES:-137438953472}"          # 128 GiB CPU tier (fits 207G /dev/shm)
PYCOMPAT_DIR="${PYCOMPAT_DIR:-${REPO}/scripts/pycompat}"   # os.memfd_create shim for the vLLM venv
SSD_TIER_DIR="${SSD_TIER_DIR:-/home/ubuntu/offload/fi-baseline-ssd}"

NUM_SESSIONS="${NUM_SESSIONS:-100}"
DURATION="${DURATION:-900}"
WARMUP="${WARMUP:-300}"
BACKENDS="${BACKENDS:-b0_nooffload b1_cpu b2_cpu_ssd}"
CONCS="${CONCS:-8 16}"
READY_TIMEOUT="${READY_TIMEOUT:-1800}"

mkdir -p "${OUT_ROOT}"
RUN_LOG="${OUT_ROOT}/sweep.log"

# Single-instance guard: concurrent sweeps race on port 8000/GPU and each one's
# stop_server pkill kills the other's server. Refuse to start if one is running.
LOCK_FILE="${OUT_ROOT}/.sweep.lock"
exec 9>"${LOCK_FILE}"
if ! flock -n 9; then
  echo "another placement sweep is already running (lock ${LOCK_FILE}); exiting" >&2
  exit 1
fi

log() { echo "[$(date +%H:%M:%S)] $*" | tee -a "${RUN_LOG}"; }

kv_cfg_for() {
  # echoes the --kv-transfer-config JSON value (or nothing for b0)
  local backend="$1"
  case "${backend}" in
    b0_nooffload) echo "" ;;
    b1_cpu)
      printf '{"kv_connector":"OffloadingConnector","kv_role":"kv_both","kv_connector_extra_config":{"cpu_bytes_to_use":%s,"block_size":%s,"eviction_policy":"lru"}}' \
        "${CPU_BYTES}" "${BLOCK_SIZE}" ;;
    b2_cpu_ssd|b3_tieraware)
      printf '{"kv_connector":"OffloadingConnector","kv_role":"kv_both","kv_connector_extra_config":{"spec_name":"TieringOffloadingSpec","cpu_bytes_to_use":%s,"block_size":%s,"eviction_policy":"lru","secondary_tiers":[{"type":"fs","root_dir":"%s","locality":"LOCAL"}]}}' \
        "${CPU_BYTES}" "${BLOCK_SIZE}" "${SSD_TIER_DIR}" ;;
    b4_tiered)
      # primary_spill_threshold=0.85: bronze+silver eager write-through to SSD;
      # CPU copies drop only at >=85% occupancy, lowest priority first.
      printf '{"kv_connector":"OffloadingConnector","kv_role":"kv_both","kv_connector_extra_config":{"spec_name":"TieringOffloadingSpec","cpu_bytes_to_use":%s,"block_size":%s,"eviction_policy":"tiered_lru","primary_spill_threshold":0.85,"secondary_tiers":[{"type":"fs","root_dir":"%s","locality":"LOCAL"}]}}' \
        "${CPU_BYTES}" "${BLOCK_SIZE}" "${SSD_TIER_DIR}" ;;
    *) log "unknown backend ${backend}"; return 1 ;;
  esac
}

# Client config per backend: b3/b4 use tier-aware configs, others the baseline.
client_config_for() {
  case "$1" in
    b3_tieraware) echo "${CONFIG_TIERAWARE}" ;;
    b4_tiered) echo "${CONFIG_TIERED}" ;;
    *) echo "${CONFIG}" ;;
  esac
}

stop_server() {
  # Kill the whole server process group (setsid makes SERVER_PID the leader),
  # plus any stragglers, so the EngineCore subprocess releases GPU memory.
  if [[ -n "${SERVER_PID:-}" ]]; then
    kill -TERM -- "-${SERVER_PID}" 2>/dev/null
  fi
  pkill -f "vllm serve" 2>/dev/null
  pkill -f "VLLM::Engine" 2>/dev/null
  # Wait for the API port to close.
  for _ in $(seq 1 30); do
    curl -sf "http://127.0.0.1:${PORT}/v1/models" >/dev/null 2>&1 || break
    sleep 1
  done
  # Critical: wait for GPU HBM to actually drain before the next server
  # profiles memory, else its init assert can trip (free memory grows mid-profile).
  local used=""
  for _ in $(seq 1 90); do
    used="$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits -i 0 2>/dev/null | head -1 | tr -d ' ')"
    if [[ -z "${used}" || "${used}" -lt 2000 ]]; then
      return 0
    fi
    sleep 2
  done
  log "WARN: GPU memory not drained after stop (used=${used} MiB)"
}

clean_shm() { rm -rf /dev/shm/* 2>/dev/null || true; }

wait_ready() {
  local log_file="$1"
  for _ in $(seq 1 "${READY_TIMEOUT}"); do
    if curl -sf "http://127.0.0.1:${PORT}/v1/models" >/dev/null 2>&1; then
      return 0
    fi
    if ! kill -0 "${SERVER_PID}" 2>/dev/null; then
      log "ERROR: server process ${SERVER_PID} died; see ${log_file}"
      return 1
    fi
    sleep 1
  done
  log "ERROR: server not ready within ${READY_TIMEOUT}s; see ${log_file}"
  return 1
}

wipe_ssd_tier() {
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
  local backend="$1" log_file="$2"
  local kv_cfg; kv_cfg="$(kv_cfg_for "${backend}")"
  if [[ "${backend}" == "b2_cpu_ssd" || "${backend}" == "b3_tieraware" || "${backend}" == "b4_tiered" ]]; then
    wipe_ssd_tier
  fi
  local serve_argv=(
    "${VLLM_BIN}" serve "${MODEL}"
    --host 0.0.0.0 --port "${PORT}"
    --block-size "${BLOCK_SIZE}"
    --gpu-memory-utilization "${GPU_UTIL}"
    --max-model-len "${MAX_MODEL_LEN}"
    --enable-prefix-caching
    --tensor-parallel-size 1
    --tokenizer-mode mistral --config-format mistral --load-format mistral
  )
  if [[ -n "${kv_cfg}" ]]; then
    serve_argv+=(--kv-transfer-config "${kv_cfg}")
  fi
  log "starting vLLM (${backend})  kv='${kv_cfg:-<none>}'"
  CUDA_VISIBLE_DEVICES=0 PYTHONUNBUFFERED=1 PYTHONHASHSEED=0 \
    PYTHONPATH="${PYCOMPAT_DIR}${PYTHONPATH:+:${PYTHONPATH}}" \
    VLLM_ALLOW_LONG_MAX_MODEL_LEN=1 VLLM_ENGINE_READY_TIMEOUT_S=1800 \
    VLLM_KV_CONNECTOR_HIT_LOG=1 VLLM_SERVER_DEV_MODE=1 \
    setsid "${serve_argv[@]}" >"${log_file}" 2>&1 &
  SERVER_PID=$!
  log "server pid=${SERVER_PID}, log=${log_file}"
}

run_one() {
  local backend="$1" conc="$2"
  local out_dir="${OUT_ROOT}/${backend}/concurrency_${conc}"
  if [[ -f "${out_dir}/DONE" && -s "${out_dir}/summary_lifecycle_metrics.json" ]]; then
    log "skip ${backend} c=${conc} (DONE + non-empty summary)"
    return 0
  fi
  rm -rf "${out_dir}"
  mkdir -p "${out_dir}"
  local server_log="${out_dir}/server.log"
  local client_log="${out_dir}/client.log"

  stop_server
  clean_shm
  start_server "${backend}" "${server_log}"
  if ! wait_ready "${server_log}"; then
    stop_server
    return 1
  fi
  log "server ready; running inference-perf ${backend} c=${conc} (dur=${DURATION}s warmup=${WARMUP}s)"

  local stages="[{\"concurrent_sessions\": ${conc}, \"num_sessions\": ${NUM_SESSIONS}, \"duration\": ${DURATION}, \"warmup\": ${WARMUP}}]"
  local client_config; client_config="$(client_config_for "${backend}")"
  "${INFER_BIN}" -c "${client_config}" \
    --load.stages "${stages}" \
    --storage.local_storage.path "${out_dir}" \
    >"${client_log}" 2>&1
  local rc=$?
  stop_server
  sync
  if [[ ${rc} -eq 0 && -s "${out_dir}/summary_lifecycle_metrics.json" ]]; then
    date > "${out_dir}/DONE"
    sync
    log "OK ${backend} c=${conc} (rc=0)"
  else
    log "FAIL ${backend} c=${conc} (rc=${rc}, summary empty=$([[ -s ${out_dir}/summary_lifecycle_metrics.json ]] && echo no || echo yes)); see ${client_log}"
  fi
  return ${rc}
}

log "=== placement baseline sweep START === backends='${BACKENDS}' concs='${CONCS}'"
for backend in ${BACKENDS}; do
  for conc in ${CONCS}; do
    run_one "${backend}" "${conc}"
  done
done
stop_server
log "=== placement baseline sweep DONE ==="
