# KV placement handoff (FI → Weka, B2 vs B4)

Portable package of experiment **configs**, **slim results**, **canvases**, and
**this chat** so another VM can continue without losing context.

| Doc | Role |
|-----|------|
| [MIGRATION.md](./MIGRATION.md) | What to copy, what to rebuild, bootstrap |
| [CANVAS_CATALOG.md](./CANVAS_CATALOG.md) | **5-pointer reason per canvas** + GitHub links |
| [CANVAS_SHARE_LINKS.md](./CANVAS_SHARE_LINKS.md) | Paste Cursor **Publish** URLs here |
| [CHAT_RESUME.md](./CHAT_RESUME.md) | Paste-ready agent brief + transcript paths |
| [canvas-pages/](./canvas-pages/) | Shareable markdown mirrors (GitHub links) |
| [canvases/](./canvases/) | `.canvas.tsx` sources for Cursor |
| [results-slim/](./results-slim/) | Summaries/configs without huge per-request dumps |
| [scripts/pack_full_artifacts.sh](./scripts/pack_full_artifacts.sh) | Tar full `benchmarks/` (+ optional `data/`) |
| [scripts/restore_on_vm.sh](./scripts/restore_on_vm.sh) | Install canvases + slim results on the new VM |

## Shareable canvas links (after this lands on `main`)

- Index: https://github.com/AmitTalawar/Inference-perf-internal/blob/main/experiments/kv-placement-handoff/canvas-pages/README.md
- Catalog: https://github.com/AmitTalawar/Inference-perf-internal/blob/main/experiments/kv-placement-handoff/CANVAS_CATALOG.md

For Cursor-native live snapshots: open each file under `canvases/`, click **Publish**, paste into `CANVAS_SHARE_LINKS.md`.
