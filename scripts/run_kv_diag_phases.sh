#!/usr/bin/env bash
# Secluded KV diagnostic phases — each cell boots a NEW engine instance.
#
# Isolation contract (enforced):
#   1. SKIP_SERVER / SERVER_ONLY are rejected (must start a fresh server).
#   2. Every job is a single engine:case (never share a live process across cells).
#   3. Before AND after each job: full clean slate (ports, GPU, /dev/shm, disk KV).
#   4. Distinct RESULT_SUFFIX per phase/cell so results never overwrite each other.
#
# Phases:
#   A  reporting apples-to-apples   conc=1 (optional +2), n=8, case2 both engines
#   C  working-set sweep           conc=1,4,8,16, n=20, case2 both engines
#   D  queue-vs-prefill endpoints  conc=1 and 16 only (subset of C; re-run fresh)
#   B  reserved (pinned cassette / synthetic) — stub until cassette config lands
#
# Usage:
#   scripts/run_kv_diag_phases.sh              # A then C then D
#   scripts/run_kv_diag_phases.sh A            # phase A only
#   scripts/run_kv_diag_phases.sh C D          # selected phases
#   PHASES=A,C scripts/run_kv_diag_phases.sh
#   DRY_RUN=1 scripts/run_kv_diag_phases.sh A
#
# Env:
#   ENGINES="vllm sglang"   CASES="2"   CONC_SWEEP="1 4 8 16"
#   DIAG_N_SESSIONS_A=8     DIAG_N_SESSIONS_C=20
#   SESSION_WAIT_BUDGET_S=0 CONTINUE_ON_ERROR=1

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
OPENSOURCE="$(cd "${REPO_DIR}/.." && pwd)"
RESULTS_ROOT="${RESULTS_ROOT:-${OPENSOURCE}/results}"
LOG_ROOT="${LOG_ROOT:-${RESULTS_ROOT}/diag-logs}"
mkdir -p "${LOG_ROOT}"

RUNNER="${SCRIPT_DIR}/run_kv_cases.sh"
[[ -x "${RUNNER}" || -f "${RUNNER}" ]] || { echo "missing ${RUNNER}"; exit 1; }

# Hard isolation — never attach to a warm server.
if [[ "${SKIP_SERVER:-0}" == "1" || "${SERVER_ONLY:-0}" == "1" ]]; then
  echo "ERROR: diag phases require a fresh server per cell (unset SKIP_SERVER/SERVER_ONLY)"
  exit 1
fi
export SKIP_SERVER=0
export SERVER_ONLY=0
export SESSION_WAIT_BUDGET_S="${SESSION_WAIT_BUDGET_S:-0}"
export CONTINUE_ON_ERROR="${CONTINUE_ON_ERROR:-1}"

ENGINES="${ENGINES:-vllm sglang}"
CASES="${CASES:-2}"
CONC_SWEEP="${CONC_SWEEP:-1 4 8 16}"
DIAG_N_SESSIONS_A="${DIAG_N_SESSIONS_A:-8}"
DIAG_N_SESSIONS_C="${DIAG_N_SESSIONS_C:-20}"
DRY_RUN="${DRY_RUN:-0}"

CFG_A="${REPO_DIR}/config/free-inference-diag-a.yaml"
CFG_C="${REPO_DIR}/config/free-inference-diag-c.yaml"

ts_utc() { date -u +%Y%m%d-%H%M%S; }
log() { printf '[%s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }

# Source clean helpers from the main harness without executing its main.
# shellcheck disable=SC1090
clean_slate_only() {
  log "=== ISOLATION: hard clean slate (no warm reuse) ==="
  local ports=(30001 30000)
  pkill -9 -f "${OPENSOURCE}/vllm/.venv/bin/vllm serve" 2>/dev/null || true
  pkill -9 -f "VLLM::EngineCore" 2>/dev/null || true
  pkill -9 -f "${OPENSOURCE}/sglang/.venv/bin/python -m sglang.launch_server" 2>/dev/null || true
  pkill -9 -f "${REPO_DIR}/.venv/bin/inference-perf" 2>/dev/null || true
  pkill -9 -f "inference_perf" 2>/dev/null || true
  local p
  for p in "${ports[@]}"; do
    if command -v lsof >/dev/null 2>&1; then
      local pids
      pids="$(lsof -tiTCP:"${p}" -sTCP:LISTEN 2>/dev/null || true)"
      if [[ -n "${pids}" ]]; then
        # shellcheck disable=SC2086
        kill -9 ${pids} 2>/dev/null || true
      fi
    fi
  done
  if command -v nvidia-smi >/dev/null 2>&1; then
    local gpids
    gpids="$(nvidia-smi --query-compute-apps=pid --format=csv,noheader 2>/dev/null | tr -d ' ' | sort -u || true)"
    if [[ -n "${gpids}" ]]; then
      # shellcheck disable=SC2086
      kill -9 ${gpids} 2>/dev/null || true
      sleep 2
    fi
  fi
  rm -f /dev/shm/vllm_offload_* 2>/dev/null || true
  find /dev/shm -xdev -type f -user "$(id -un)" -delete 2>/dev/null || true
  local store="${OPENSOURCE}/artifacts/kv-offloading/store"
  rm -rf "${store}/vllm-fs" "${store}/sglang-hicache" /tmp/hicache
  mkdir -p "${store}/vllm-fs" "${store}/sglang-hicache"
  sleep 1
  log "=== ISOLATION: slate clean ==="
}

# One secluded cell: clean → fresh server+traffic for ONE engine:case → clean.
run_isolated_cell() {
  local phase="$1" engine="$2" case_id="$3" conc="$4" n_sess="$5" base_cfg="$6"
  local suffix="diag-${phase}-c${conc}"
  local cell_log="${LOG_ROOT}/$(ts_utc)-${phase}-${engine}-case${case_id}-c${conc}.log"

  log "######## CELL phase=${phase} ${engine}:case${case_id} conc=${conc} n=${n_sess} suffix=${suffix}"
  log "######## log → ${cell_log}"

  clean_slate_only

  if [[ "${DRY_RUN}" == "1" ]]; then
    log "DRY_RUN: would run BASE_CONFIG=${base_cfg} NUM_SESSIONS=${n_sess} CONCURRENT_SESSIONS=${conc} RESULT_SUFFIX=${suffix} ${RUNNER} ${engine}:${case_id}"
    return 0
  fi

  set +e
  env \
    BASE_CONFIG="${base_cfg}" \
    NUM_SESSIONS="${n_sess}" \
    CONCURRENT_SESSIONS="${conc}" \
    RESULT_SUFFIX="${suffix}" \
    SKIP_SERVER=0 \
    SERVER_ONLY=0 \
    FORCE_FRESH=1 \
    SESSION_WAIT_BUDGET_S="${SESSION_WAIT_BUDGET_S}" \
    CONTINUE_ON_ERROR="${CONTINUE_ON_ERROR}" \
    bash "${RUNNER}" "${engine}:${case_id}" >"${cell_log}" 2>&1
  local rc=$?
  set -e

  clean_slate_only

  if [[ ${rc} -eq 0 ]]; then
    log "######## CELL OK phase=${phase} ${engine}:case${case_id} c${conc}"
  else
    log "######## CELL FAIL rc=${rc} phase=${phase} ${engine}:case${case_id} c${conc} (see ${cell_log})"
  fi
  return "${rc}"
}

run_phase_A() {
  log "==== PHASE A: reporting apples-to-apples (fresh instance per engine) ===="
  local eng c rc=0
  for eng in ${ENGINES}; do
    for c in ${CASES}; do
      run_isolated_cell A "${eng}" "${c}" 1 "${DIAG_N_SESSIONS_A}" "${CFG_A}" || rc=1
    done
  done
  # Optional second conc for reporting stability
  if [[ "${PHASE_A_ALSO_CONC2:-0}" == "1" ]]; then
    for eng in ${ENGINES}; do
      for c in ${CASES}; do
        run_isolated_cell A "${eng}" "${c}" 2 "${DIAG_N_SESSIONS_A}" "${CFG_A}" || rc=1
      done
    done
  fi
  return "${rc}"
}

run_phase_C() {
  log "==== PHASE C: working-set sweep (fresh instance per engine×conc) ===="
  local eng c conc rc=0
  for conc in ${CONC_SWEEP}; do
    for eng in ${ENGINES}; do
      for c in ${CASES}; do
        run_isolated_cell C "${eng}" "${c}" "${conc}" "${DIAG_N_SESSIONS_C}" "${CFG_C}" || rc=1
      done
    done
  done
  return "${rc}"
}

run_phase_D() {
  # Endpoints only — still brand-new instances (do not reuse Phase C servers).
  log "==== PHASE D: queue vs prefill endpoints @ conc 1 and 16 (fresh instances) ===="
  local eng c conc rc=0
  for conc in 1 16; do
    for eng in ${ENGINES}; do
      for c in ${CASES}; do
        run_isolated_cell D "${eng}" "${c}" "${conc}" "${DIAG_N_SESSIONS_C}" "${CFG_C}" || rc=1
      done
    done
  done
  return "${rc}"
}

run_phase_B() {
  log "==== PHASE B: controlled prefix / KV footprint — STUB ===="
  log "Pinned cassette / synthetic variants (B0 no-share, B1 shared-P, B2 overlap) not wired yet."
  log "When ready: same isolation contract — one fresh instance per (variant×engine)."
  return 0
}

# ---------------------------------------------------------------------------
PHASE_ARGS=("$@")
if [[ ${#PHASE_ARGS[@]} -eq 0 && -n "${PHASES:-}" ]]; then
  IFS=',' read -r -a PHASE_ARGS <<<"${PHASES}"
fi
if [[ ${#PHASE_ARGS[@]} -eq 0 ]]; then
  PHASE_ARGS=(A C D)
fi

log "Diag phases: ${PHASE_ARGS[*]}"
log "Isolation: NEW server instance every cell; clean slate before+after"
log "Engines=${ENGINES} Cases=${CASES} ConcSweep=${CONC_SWEEP}"

OVERALL=0
for ph in "${PHASE_ARGS[@]}"; do
  ph="$(echo "${ph}" | tr '[:lower:]' '[:upper:]' | tr -d ' ')"
  case "${ph}" in
    A) run_phase_A || OVERALL=1 ;;
    B) run_phase_B || OVERALL=1 ;;
    C) run_phase_C || OVERALL=1 ;;
    D) run_phase_D || OVERALL=1 ;;
    *) log "ERROR: unknown phase ${ph}"; OVERALL=1 ;;
  esac
done

clean_slate_only
log "Diag finished overall_rc=${OVERALL} logs=${LOG_ROOT}"
exit "${OVERALL}"
