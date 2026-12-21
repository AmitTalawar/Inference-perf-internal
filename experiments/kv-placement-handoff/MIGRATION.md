# VM migration — KV phase+tier / Weka experiments

Move this work to another machine **without losing analysis, code, chat, or
reproducible configs**. Heavy cell dumps and SSD caches stay out of git; pack
or rsync them separately.

## What is already in this handoff tree

| Path | Contents |
|------|----------|
| [`CANVAS_CATALOG.md`](./CANVAS_CATALOG.md) | 5-pointer reason for each canvas + GitHub page URLs |
| [`canvases/`](./canvases/) | All six `.canvas.tsx` sources |
| [`canvas-pages/`](./canvas-pages/) | Shareable markdown mirrors (GitHub links) |
| [`chat/`](./chat/) | Full Cursor transcript `.jsonl` + compaction segments |
| [`results-slim/`](./results-slim/) | Summaries, configs, bundles, DONE markers (no 155 MB per-request dumps) |
| [`yaml/`](./yaml/) | Client templates (FI + Weka CC + smoke) |
| [`scripts/pack_full_artifacts.sh`](./scripts/pack_full_artifacts.sh) | Tar full benches + optional data + chat |
| [`scripts/restore_on_vm.sh`](./scripts/restore_on_vm.sh) | Unpack + install canvases into Cursor + symlink results |
| [`DISK_MANIFEST.json`](./DISK_MANIFEST.json) | Byte sizes of everything useful still on the source VM |
| [`CHAT_RESUME.md`](./CHAT_RESUME.md) | Paste-ready agent brief for the new VM |

## Repos to sync

1. **Loadgen / sweeps:** `git@github.com:AmitTalawar/Inference-perf-internal.git`
   - Branch: `main` (this handoff + phase-aware loadgen + Weka templates).
2. **Engine (phase+tier policy):** `git@github.com:AmitTalawar/vllm-user-tier.git`
   - Remote name on source VM: `amit`. Commit includes `tiered_lru`, tiering
     manager exclusive/spill, scheduler phase plumbing, `.amit_cursor_chats/`.

Do **not** push SSD tiers (`/home/ubuntu/offload/*-mix-ssd`) — wipe and rebuild
per cell (`run_mix_sweep.sh` already wipes `SSD_TIER_DIR`).

## What must leave the disk (not only git)

| Artifact | Size (source) | Transfer |
|----------|---------------|----------|
| `benchmarks/` full cells | ~7.7 GB | `pack_full_artifacts.sh` or `rsync -aH` |
| `data/` traces + compiled | ~37 GB | rsync if you need instant reruns; else rebuild (below) |
| Live canvases dir | ~0.5 MB | already copied into `canvases/` |
| This chat | ~4 MB | already in `chat/` |
| Offload SSD | ~580 GB | **skip** (regenerable) |

### Rebuild data if you skip the 37 GB

- Weka CC public dump: Hugging Face `semianalysisai/cc-traces-weka-042026`
  → `data/cc-traces-weka-042026/traces.jsonl`.
- Compile with existing weka compiled-store path (SCHEMA_VERSION=3); first cell
  after a schema bump recompiles.
- FI corpus: prior FI→WEKA converted jsonl / compiled-fi-mistral-100 (see
  `weka-cc-mistral-100-tiered.yaml` / `free-inf-mistral-100-tiered.yaml` for
  paths).

## New VM bootstrap (short)

```bash
# 1) Code
git clone git@github.com:AmitTalawar/Inference-perf-internal.git
git clone git@github.com:AmitTalawar/vllm-user-tier.git vllm
# follow each repo's uv/.venv install (Inference-perf README + vLLM AGENTS.md)

# 2) Handoff restore (from a pack or after git pull)
bash experiments/kv-placement-handoff/scripts/restore_on_vm.sh \
  --workspace-canvases "$HOME/.cursor/projects/<your-workspace>/canvases"

# 3) Optional: full results + data
#   scp/rsync the tarball produced by pack_full_artifacts.sh, then:
#   tar -xf kv-placement-full-*.tar -C /

# 4) Continue chat: open CHAT_RESUME.md + attach chat/*.jsonl / compaction
```

## Experiment status at handoff (2026-12-21)

- FI mix / budgeted / phase-tier sweeps: completed; slim + full on disk.
- Weka CC phase-tier: **r1 archived** under
  `benchmarks/mix-sweep-weka-cc-phase-tier-r1` (10/10 after retry). Some Δ% look
  non-physical (e.g. 40/20 p25 +1910%, g60 B4 n≪B2); **clean r2 re-run was
  cancelled** while another job held the GPU — empty
  `benchmarks/mix-sweep-weka-cc-phase-tier/` is intentional.
- Policy: B2 sticky LRU vs B4 `tiered_lru` + phase exclusive + spill 0.85 /
  headroom 2.0; FI `hash_id_scope=global`, Weka `local`/`session`.

## Secrets / tokens

Do not commit HF tokens. Source VM had other users’ jobs with tokens in process
argv — rotate if those appeared in shared logs.
