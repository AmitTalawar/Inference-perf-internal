#!/usr/bin/env bash
# Pack everything useful that does not fit in git (full benches, optional data, chat).
# SSD offload dirs are excluded (regenerable).
set -euo pipefail

REPO="${REPO:-/home/ubuntu/amit/Inference-perf-internal}"
VLLM="${VLLM:-/home/ubuntu/amit/vllm}"
OUT_DIR="${OUT_DIR:-${REPO}/experiments/kv-placement-handoff/packs}"
STAMP=$(date +%Y%m%d-%H%M%S)
INCLUDE_DATA="${INCLUDE_DATA:-0}"
mkdir -p "${OUT_DIR}"

LIST=$(mktemp)
trap 'rm -f "${LIST}"' EXIT

{
  echo "${REPO}/benchmarks"
  echo "${REPO}/experiments/kv-placement-handoff"
  echo "${REPO}/weka-cc-mistral-100-tiered.yaml"
  echo "${REPO}/weka-cc-smoke.yaml"
  echo "${REPO}/free-inf-mistral-100-tiered.yaml"
  echo "/home/ubuntu/.cursor/projects/home-ubuntu-amit-vllm/canvases"
  echo "/home/ubuntu/.cursor/projects/home-ubuntu-amit-vllm/agent-transcripts/537c9914-2642-42f9-b43e-5402873265ac"
  if [[ "${INCLUDE_DATA}" == "1" ]]; then
    echo "${REPO}/data"
  fi
} >"${LIST}"

TAR="${OUT_DIR}/kv-placement-full-${STAMP}.tar.zst"
echo "Writing ${TAR} (INCLUDE_DATA=${INCLUDE_DATA}) ..."
# Prefer zstd if present
if command -v zstd >/dev/null 2>&1; then
  tar --ignore-failed-read -cf - -T "${LIST}" 2>/dev/null | zstd -T0 -3 -o "${TAR}"
else
  TAR="${OUT_DIR}/kv-placement-full-${STAMP}.tar.gz"
  tar --ignore-failed-read -czf "${TAR}" -T "${LIST}"
fi

# Lightweight code-only sidecar for vLLM chat mirror (engine already on GitHub)
CHAT_TAR="${OUT_DIR}/vllm-chat-mirror-${STAMP}.tar.gz"
tar -czf "${CHAT_TAR}" -C "${VLLM}" .amit_cursor_chats/kv_phase_tier_weka 2>/dev/null || true

ls -lh "${TAR}" "${CHAT_TAR}" 2>/dev/null
echo "Transfer with:  rsync -aP ${TAR} user@newvm:/path/"
echo "Or:             scp ${TAR} user@newvm:/path/"
