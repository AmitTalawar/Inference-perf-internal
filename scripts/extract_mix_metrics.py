#!/usr/bin/env python3
"""Standardized metrics extraction for placement / mix-sweep cells.

Writes:
  <cell>/metrics.json     — one cell
  <root>/results_bundle.json — all cells under a sweep root

Collects:
  - Client latency CDF points (TTFT, request latency, TPOT) overall + per-tier
  - Throughput / success counts
  - Server churn: CPU store volume, SSD write volume, primary vs SSD lookup share,
    peak/mean CPU usage, peak cascade & promotion jobs, final GPU/ext hit rates
"""
from __future__ import annotations

import argparse
import ast
import json
import re
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np

PERCENTILES = [10, 25, 50, 75, 90, 95, 99]
_TIER_MAP_RE = re.compile(r"Tier assignment map \(json\): (\{.*\})\s*$")
_TIER_INJECT_RE = re.compile(
    r"Tier injection via header .* over (\d+) session\(s\): (\{[^}]+\})"
)

_PAT = {
    "fs_write": re.compile(
        r"kv_offload_tiering_write_bytes:\('1:fs',\)=([0-9.eE+]+)"
    ),
    "cpu_store": re.compile(r"\bkv_offload_store_bytes=([0-9.eE+]+)"),
    "qp": re.compile(
        r"kv_offload_tiering_chunk_queries:\('0:primary',\)=([0-9]+)"
    ),
    "qf": re.compile(r"kv_offload_tiering_chunk_queries:\('1:fs',\)=([0-9]+)"),
    "cpu_use": re.compile(r"kv_offload_cpu_cache_usage_perc=([0-9.]+)"),
    "cpu_write": re.compile(r"kv_offload_cpu_cache_write_usage_perc=([0-9.]+)"),
    "cpu_read": re.compile(r"kv_offload_cpu_cache_read_usage_perc=([0-9.]+)"),
    "occupancy": re.compile(
        r"kv_offload_tiering_primary_occupancy_perc=([0-9.]+)"
    ),
    "cascade": re.compile(
        r"kv_offload_tiering_active_cascade_jobs:\('1:fs',\)=([0-9]+)"
    ),
    "promo": re.compile(
        r"kv_offload_tiering_active_promotion_jobs:\('1:fs',\)=([0-9]+)"
    ),
    "gpu_hit": re.compile(r"Prefix cache hit rate: ([0-9.]+)%"),
    "ext_hit": re.compile(r"External prefix cache hit rate: ([0-9.]+)%"),
    "excl_drop": re.compile(
        r"kv_offload_tiering_exclusive_drops:\('([^']*)',\)=([0-9]+)"
    ),
    "excl_budget": re.compile(
        r"kv_offload_tiering_exclusive_drop_budget=([0-9]+)"
    ),
    "lru_evict": re.compile(
        r"kv_offload_tiering_lru_evictions:\('([^']*)',\)=([0-9]+)"
    ),
    "filter_skip": re.compile(
        r"kv_offload_tiering_load_filter_skips:\('([^']*)',\)=([0-9]+)"
    ),
    "prio_q": re.compile(
        r"kv_offload_tiering_priority_chunk_queries:\('([^']*)',\)=([0-9]+)"
    ),
    "prio_hit": re.compile(
        r"kv_offload_tiering_priority_chunk_hits:\('([^']*)',\)=([0-9]+)"
    ),
    "prio_miss": re.compile(
        r"kv_offload_tiering_priority_chunk_misses:\('([^']*)',\)=([0-9]+)"
    ),
}
_KV_POLICY_DROP_RE = re.compile(
    r"KV_POLICY_DROP occupancy_before=([0-9.]+) occupancy_after=([0-9.]+) "
    r"budget=(\d+) dropped=(\d+) dropped_by_priority=(\{.*?\}) "
    r"step_new_chunks=(\d+) step_dropped=(\d+)"
)
_KV_POLICY_EVICT_RE = re.compile(
    r"KV_POLICY_EVICT source=(\w+) count=(\d+) by_priority=(\{.*?\}) "
    r"occupancy=([0-9.]+)"
)
_KV_POLICY_REQ_RE = re.compile(
    r"KV_POLICY_REQ req_id=(\S+) eviction_priority=(\d+) exclusive=(\d+) "
    r"(?:phase=(\S+) )?"
    r"prompt_tokens=(\d+) ext_query_tokens=(\d+) ext_hit_tokens=(\d+) "
    r"ext_hit_ratio=([0-9.]+) recompute_tokens=(\d+) "
    r"primary_hits=(\d+) primary_misses=(\d+) secondary_hits=(\d+) "
    r"secondary_misses=(\d+) load_filter_skips=(\d+)"
)


def pct_curve(values: list[float]) -> dict[str, float]:
    if not values:
        return {f"p{p}": float("nan") for p in PERCENTILES}
    arr = np.asarray(values, dtype=float)
    return {f"p{p}": float(np.percentile(arr, p)) for p in PERCENTILES}


def load_tier_map(cell: Path) -> dict[str, str]:
    log = cell / "client.log"
    if not log.exists():
        return {}
    mapping: dict[str, str] = {}
    for line in log.read_text(errors="replace").splitlines():
        m = _TIER_MAP_RE.search(line)
        if m:
            mapping = json.loads(m.group(1))
    return mapping


def client_metrics(cell: Path, tier_map: dict[str, str]) -> dict[str, Any]:
    path = cell / "per_request_lifecycle_metrics.json"
    if not path.exists() or path.stat().st_size == 0:
        return {"ok": False, "error": "missing per_request_lifecycle_metrics.json"}
    records = json.loads(path.read_text())
    buckets: dict[str, dict[str, list[float]]] = defaultdict(
        lambda: {"ttft": [], "lat": [], "tpot": [], "in": [], "out": []}
    )
    fails = 0
    for r in records:
        if not r.get("in_measurement_window"):
            continue
        if r.get("error"):
            fails += 1
            continue
        rm = (r.get("info") or {}).get("response_metrics") or {}
        ott = rm.get("output_token_times") or []
        start, end = r.get("start_time"), r.get("end_time")
        if start is None or end is None or not ott:
            continue
        tier = tier_map.get(r.get("session_id") or "", "untiered")
        for key in (tier, "all"):
            b = buckets[key]
            b["ttft"].append(ott[0] - start)
            b["lat"].append(end - start)
            if len(ott) > 1:
                b["tpot"].append((end - ott[0]) / (len(ott) - 1))
            b["in"].append(float(((r.get("info") or {}).get("input_tokens")) or 0))
            b["out"].append(float(len(ott)))

    # wall-clock measurement window from summary if present
    tok_s = None
    req_s = None
    summary = cell / "summary_lifecycle_metrics.json"
    if summary.exists() and summary.stat().st_size:
        sm = json.loads(summary.read_text())
        # prefer successes throughput fields when present
        succ = sm.get("successes") or {}
        # inference-perf varies; derive from counts + benchmark_time
        bt = sm.get("benchmark_time_seconds")
        n = len(buckets["all"]["lat"])
        if bt and bt > 0 and n:
            req_s = n / bt
            tok_s = sum(buckets["all"]["in"]) / bt

    out_tiers = {}
    for tier, b in buckets.items():
        out_tiers[tier] = {
            "n": len(b["lat"]),
            "ttft_s": pct_curve(b["ttft"]),
            "request_latency_s": pct_curve(b["lat"]),
            "tpot_s": pct_curve(b["tpot"]),
            "input_tokens_med": float(np.median(b["in"])) if b["in"] else None,
            "output_tokens_med": float(np.median(b["out"])) if b["out"] else None,
        }
    return {
        "ok": True,
        "fails": fails,
        "input_tok_per_s": tok_s,
        "req_per_s": req_s,
        "tiers": out_tiers,
    }


def _add_labeled(dst: dict[str, int], label: str, value: int) -> None:
    dst[label] = dst.get(label, 0) + value


def server_metrics(cell: Path) -> dict[str, Any]:
    log = cell / "server.log"
    if not log.exists():
        return {"ok": False}
    gb = 1024**3
    sums = {
        "fs_write": 0.0,
        "cpu_store": 0.0,
        "qp": 0.0,
        "qf": 0.0,
        "excl_budget": 0.0,
    }
    series = {
        "cpu_use": [],
        "cpu_write": [],
        "cpu_read": [],
        "occupancy": [],
        "cascade": [],
        "promo": [],
    }
    excl_drops: dict[str, int] = {}
    lru_evicts: dict[str, int] = {}
    filter_skips: dict[str, int] = {}
    prio_queries: dict[str, int] = {}
    prio_hits: dict[str, int] = {}
    prio_misses: dict[str, int] = {}
    policy_drops: list[dict[str, Any]] = []
    policy_evicts: list[dict[str, Any]] = []
    policy_reqs: list[dict[str, Any]] = []
    gpu_hit = ext_hit = None
    for line in log.read_text(errors="replace").splitlines():
        for k in ("fs_write", "cpu_store", "qp", "qf", "excl_budget"):
            m = _PAT[k].search(line)
            if m:
                sums[k] += float(m.group(1))
        for k in series:
            m = _PAT[k].search(line)
            if m:
                series[k].append(float(m.group(1)))
        m = _PAT["gpu_hit"].search(line)
        if m:
            gpu_hit = float(m.group(1))
        m = _PAT["ext_hit"].search(line)
        if m:
            ext_hit = float(m.group(1))
        m = _PAT["excl_drop"].search(line)
        if m:
            _add_labeled(excl_drops, m.group(1), int(m.group(2)))
        m = _PAT["lru_evict"].search(line)
        if m:
            _add_labeled(lru_evicts, m.group(1), int(m.group(2)))
        m = _PAT["filter_skip"].search(line)
        if m:
            _add_labeled(filter_skips, m.group(1), int(m.group(2)))
        m = _PAT["prio_q"].search(line)
        if m:
            _add_labeled(prio_queries, m.group(1), int(m.group(2)))
        m = _PAT["prio_hit"].search(line)
        if m:
            _add_labeled(prio_hits, m.group(1), int(m.group(2)))
        m = _PAT["prio_miss"].search(line)
        if m:
            _add_labeled(prio_misses, m.group(1), int(m.group(2)))
        m = _KV_POLICY_DROP_RE.search(line)
        if m:
            policy_drops.append(
                {
                    "occupancy_before": float(m.group(1)),
                    "occupancy_after": float(m.group(2)),
                    "budget": int(m.group(3)),
                    "dropped": int(m.group(4)),
                    "dropped_by_priority": ast.literal_eval(m.group(5)),
                    "step_new_chunks": int(m.group(6)),
                    "step_dropped": int(m.group(7)),
                }
            )
        m = _KV_POLICY_EVICT_RE.search(line)
        if m:
            policy_evicts.append(
                {
                    "source": m.group(1),
                    "count": int(m.group(2)),
                    "by_priority": ast.literal_eval(m.group(3)),
                    "occupancy": float(m.group(4)),
                }
            )
        m = _KV_POLICY_REQ_RE.search(line)
        if m:
            policy_reqs.append(
                {
                    "req_id": m.group(1),
                    "eviction_priority": int(m.group(2)),
                    "exclusive": bool(int(m.group(3))),
                    "phase": m.group(4) or "-",
                    "prompt_tokens": int(m.group(5)),
                    "ext_query_tokens": int(m.group(6)),
                    "ext_hit_tokens": int(m.group(7)),
                    "ext_hit_ratio": float(m.group(8)),
                    "recompute_tokens": int(m.group(9)),
                    "primary_hits": int(m.group(10)),
                    "primary_misses": int(m.group(11)),
                    "secondary_hits": int(m.group(12)),
                    "secondary_misses": int(m.group(13)),
                    "load_filter_skips": int(m.group(14)),
                }
            )

    tot_q = sums["qp"] + sums["qf"]

    def peak(xs: list[float]) -> float | None:
        return max(xs) if xs else None

    def mean(xs: list[float]) -> float | None:
        return float(np.mean(xs)) if xs else None

    # Per-priority / per-phase request hit summaries.
    reqs_by_prio: dict[str, list[dict[str, Any]]] = defaultdict(list)
    reqs_by_phase: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in policy_reqs:
        reqs_by_prio[str(r["eviction_priority"])].append(r)
        reqs_by_phase[str(r.get("phase") or "-")].append(r)

    def _prio_summary(rows: list[dict[str, Any]]) -> dict[str, Any]:
        if not rows:
            return {"n": 0}
        ratios = [r["ext_hit_ratio"] for r in rows]
        recomputes = [r["recompute_tokens"] for r in rows]
        skips = [r["load_filter_skips"] for r in rows]
        return {
            "n": len(rows),
            "ext_hit_ratio_p50": float(np.percentile(ratios, 50)),
            "ext_hit_ratio_p10": float(np.percentile(ratios, 10)),
            "recompute_tokens_p50": float(np.percentile(recomputes, 50)),
            "recompute_tokens_sum": int(sum(recomputes)),
            "load_filter_skips_sum": int(sum(skips)),
            "near_full_hit_frac": float(
                sum(1 for x in ratios if x >= 0.95) / len(ratios)
            ),
        }

    # Roll up capacity LRU + exclusive drops from KV_POLICY_* events (more
    # reliable than prometheus counters when the log scrape is intermittent).
    lru_from_events: dict[str, int] = {}
    for e in policy_evicts:
        for prio, n in (e.get("by_priority") or {}).items():
            _add_labeled(lru_from_events, str(prio), int(n))
    excl_from_events: dict[str, int] = {}
    for d in policy_drops:
        for prio, n in (d.get("dropped_by_priority") or {}).items():
            _add_labeled(excl_from_events, str(prio), int(n))

    return {
        "ok": True,
        "cpu_store_gb": sums["cpu_store"] / gb,
        "ssd_write_gb": sums["fs_write"] / gb,
        "primary_chunk_queries": int(sums["qp"]),
        "ssd_chunk_queries": int(sums["qf"]),
        "ssd_read_share_pct": (100.0 * sums["qf"] / tot_q) if tot_q else 0.0,
        "gpu_hit_pct": gpu_hit,
        "ext_hit_pct": ext_hit,
        "cpu_usage_peak": peak(series["cpu_use"]),
        "cpu_usage_mean": mean(series["cpu_use"]),
        "cpu_write_usage_peak": peak(series["cpu_write"]),
        "cpu_read_usage_peak": peak(series["cpu_read"]),
        "occupancy_peak": peak(series["occupancy"]),
        "occupancy_mean": mean(series["occupancy"]),
        "cascade_jobs_peak": peak(series["cascade"]),
        "promo_jobs_peak": peak(series["promo"]),
        "cascade_jobs_mean": mean(series["cascade"]),
        "promo_jobs_mean": mean(series["promo"]),
        "exclusive_drop_budget_total": int(sums["excl_budget"]),
        "exclusive_drops_by_priority": excl_drops,
        "lru_evictions_by_priority": lru_evicts,
        "load_filter_skips_by_priority": filter_skips,
        "priority_chunk_queries": prio_queries,
        "priority_chunk_hits": prio_hits,
        "priority_chunk_misses": prio_misses,
        "policy_drop_events": len(policy_drops),
        "policy_drop_chunks_total": int(sum(d["dropped"] for d in policy_drops)),
        "policy_evict_events": len(policy_evicts),
        "policy_evict_chunks_total": int(sum(e["count"] for e in policy_evicts)),
        "policy_req_by_priority": {
            p: _prio_summary(rows) for p, rows in sorted(reqs_by_prio.items())
        },
        "policy_req_by_phase": {
            p: _prio_summary(rows) for p, rows in sorted(reqs_by_phase.items())
        },
        "policy_req_n": len(policy_reqs),
        # Per storage-medium eviction / residency pressure summary.
        "eviction_by_storage_tier": {
            "gpu": {
                "note": "GPU prefix cache is plain LRU; no SLA/phase labels",
                "prefix_hit_pct_final": gpu_hit,
            },
            "cpu": {
                "capacity_lru_by_priority_prom": lru_evicts,
                "capacity_lru_by_priority_events": lru_from_events,
                "exclusive_drops_by_priority_prom": excl_drops,
                "exclusive_drops_by_priority_events": excl_from_events,
                "exclusive_drop_chunks_total": int(
                    sum(d["dropped"] for d in policy_drops)
                ),
                "capacity_lru_chunks_total": int(
                    sum(e["count"] for e in policy_evicts)
                ),
            },
            "ssd": {
                "note": "FS secondary is uncapped in this sweep; no capacity eviction",
                "write_gb": sums["fs_write"] / gb,
                "chunk_queries": int(sums["qf"]),
            },
        },
        # Downsampled series for charts (every ~Nth sample to keep JSON small)
        "series": {
            k: _downsample(v, 60)
            for k, v in series.items()
            if v
        },
    }


def _downsample(xs: list[float], n: int) -> list[float]:
    if len(xs) <= n:
        return xs
    idx = np.linspace(0, len(xs) - 1, n).astype(int)
    return [float(xs[i]) for i in idx]


def parse_cell_meta(cell: Path) -> dict[str, str]:
    """Infer policy/mix/conc from directory layout: .../<policy>/<mix>/concurrency_N"""
    parts = cell.resolve().parts
    conc = cell.name.replace("concurrency_", "")
    mix = cell.parent.name
    policy = cell.parent.parent.name
    return {"policy": policy, "mix": mix, "concurrency": conc, "cell_path": str(cell)}


def extract_cell(cell: Path) -> dict[str, Any]:
    meta = parse_cell_meta(cell)
    tier_map = load_tier_map(cell)
    inject = None
    clog = cell / "client.log"
    if clog.exists():
        for line in clog.read_text(errors="replace").splitlines():
            m = _TIER_INJECT_RE.search(line)
            if m:
                inject = {
                    "n_sessions": int(m.group(1)),
                    "counts": ast.literal_eval(m.group(2)),
                }
    done = (cell / "DONE").exists()
    summary_ok = (
        (cell / "summary_lifecycle_metrics.json").exists()
        and (cell / "summary_lifecycle_metrics.json").stat().st_size > 0
    )
    out = {
        **meta,
        "done": done and summary_ok,
        "tier_map_size": len(tier_map),
        "tier_injection": inject,
        "client": client_metrics(cell, tier_map),
        "server": server_metrics(cell),
    }
    (cell / "metrics.json").write_text(json.dumps(out, indent=2))
    return out


def discover_cells(root: Path) -> list[Path]:
    return sorted(
        p for p in root.rglob("concurrency_*") if p.is_dir() and p.name.startswith("concurrency_")
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--root",
        type=Path,
        default=Path("benchmarks/mix-sweep"),
        help="Sweep root containing <policy>/<mix>/concurrency_N",
    )
    ap.add_argument("--cell", type=Path, default=None, help="Extract a single cell")
    args = ap.parse_args()
    if args.cell:
        cell = extract_cell(args.cell)
        print(json.dumps({"extracted": 1, "done": cell["done"]}, indent=2))
        return
    root = args.root
    cells = []
    for p in discover_cells(root):
        if (p / "server.log").exists() or (p / "client.log").exists():
            cells.append(extract_cell(p))
    bundle = {
        "root": str(root.resolve()),
        "percentiles": PERCENTILES,
        "cells": cells,
        "n_done": sum(1 for c in cells if c.get("done")),
        "n_total": len(cells),
    }
    out = root / "results_bundle.json"
    out.write_text(json.dumps(bundle, indent=2))
    print(f"wrote {out} ({bundle['n_done']}/{bundle['n_total']} done)")


if __name__ == "__main__":
    main()
