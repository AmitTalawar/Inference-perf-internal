#!/usr/bin/env bash
# After git clone/pull of Inference-perf-internal (and optional full tar extract).
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../../.." && pwd)"
H="${REPO}/experiments/kv-placement-handoff"
WORKSPACE_CANVASES="${1:-}"
# allow --workspace-canvases PATH
while [[ $# -gt 0 ]]; do
  case "$1" in
    --workspace-canvases) WORKSPACE_CANVASES="$2"; shift 2 ;;
    *) WORKSPACE_CANVASES="${WORKSPACE_CANVASES:-$1}"; shift ;;
  esac
done

echo "Handoff root: ${H}"

if [[ -n "${WORKSPACE_CANVASES}" ]]; then
  mkdir -p "${WORKSPACE_CANVASES}"
  cp -a "${H}/canvases/"*.canvas.tsx "${WORKSPACE_CANVASES}/"
  echo "Installed canvases -> ${WORKSPACE_CANVASES}"
else
  echo "Skip canvas install (pass --workspace-canvases ~/.cursor/projects/<ws>/canvases)"
fi

# Symlink slim results into benchmarks if full cells missing
for sweep in mix-sweep mix-sweep-budgeted mix-sweep-phase-tier \
  mix-sweep-weka-cc-phase-tier-r1 placement-baselines weka-cc-smoke; do
  slim="${H}/results-slim/${sweep}"
  live="${REPO}/benchmarks/${sweep}"
  if [[ -d "${slim}" && ! -e "${live}/results_bundle.json" && ! -e "${live}/analysis_summary.json" && ! -e "${live}/SWEEP_DONE" ]]; then
    mkdir -p "${live}"
    # copy slim tree (not symlink whole dir — keep writable)
    cp -a "${slim}/." "${live}/"
    echo "Restored slim metrics -> benchmarks/${sweep}"
  fi
done

echo "Read: ${H}/MIGRATION.md and ${H}/CHAT_RESUME.md"
echo "Fill Cursor Publish URLs in: ${H}/CANVAS_SHARE_LINKS.md"
