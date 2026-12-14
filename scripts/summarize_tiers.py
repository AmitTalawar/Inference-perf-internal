#!/usr/bin/env python3
"""Per-tier latency breakdown for placement-baseline cells.

Joins each cell's per-request lifecycle records with the per-session tier map
(emitted by the datagen into client.log as "Tier assignment map (json): {...}")
and reports TTFT / request-latency / TPOT per tier over the post-warmup window.

A tier-blind cell (e.g. B2) has no tier map of its own; pass --map <tieraware
cell> to apply the same deterministic per-session assignment to it, so the same
sessions can be compared tier-by-tier across backends.

Usage:
    .venv/bin/python scripts/summarize_tiers.py \
        --map benchmarks/placement-baselines/b4_tiered/concurrency_8 \
        benchmarks/placement-baselines/b2_cpu_ssd/concurrency_8 \
        benchmarks/placement-baselines/b3_tieraware/concurrency_8 \
        benchmarks/placement-baselines/b4_tiered/concurrency_8
"""
import argparse
import json
import re
from pathlib import Path

import numpy as np

_TIER_MAP_RE = re.compile(r"Tier assignment map \(json\): (\{.*\})\s*$")
_TIER_ORDER = {"gold": 0, "silver": 1, "bronze": 2}


def load_tier_map(cell: Path) -> dict[str, str]:
    log = cell / "client.log"
    if not log.exists():
        return {}
    mapping: dict[str, str] = {}
    for line in log.read_text().splitlines():
        m = _TIER_MAP_RE.search(line)
        if m:
            mapping = json.loads(m.group(1))  # last occurrence wins
    return mapping


def pct(values: list[float], p: float) -> float:
    return float(np.percentile(values, p)) if values else float("nan")


def summarize_cell(cell: Path, tier_map: dict[str, str]) -> str:
    records = json.loads((cell / "per_request_lifecycle_metrics.json").read_text())
    buckets: dict[str, dict[str, list[float]]] = {}
    for r in records:
        if not r.get("in_measurement_window"):
            continue
        if r.get("error"):
            continue
        tier = tier_map.get(r.get("session_id"), "untiered")
        rm = (r.get("info") or {}).get("response_metrics") or {}
        ott = rm.get("output_token_times") or []
        start, end = r.get("start_time"), r.get("end_time")
        if start is None or end is None or not ott:
            continue
        b = buckets.setdefault(
            tier, {"ttft": [], "lat": [], "tpot": [], "in": [], "out": []}
        )
        b["ttft"].append(ott[0] - start)
        b["lat"].append(end - start)
        n_out = len(ott)
        if n_out > 1:
            b["tpot"].append((end - ott[0]) / (n_out - 1))
        b["in"].append(((r.get("info") or {}).get("input_tokens")) or 0)
        b["out"].append(n_out)

    lines = [
        f"### `{cell.parent.name}/{cell.name}`",
        "",
        "| tier | n | TTFT med | TTFT p90 | TTFT p99 | ReqLat med | ReqLat p90 "
        "| ReqLat p99 | TPOT med | in med | out med |",
        "|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for tier in sorted(buckets, key=lambda t: _TIER_ORDER.get(t, 9)):
        b = buckets[tier]
        lines.append(
            f"| {tier} | {len(b['lat'])} "
            f"| {pct(b['ttft'], 50):.1f}s | {pct(b['ttft'], 90):.1f}s "
            f"| {pct(b['ttft'], 99):.1f}s "
            f"| {pct(b['lat'], 50):.1f}s | {pct(b['lat'], 90):.1f}s "
            f"| {pct(b['lat'], 99):.1f}s "
            f"| {pct(b['tpot'], 50) * 1000:.0f}ms "
            f"| {pct(b['in'], 50):.0f} | {pct(b['out'], 50):.0f} |"
        )
    lines.append("")
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("cells", nargs="+", type=Path)
    ap.add_argument(
        "--map",
        type=Path,
        default=None,
        help="Cell whose tier map to apply to all cells (for tier-blind cells).",
    )
    args = ap.parse_args()
    shared_map = load_tier_map(args.map) if args.map else None
    for cell in args.cells:
        tier_map = shared_map if shared_map is not None else load_tier_map(cell)
        print(summarize_cell(cell, tier_map))


if __name__ == "__main__":
    main()
