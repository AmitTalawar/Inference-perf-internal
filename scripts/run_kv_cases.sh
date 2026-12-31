#!/usr/bin/env bash
# Ministral KV A/B ladder: start server → inference-perf (~20m) → next case.
# 5 cases × 2 engines = 10 runs (sequential; one GPU).
#
# Results layout (parallel to opensource/traces/):
#   opensource/results/
#     vllm-case2-prefix-only/
#       run-20261209-062427/
#         free-inference.case.yaml
#         start_server.sh
#         server.log
#         traffic.log
#         reports/                  # inference-perf metrics
#
# Usage:
#   scripts/run_kv_cases.sh                     # all 10 (vllm 1-5, then sglang 1-5)
#   scripts/run_kv_cases.sh vllm                # vLLM only
#   scripts/run_kv_cases.sh sglang              # SGLang only
#   scripts/run_kv_cases.sh vllm:2              # one case
#   scripts/run_kv_cases.sh vllm:3-5 sglang:1
#   DRY_RUN=1 scripts/run_kv_cases.sh vllm:2    # print plan / write configs only
#   SKIP_SERVER=1 scripts/run_kv_cases.sh vllm:2  # traffic only (server already up)
#   SERVER_ONLY=1 scripts/run_kv_cases.sh        # boot each recipe → /v1/models → stop (no traffic)
#
# Per case lifecycle (deterministic; always continues to the next case):
#   1. Hard-kill prior server/traffic + ports + GPU compute leftovers
#   2. Wipe /dev/shm offload maps (and as much of /dev/shm as we can)
#   3. Start THIS case's server only
#   4. Start a FRESH inference-perf for THIS case (~DURATION_S = 20m)
#   5. Wait → hard-kill server/traffic → clear shm again → next case
#
# Env:
#   MODEL DURATION_S(=1200) NUM_SESSIONS CONCURRENT_SESSIONS(=10) RESULT_SUFFIX
#   PORT_VLLM PORT_SGLANG GPU_UTIL GPU_UTIL_DENSE
#   HICACHE_GB CPU_BYTES BASE_CONFIG RESULTS_ROOT
#   VLLM_BIN SGLANG_PYTHON INFER_PERF_BIN STORE_ROOT HEALTH_TIMEOUT_S
#   SERVER_ONLY SKIP_SERVER DRY_RUN CONTINUE_ON_ERROR(=1)
#   SESSION_WAIT_BUDGET_S  # override traffic wait when NUM_SESSIONS is set
#
# Session-count mode (preferred for fixed cassette depth):
#   NUM_SESSIONS=100 CONCURRENT_SESSIONS=16 RESULT_SUFFIX=16 \
#     scripts/run_kv_cases.sh vllm:2,4,5 sglang:2,4,5
#   → results/<engine>-caseN-<label>-16/run-<ts>/…

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"                 # Inference-perf-internal
OPENSOURCE="$(cd "${REPO_DIR}/.." && pwd)"                 # opensource root (sibling of traces/)

MODEL="${MODEL:-mistralai/Ministral-3-8B-Instruct-2512}"
DURATION_S="${DURATION_S:-1200}"   # used only when the stage is duration-boxed
NUM_SESSIONS="${NUM_SESSIONS:-}"   # env override; empty = keep BASE_CONFIG stage
CONCURRENT_SESSIONS="${CONCURRENT_SESSIONS:-}"  # empty = keep BASE_CONFIG stage
RESULT_SUFFIX="${RESULT_SUFFIX:-}" # e.g. 16 → …-prefix-only-16
PORT_VLLM="${PORT_VLLM:-30001}"
PORT_SGLANG="${PORT_SGLANG:-30000}"
GPU_UTIL="${GPU_UTIL:-0.90}"
GPU_UTIL_DENSE="${GPU_UTIL_DENSE:-0.92}"
# CPU L2: SGLang --hicache-size is pinned host RAM. vLLM OffloadingConnector
# puts the same budget in /dev/shm (tmpfs, 207GiB here) — keep below that.
HICACHE_GB="${HICACHE_GB:-180}"
CPU_BYTES="${CPU_BYTES:-$((HICACHE_GB * 1 << 30))}"
# Disk L3 cap (case5). SGLang fast_file honors max_size. vLLM FS tier uses
# max_bytes (bytes) with LRU eviction — requires vLLM branch kv-fs-max-bytes-lru
# (or equivalent PR #54327 port). Unset/empty DISK_CAP keeps vLLM unbounded.
DISK_CAP="${DISK_CAP:-500Gi}"
BASE_CONFIG="${BASE_CONFIG:-${REPO_DIR}/config/free-inference.yaml}"
# Sibling of traces/: opensource/results/<test-name>/run-<ts>/
RESULTS_ROOT="${RESULTS_ROOT:-${OPENSOURCE}/results}"
STORE_ROOT="${STORE_ROOT:-${OPENSOURCE}/artifacts/kv-offloading/store}"
INFER_PERF_ROOT="${INFER_PERF_ROOT:-${REPO_DIR}}"
VLLM_BIN="${VLLM_BIN:-${OPENSOURCE}/vllm/.venv/bin/vllm}"
SGLANG_PYTHON="${SGLANG_PYTHON:-${OPENSOURCE}/sglang/.venv/bin/python}"
SGLANG_VENV_BIN="${SGLANG_VENV_BIN:-$(dirname "${SGLANG_PYTHON}")}"
# HiCache L3 (case5 fast_file) JIT-builds a native SHA extension that needs
# OpenSSL headers + ninja. System libssl-dev may be absent; we vendor headers
# under opensource/.deps/libssl-dev (extract via apt-get download + dpkg-deb -x).
LIBSSL_DEV_ROOT="${LIBSSL_DEV_ROOT:-${OPENSOURCE}/.deps/libssl-dev}"
INFER_PERF_BIN="${INFER_PERF_BIN:-${REPO_DIR}/.venv/bin/inference-perf}"
HEALTH_TIMEOUT_S="${HEALTH_TIMEOUT_S:-900}"
DRY_RUN="${DRY_RUN:-0}"
SKIP_SERVER="${SKIP_SERVER:-0}"
SERVER_ONLY="${SERVER_ONLY:-0}"
# Diag / secluded runs: refuse attaching to a warm server.
FORCE_FRESH="${FORCE_FRESH:-0}"
if [[ "${FORCE_FRESH}" == "1" ]]; then
  if [[ "${SKIP_SERVER}" == "1" ]]; then
    die "FORCE_FRESH=1 forbids SKIP_SERVER=1 (each cell must boot a new instance)"
  fi
  SKIP_SERVER=0
fi
# Never abort the whole ladder on one bad case (overnight runs must finish).
CONTINUE_ON_ERROR="${CONTINUE_ON_ERROR:-1}"
# Extra headroom after duration for compile / report flush.
TRAFFIC_GRACE_S="${TRAFFIC_GRACE_S:-900}"
GPU_FREE_TIMEOUT_S="${GPU_FREE_TIMEOUT_S:-120}"
# 0 = wait until inference-perf exits on its own (session-count runs).
# Only duration-boxed stages get DURATION_S+TRAFFIC_GRACE_S. Do not invent a
# kill timer for num_sessions stages — that flushed no reports last time.
SESSION_WAIT_BUDGET_S="${SESSION_WAIT_BUDGET_S:-0}"

mkdir -p "${RESULTS_ROOT}" "${STORE_ROOT}/vllm-fs" "${STORE_ROOT}/sglang-hicache"

log() { printf '[%s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { log "ERROR: $*"; exit 1; }

[[ -f "${BASE_CONFIG}" ]] || die "missing base config: ${BASE_CONFIG}"
[[ -x "${VLLM_BIN}" || -f "${VLLM_BIN}" ]] || die "vllm binary not found: ${VLLM_BIN} (set VLLM_BIN=)"
[[ -x "${SGLANG_PYTHON}" || -f "${SGLANG_PYTHON}" ]] || die "sglang python not found: ${SGLANG_PYTHON} (set SGLANG_PYTHON=)"
[[ -x "${INFER_PERF_BIN}" || -f "${INFER_PERF_BIN}" ]] || die "inference-perf not found: ${INFER_PERF_BIN} (set INFER_PERF_BIN=)"

# ---------------------------------------------------------------------------
wait_healthy() {
  local url="$1" timeout="${2:-$HEALTH_TIMEOUT_S}" pid="${3:-}"
  local deadline=$((SECONDS + timeout))
  log "Waiting for ${url}/v1/models (timeout ${timeout}s)…"
  while (( SECONDS < deadline )); do
    if [[ -n "${pid}" ]] && ! kill -0 "${pid}" 2>/dev/null; then
      log "Server pid=${pid} exited before becoming healthy: ${url}"
      return 1
    fi
    if curl -sf "${url}/v1/models" >/dev/null 2>&1; then
      log "Healthy: ${url}"
      return 0
    fi
    sleep 2
  done
  log "Server not healthy within ${timeout}s: ${url}"
  return 1
}

kill_tree() {
  local pid="$1"
  [[ -n "${pid}" ]] || return 0
  # Kill whole process group first when we started with setsid.
  kill -- "-${pid}" 2>/dev/null || true
  kill "${pid}" 2>/dev/null || true
  sleep 1
  kill -9 -- "-${pid}" 2>/dev/null || true
  kill -9 "${pid}" 2>/dev/null || true
  # Children that reparented.
  local kids
  kids="$(pgrep -P "${pid}" 2>/dev/null || true)"
  if [[ -n "${kids}" ]]; then
    # shellcheck disable=SC2086
    kill -9 ${kids} 2>/dev/null || true
  fi
}

kill_port() {
  local port="$1" pids=""
  if command -v lsof >/dev/null 2>&1; then
    pids="$(lsof -tiTCP:"${port}" -sTCP:LISTEN 2>/dev/null || true)"
  fi
  if [[ -z "${pids}" ]] && command -v ss >/dev/null 2>&1; then
    pids="$(ss -ltnp 2>/dev/null | awk -v p=":${port}" '$4 ~ p {print}' | grep -oP 'pid=\K[0-9]+' | sort -u || true)"
  fi
  if [[ -n "${pids}" ]]; then
    log "Killing listeners on :${port}: ${pids}"
    local pid
    for pid in ${pids}; do
      kill_tree "${pid}"
    done
    sleep 1
  fi
}

# Hard-kill every compute PID still on the GPU (EngineCore leftovers after
# API-server death were what aborted overnight case5).
kill_gpu_compute() {
  command -v nvidia-smi >/dev/null 2>&1 || return 0
  local pids
  pids="$(nvidia-smi --query-compute-apps=pid --format=csv,noheader 2>/dev/null | tr -d ' ' | sort -u || true)"
  if [[ -z "${pids}" ]]; then
    return 0
  fi
  log "Hard-killing GPU compute PIDs: ${pids}"
  local pid
  for pid in ${pids}; do
    kill -9 "${pid}" 2>/dev/null || true
  done
  sleep 2
}

# Wipe OffloadingConnector maps and anything else we can under /dev/shm.
# (No passwordless sudo on this host — clear what the current user owns.)
clear_dev_shm() {
  log "Clearing /dev/shm (offload maps + writable leftovers)…"
  rm -f /dev/shm/vllm_offload_* 2>/dev/null || true
  rm -f /dev/shm/mp-* /dev/shm/sem.* /dev/shm/psm_* 2>/dev/null || true
  # Best-effort: remove every regular file we own under /dev/shm.
  find /dev/shm -xdev -type f -user "$(id -un)" -delete 2>/dev/null || true
  find /dev/shm -xdev -type s -user "$(id -un)" -delete 2>/dev/null || true
  local free_mib used_mib
  free_mib="$(df -m /dev/shm 2>/dev/null | awk 'NR==2{print $4}')"
  used_mib="$(df -m /dev/shm 2>/dev/null | awk 'NR==2{print $3}')"
  log "/dev/shm used≈${used_mib}MiB free≈${free_mib}MiB"
}

# Disk L3 leftovers survive process exit (vLLM FS has no cap; SGLang may
# write under STORE_ROOT or /tmp/hicache). Wipe only between cases — never
# while traffic is running.
wipe_disk_kv_stores() {
  log "Wiping disk KV stores (between runs only)…"
  rm -rf "${STORE_ROOT}/vllm-fs" "${STORE_ROOT}/sglang-hicache" /tmp/hicache
  mkdir -p "${STORE_ROOT}/vllm-fs" "${STORE_ROOT}/sglang-hicache"
}

wait_gpu_free() {
  command -v nvidia-smi >/dev/null 2>&1 || return 0
  local deadline=$((SECONDS + GPU_FREE_TIMEOUT_S)) busy
  while (( SECONDS < deadline )); do
    busy="$(nvidia-smi --query-compute-apps=pid --format=csv,noheader 2>/dev/null | tr -d ' ' || true)"
    if [[ -z "${busy}" ]]; then
      log "GPU compute free"
      return 0
    fi
    log "GPU still busy (${busy}); killing again…"
    kill_gpu_compute
    sleep 2
  done
  busy="$(nvidia-smi --query-compute-apps=pid,process_name,used_gpu_memory --format=csv,noheader 2>/dev/null || true)"
  log "WARNING: GPU still busy after ${GPU_FREE_TIMEOUT_S}s: ${busy}"
  return 1
}

# Deterministic between-case cleanup: kill everything from the prior case,
# free GPU, wipe shm. Never aborts the ladder.
ensure_clean_slate() {
  log "Cleaning slate (ports ${PORT_VLLM}/${PORT_SGLANG}, prior trees, GPU, /dev/shm)…"
  local pidfile pid
  while IFS= read -r pidfile; do
    pid="$(tr -d '[:space:]' <"${pidfile}" 2>/dev/null || true)"
    if [[ -n "${pid}" ]] && kill -0 "${pid}" 2>/dev/null; then
      log "Stopping prior traffic pid=${pid}"
      kill_tree "${pid}"
    fi
  done < <(find "${RESULTS_ROOT}" -name traffic.pid 2>/dev/null || true)
  while IFS= read -r pidfile; do
    pid="$(tr -d '[:space:]' <"${pidfile}" 2>/dev/null || true)"
    if [[ -n "${pid}" ]] && kill -0 "${pid}" 2>/dev/null; then
      log "Stopping prior server pid=${pid}"
      kill_tree "${pid}"
    fi
  done < <(find "${RESULTS_ROOT}" -name server.pid 2>/dev/null || true)

  kill_port "${PORT_VLLM}"
  kill_port "${PORT_SGLANG}"
  # Our venv binaries + common orphan names.
  pkill -9 -f "${VLLM_BIN} serve" 2>/dev/null || true
  pkill -9 -f "${OPENSOURCE}/vllm/.venv/bin/python3 .*vllm" 2>/dev/null || true
  pkill -9 -f "VLLM::EngineCore" 2>/dev/null || true
  pkill -9 -f "${SGLANG_PYTHON} -m sglang.launch_server" 2>/dev/null || true
  pkill -9 -f "${INFER_PERF_BIN}" 2>/dev/null || true
  pkill -9 -f "inference_perf" 2>/dev/null || true
  kill_gpu_compute
  clear_dev_shm
  wipe_disk_kv_stores
  wait_gpu_free || true

  local i
  for i in $(seq 1 15); do
    if ! lsof -tiTCP:"${PORT_VLLM}" -sTCP:LISTEN >/dev/null 2>&1 \
       && ! lsof -tiTCP:"${PORT_SGLANG}" -sTCP:LISTEN >/dev/null 2>&1; then
      break
    fi
    kill_port "${PORT_VLLM}"
    kill_port "${PORT_SGLANG}"
    sleep 1
  done
}

# ---------------------------------------------------------------------------
# Materialize free-inference.yaml for this case (duration wall-clock box).
# ---------------------------------------------------------------------------
write_traffic_config() {
  local out="$1" engine="$2" base_url="$3" report_dir="$4"
  python3 - "$BASE_CONFIG" "$out" "$engine" "$base_url" "$MODEL" \
    "$DURATION_S" "${NUM_SESSIONS:-}" "${CONCURRENT_SESSIONS:-}" "$report_dir" <<'PY'
import sys
from pathlib import Path
import yaml

(
    src,
    out,
    engine,
    base_url,
    model,
    duration_s,
    num_sessions,
    concurrent_sessions,
    report_dir,
) = sys.argv[1:]
duration_s = int(duration_s)
num_sessions = int(num_sessions) if str(num_sessions).strip() else None
concurrent_sessions = int(concurrent_sessions) if str(concurrent_sessions).strip() else None
cfg = yaml.safe_load(Path(src).read_text())

stage0 = cfg["load"]["stages"][0]
if concurrent_sessions is not None:
    stage0["concurrent_sessions"] = concurrent_sessions
if num_sessions is not None:
    # Env override: finish N sessions, no wall-clock cut.
    stage0["num_sessions"] = num_sessions
    stage0.pop("duration", None)
    stage0.pop("warmup", None)
elif stage0.get("num_sessions") is not None and stage0.get("duration") is None:
    # BASE_CONFIG already session-count boxed — keep it.
    stage0.pop("duration", None)
    stage0.pop("warmup", None)
else:
    stage0["duration"] = float(duration_s)
    stage0.pop("num_sessions", None)

cfg["server"]["type"] = "vllm" if engine == "vllm" else "sglang"
cfg["server"]["base_url"] = base_url
cfg["server"]["model_name"] = model
cfg["server"].setdefault("api_key", "dummy")

cfg.setdefault("tokenizer", {})
cfg["tokenizer"]["pretrained_model_name_or_path"] = model

w = cfg.setdefault("data", {}).setdefault("weka_trace_replay", {})
w["use_static_model"] = True
w["static_model_name"] = model

cfg.setdefault("storage", {})
cfg["storage"]["local_storage"] = {"path": report_dir}

Path(out).parent.mkdir(parents=True, exist_ok=True)
Path(out).write_text(yaml.safe_dump(cfg, sort_keys=False))
print(out)
PY
}

# ---------------------------------------------------------------------------
# Write an executable start_server.sh for the case (keeps JSON intact).
# ---------------------------------------------------------------------------
write_vllm_server_script() {
  local case_id="$1" out="$2"
  local xfer=""
  case "${case_id}" in
    4)
      xfer="$(python3 -c "import json; print(json.dumps({
        'kv_connector':'OffloadingConnector','kv_role':'kv_both',
        'kv_connector_extra_config':{
          'cpu_bytes_to_use': int('${CPU_BYTES}'),
          'eviction_policy':'arc'
        }}))")"
      ;;
    5)
      # secondary_tiers require TieringOffloadingSpec (default is CPU-only).
      # DISK_CAP like 500Gi → max_bytes for FS LRU eviction (see kv-fs-max-bytes-lru).
      xfer="$(python3 -c "
import json, re
cap = '${DISK_CAP}'.strip()
max_bytes = None
if cap:
    m = re.fullmatch(r'(?i)\s*(\d+(?:\.\d+)?)\s*([kmgtpe]?i?b?)?\s*', cap)
    if not m:
        raise SystemExit(f'bad DISK_CAP={cap!r}')
    n = float(m.group(1)); u = (m.group(2) or 'b').lower()
    mult = {
        'b':1,'k':1000,'kb':1000,'ki':1024,'kib':1024,
        'm':1000**2,'mb':1000**2,'mi':1024**2,'mib':1024**2,
        'g':1000**3,'gb':1000**3,'gi':1024**3,'gib':1024**3,
        't':1000**4,'tb':1000**4,'ti':1024**4,'tib':1024**4,
    }.get(u)
    if mult is None:
        raise SystemExit(f'bad DISK_CAP unit in {cap!r}')
    max_bytes = int(n * mult)
tier = {'type':'fs','root_dir':'${STORE_ROOT}/vllm-fs'}
if max_bytes is not None:
    tier['max_bytes'] = max_bytes
print(json.dumps({
  'kv_connector':'OffloadingConnector','kv_role':'kv_both',
  'kv_connector_extra_config':{
    'spec_name':'TieringOffloadingSpec',
    'cpu_bytes_to_use': int('${CPU_BYTES}'),
    'eviction_policy':'arc',
    'secondary_tiers':[tier],
  }}))
")"
      ;;
  esac

  {
    echo '#!/usr/bin/env bash'
    echo 'set -euo pipefail'
    echo "exec \"${VLLM_BIN}\" serve \"${MODEL}\" \\"
    echo "  --host 0.0.0.0 --port ${PORT_VLLM} \\"
    echo "  --max-model-len 262144 \\"
    echo "  --tokenizer-mode mistral \\"
    echo "  --config-format mistral \\"
    echo "  --load-format mistral \\"
    echo "  --block-size 64 \\"
    echo "  --language-model-only \\"
    echo "  --enable-auto-tool-choice \\"
    echo "  --tool-call-parser mistral \\"
    case "${case_id}" in
      1)
        echo "  --gpu-memory-utilization ${GPU_UTIL} \\"
        echo "  --disable-prefix-caching \\"
        echo "  --kv-cache-dtype auto"
        ;;
      2)
        echo "  --gpu-memory-utilization ${GPU_UTIL} \\"
        echo "  --enable-prefix-caching \\"
        echo "  --prefix-caching-hash-algo xxhash \\"
        echo "  --enable-prompt-tokens-details \\"
        echo "  --kv-cache-dtype auto"
        ;;
      3)
        echo "  --gpu-memory-utilization ${GPU_UTIL_DENSE} \\"
        echo "  --enable-prefix-caching \\"
        echo "  --prefix-caching-hash-algo xxhash \\"
        echo "  --enable-prompt-tokens-details \\"
        echo "  --kv-cache-dtype fp8"
        ;;
      4)
        echo "  --gpu-memory-utilization ${GPU_UTIL_DENSE} \\"
        echo "  --enable-prefix-caching \\"
        echo "  --prefix-caching-hash-algo xxhash \\"
        echo "  --enable-prompt-tokens-details \\"
        echo "  --kv-cache-dtype fp8 \\"
        # JSON has no single quotes — safe to wrap in '…'
        echo "  --kv-transfer-config '${xfer}'"
        ;;
      5)
        echo "  --gpu-memory-utilization ${GPU_UTIL_DENSE} \\"
        echo "  --enable-prefix-caching \\"
        echo "  --prefix-caching-hash-algo xxhash \\"
        echo "  --enable-prompt-tokens-details \\"
        echo "  --kv-cache-dtype fp8 \\"
        echo "  --kv-transfer-config '${xfer}'"
        ;;
      *) die "unknown vllm case: ${case_id}" ;;
    esac
  } > "${out}"
  chmod +x "${out}"
}

write_sglang_server_script() {
  local case_id="$1" out="$2"
  local radix_cfg='{"threshold":4096,"next_prompt_estimate":512}'
  local hicache_extra
  hicache_extra="$(python3 -c "import json; print(json.dumps({
    'file_storage_path':'${STORE_ROOT}/sglang-hicache',
    'max_size':'${DISK_CAP}',
  }))")"

  {
    echo '#!/usr/bin/env bash'
    echo 'set -euo pipefail'
    # tokenizer-mode: this SGLang build only accepts {auto,slow} (not mistral).
    # Do NOT pass --load-format mistral: that path KeyErrors on FP8
    # qscale_act for Mistral3ForConditionalGeneration. Default/auto load works.
    # Case5 HiCache L3 needs ninja + OpenSSL headers for native hash JIT.
    echo "export PATH=\"${SGLANG_VENV_BIN}:\${PATH}\""
    if [[ -d "${LIBSSL_DEV_ROOT}/usr/include" ]]; then
      echo "export CPATH=\"${LIBSSL_DEV_ROOT}/usr/include:${LIBSSL_DEV_ROOT}/usr/include/x86_64-linux-gnu\${CPATH:+:\${CPATH}}\""
      echo "export LIBRARY_PATH=\"${LIBSSL_DEV_ROOT}/usr/lib/x86_64-linux-gnu\${LIBRARY_PATH:+:\${LIBRARY_PATH}}\""
      echo "export CFLAGS=\"-I${LIBSSL_DEV_ROOT}/usr/include -I${LIBSSL_DEV_ROOT}/usr/include/x86_64-linux-gnu \${CFLAGS:-}\""
      echo "export LDFLAGS=\"-L${LIBSSL_DEV_ROOT}/usr/lib/x86_64-linux-gnu \${LDFLAGS:-}\""
    fi
    echo "exec \"${SGLANG_PYTHON}\" -m sglang.launch_server \\"
    echo "  --model-path \"${MODEL}\" \\"
    echo "  --host 0.0.0.0 --port ${PORT_SGLANG} \\"
    echo "  --trust-remote-code \\"
    echo "  --tokenizer-mode auto \\"
    echo "  --context-length 262144 \\"
    echo "  --page-size 64 \\"
    echo "  --chunked-prefill-size 8192 \\"
    echo "  --tool-call-parser mistral \\"
    case "${case_id}" in
      1)
        echo "  --mem-fraction-static 0.85 \\"
        echo "  --disable-radix-cache \\"
        echo "  --schedule-policy fcfs \\"
        echo "  --kv-cache-dtype auto"
        ;;
      2)
        echo "  --mem-fraction-static 0.85 \\"
        echo "  --schedule-policy lpm \\"
        echo "  --radix-eviction-policy tlru \\"
        echo "  --radix-eviction-policy-config '${radix_cfg}' \\"
        echo "  --enable-session-radix-cache \\"
        echo "  --kv-cache-dtype auto \\"
        echo "  --enable-metrics --enable-cache-report"
        ;;
      3)
        echo "  --mem-fraction-static 0.88 \\"
        echo "  --schedule-policy lpm \\"
        echo "  --radix-eviction-policy tlru \\"
        echo "  --radix-eviction-policy-config '${radix_cfg}' \\"
        echo "  --enable-session-radix-cache \\"
        echo "  --kv-cache-dtype fp8_e4m3 \\"
        echo "  --enable-metrics --enable-cache-report"
        ;;
      4)
        echo "  --mem-fraction-static 0.88 \\"
        echo "  --schedule-policy lpm \\"
        echo "  --radix-eviction-policy tlru \\"
        echo "  --radix-eviction-policy-config '${radix_cfg}' \\"
        echo "  --enable-session-radix-cache \\"
        echo "  --kv-cache-dtype fp8_e4m3 \\"
        echo "  --enable-hierarchical-cache \\"
        echo "  --hicache-size ${HICACHE_GB} \\"
        echo "  --hicache-write-policy write_through \\"
        echo "  --hicache-io-backend kernel \\"
        echo "  --hicache-mem-layout page_first \\"
        echo "  --enable-metrics --enable-cache-report"
        ;;
      5)
        echo "  --mem-fraction-static 0.88 \\"
        echo "  --schedule-policy lpm \\"
        echo "  --radix-eviction-policy tlru \\"
        echo "  --radix-eviction-policy-config '${radix_cfg}' \\"
        echo "  --enable-session-radix-cache \\"
        echo "  --kv-cache-dtype fp8_e4m3 \\"
        echo "  --enable-hierarchical-cache \\"
        echo "  --hicache-size ${HICACHE_GB} \\"
        echo "  --hicache-write-policy write_through \\"
        echo "  --hicache-io-backend kernel \\"
        echo "  --hicache-mem-layout page_first \\"
        echo "  --hicache-storage-backend fast_file \\"
        echo "  --hicache-storage-prefetch-policy wait_complete \\"
        echo "  --hicache-storage-backend-extra-config '${hicache_extra}' \\"
        echo "  --max-prefill-tokens 32768 \\"
        echo "  --enable-metrics --enable-cache-report"
        ;;
      *) die "unknown sglang case: ${case_id}" ;;
    esac
  } > "${out}"
  chmod +x "${out}"
}

# ---------------------------------------------------------------------------
expand_cases() {
  local spec engine range
  if [[ $# -eq 0 ]]; then
    for engine in vllm sglang; do
      for i in 1 2 3 4 5; do echo "${engine}:${i}"; done
    done
    return
  fi
  for spec in "$@"; do
    if [[ "${spec}" == "vllm" || "${spec}" == "sglang" ]]; then
      for i in 1 2 3 4 5; do echo "${spec}:${i}"; done
      continue
    fi
    engine="${spec%%:*}"
    range="${spec#*:}"
    [[ "${engine}" == "vllm" || "${engine}" == "sglang" ]] || die "bad spec: ${spec}"
    if [[ "${range}" =~ ^[0-9]+-[0-9]+$ ]]; then
      local a="${range%-*}" b="${range#*-}" i
      for ((i=a; i<=b; i++)); do echo "${engine}:${i}"; done
    elif [[ "${range}" == *","* ]]; then
      local p
      IFS=',' read -r -a parts <<<"${range}"
      for p in "${parts[@]}"; do echo "${engine}:${p}"; done
    else
      echo "${engine}:${range}"
    fi
  done
}

case_label() {
  case "$1" in
    1) echo "no-cache" ;;
    2) echo "prefix-only" ;;
    3) echo "fp8-only" ;;
    4) echo "cpu-offload" ;;
    5) echo "final-boss" ;;
    *) echo "case-$1" ;;
  esac
}

# ---------------------------------------------------------------------------
run_one() {
  local engine="$1" case_id="$2"
  local label port base_url test_name run_id run_dir server_log cfg report_dir start_sh
  label="$(case_label "${case_id}")"
  if [[ "${engine}" == "vllm" ]]; then
    port="${PORT_VLLM}"
  else
    port="${PORT_SGLANG}"
  fi
  base_url="http://127.0.0.1:${port}"
  # Neat tree: results/<engine>-caseN-<label>[-SUFFIX]/run-<utc>/…
  test_name="${engine}-case${case_id}-${label}"
  if [[ -n "${RESULT_SUFFIX}" ]]; then
    test_name="${test_name}-${RESULT_SUFFIX}"
  fi
  run_id="run-$(date -u +%Y%m%d-%H%M%S)"
  run_dir="${RESULTS_ROOT}/${test_name}/${run_id}"
  mkdir -p "${run_dir}/reports"
  # Convenience pointer to latest run for this test name.
  ln -sfn "${run_id}" "${RESULTS_ROOT}/${test_name}/latest"
  server_log="${run_dir}/server.log"
  cfg="${run_dir}/free-inference.case.yaml"
  report_dir="${run_dir}/reports"
  start_sh="${run_dir}/start_server.sh"

  log "======== ${test_name} → ${run_dir} ========"

  write_traffic_config "${cfg}" "${engine}" "${base_url}" "${report_dir}"
  log "Traffic config: ${cfg}"

  if [[ "${engine}" == "vllm" ]]; then
    write_vllm_server_script "${case_id}" "${start_sh}"
  else
    write_sglang_server_script "${case_id}" "${start_sh}"
  fi
  log "Server script: ${start_sh}"

  local server_pid="" traffic_pid="" status="ok"
  local traffic_sh="${run_dir}/start_traffic.sh"
  local status_file="${run_dir}/status.txt"

  # Always start from a dead GPU + empty shm so leftover EngineCore cannot
  # poison the next boot (overnight case5 died on this).
  ensure_clean_slate

  if [[ "${SKIP_SERVER}" != "1" ]]; then
    if [[ "${DRY_RUN}" == "1" ]]; then
      log "DRY_RUN: would exec ${start_sh}"
    else
      log "Starting ${engine} server (only this case)…"
      setsid bash "${start_sh}" >"${server_log}" 2>&1 &
      server_pid=$!
      echo "${server_pid}" > "${run_dir}/server.pid"
      sleep 3
      if ! kill -0 "${server_pid}" 2>/dev/null; then
        tail -n 80 "${server_log}" || true
        status="server_exited_early"
      elif ! wait_healthy "${base_url}" "${HEALTH_TIMEOUT_S}" "${server_pid}"; then
        tail -n 80 "${server_log}" || true
        kill_tree "${server_pid}"
        server_pid=""
        status="server_unhealthy"
      fi
    fi
  else
    log "SKIP_SERVER=1 — assuming ${base_url} is already up"
    if [[ "${DRY_RUN}" != "1" ]] && ! wait_healthy "${base_url}" 60; then
      status="server_unhealthy"
    fi
  fi

  if [[ "${status}" == "ok" && "${SERVER_ONLY}" == "1" ]]; then
    log "SERVER_ONLY=1 — skipping inference-perf (config boot OK)"
    echo ok > "${run_dir}/server_boot_ok"
  elif [[ "${status}" == "ok" ]]; then
    # Fresh per-case traffic launcher. Force fork start method in-process so
    # Python 3.14 forkserver cannot pickle SyncManager weakrefs again.
    {
      echo '#!/usr/bin/env bash'
      echo 'set -euo pipefail'
      echo "cd \"${INFER_PERF_ROOT}\""
      echo "exec \"${INFER_PERF_BIN}\" -c \"${cfg}\""
    } > "${traffic_sh}"
    chmod +x "${traffic_sh}"

    log "Starting FRESH inference-perf for this case only → ${cfg}"
    if [[ "${DRY_RUN}" == "1" ]]; then
      log "DRY_RUN: would exec ${traffic_sh}"
    else
      setsid bash "${traffic_sh}" >"${run_dir}/traffic.log" 2>&1 &
      traffic_pid=$!
      echo "${traffic_pid}" > "${run_dir}/traffic.pid"
      log "inference-perf pid=${traffic_pid} → ${run_dir}/traffic.log"

      # Session-count stages (num_sessions, no duration): wait until traffic
      # exits. Never SIGKILL a healthy run — that skips metric flush.
      # Duration stages: DURATION_S + TRAFFIC_GRACE_S.
      # SESSION_WAIT_BUDGET_S>0 is an explicit override only.
      local wait_budget=0
      if [[ "${SESSION_WAIT_BUDGET_S}" =~ ^[1-9][0-9]*$ ]]; then
        wait_budget="${SESSION_WAIT_BUDGET_S}"
      elif python3 -c "import yaml,sys; s=yaml.safe_load(open(sys.argv[1]))['load']['stages'][0]; sys.exit(0 if s.get('duration') else 1)" "${cfg}"; then
        wait_budget=$((DURATION_S + TRAFFIC_GRACE_S))
      fi
      if (( wait_budget > 0 )); then
        log "Traffic wait_budget=${wait_budget}s (duration-boxed or explicit SESSION_WAIT_BUDGET_S)"
      else
        log "Traffic wait: until inference-perf exits (no harness kill timer)"
      fi
      local waited=0 rc=0
      set +e
      while kill -0 "${traffic_pid}" 2>/dev/null; do
        if (( wait_budget > 0 && waited >= wait_budget )); then
          log "WARNING: inference-perf still running after ${wait_budget}s — stopping it"
          kill_tree "${traffic_pid}"
          rc=124
          break
        fi
        if [[ -n "${server_pid}" ]] && ! kill -0 "${server_pid}" 2>/dev/null; then
          log "WARNING: server died during traffic — stopping inference-perf"
          kill_tree "${traffic_pid}"
          rc=1
          status="server_died_under_traffic"
          break
        fi
        sleep 5
        waited=$((waited + 5))
      done
      if [[ ${rc} -eq 0 ]]; then
        wait "${traffic_pid}" 2>/dev/null
        rc=$?
      fi
      set +e
      traffic_pid=""

      if [[ ${rc} -eq 0 ]]; then
        log "inference-perf finished OK for ${test_name}"
      else
        log "WARNING: inference-perf exited ${rc} (see ${run_dir}/traffic.log)"
        tail -n 40 "${run_dir}/traffic.log" || true
        [[ "${status}" == "ok" ]] && status="traffic_rc_${rc}"
      fi
    fi
  else
    log "Skipping traffic because server status=${status}"
  fi

  # Always tear down before the next case — hard kill + shm wipe.
  if [[ -n "${server_pid}" ]]; then
    log "Stopping server pid=${server_pid}"
    kill_tree "${server_pid}"
    server_pid=""
  fi
  if [[ -n "${traffic_pid}" ]]; then
    kill_tree "${traffic_pid}"
    traffic_pid=""
  fi
  ensure_clean_slate

  if [[ "${SERVER_ONLY}" != "1" && -d "${report_dir}" ]]; then
    find "${report_dir}" -name 'summary_lifecycle_metrics.json' 2>/dev/null | head -1 \
      > "${run_dir}/summary_path.txt" || true
  fi
  echo "${status}" > "${status_file}"
  log "Done ${test_name} status=${status}. Results: ${run_dir}"
  if [[ "${status}" == "ok" ]]; then
    return 0
  fi
  return 1
}

# ---------------------------------------------------------------------------
mapfile -t CASES < <(expand_cases "$@")
[[ ${#CASES[@]} -gt 0 ]] || die "no cases selected"

log "Plan (${#CASES[@]} runs): ${CASES[*]}"
log "Model=${MODEL}"
log "RESULT_SUFFIX=${RESULT_SUFFIX:-<none>}"
log "SESSION_WAIT_BUDGET_S=${SESSION_WAIT_BUDGET_S} (0 = no harness kill)"
log "VLLM_BIN=${VLLM_BIN}"
log "SGLANG_PYTHON=${SGLANG_PYTHON}"
log "INFER_PERF_BIN=${INFER_PERF_BIN}"
log "BASE_CONFIG=${BASE_CONFIG}"
log "CONTINUE_ON_ERROR=${CONTINUE_ON_ERROR}"
log "Results → ${RESULTS_ROOT}"

PASS=0
FAIL=0
FAILED_CASES=()
for pair in "${CASES[@]}"; do
  set +e
  run_one "${pair%%:*}" "${pair#*:}"
  rc=$?
  set -e
  if [[ ${rc} -eq 0 ]]; then
    PASS=$((PASS + 1))
  else
    FAIL=$((FAIL + 1))
    FAILED_CASES+=("${pair}")
    log "Case ${pair} failed (rc=${rc}); continuing to next case…"
    if [[ "${CONTINUE_ON_ERROR}" != "1" ]]; then
      die "CONTINUE_ON_ERROR=0 and case ${pair} failed"
    fi
  fi
done

log "Ladder finished: pass=${PASS} fail=${FAIL} total=${#CASES[@]}"
if [[ ${FAIL} -gt 0 ]]; then
  log "Failed cases: ${FAILED_CASES[*]}"
  exit 1
fi
log "All requested cases finished OK."
