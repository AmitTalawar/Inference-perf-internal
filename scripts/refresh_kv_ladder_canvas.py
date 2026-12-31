#!/usr/bin/env python3
"""Re-embed latest results/*/latest metrics into the KV ladder canvas RUNS block.

Usage:
  python3 scripts/refresh_kv_ladder_canvas.py

Collects both the original ladder dirs and suffixed ones (e.g. *-16) so the
canvas concurrency switch can compare conc=10 vs conc=16 runs.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

try:
    import yaml
except ImportError:
    yaml = None  # type: ignore

RESULTS = Path("/home/ubuntu/sneh/opensource/results")
CANVAS = Path(
    "/home/ubuntu/.cursor/projects/home-ubuntu-sneh-opensource/canvases/"
    "kv-ladder-benchmark.canvas.tsx"
)

# (engine, case, label, optional result-dir suffix without leading dash)
CASES = [
    ("vllm", 1, "no-cache", ""),
    ("vllm", 2, "prefix-only", ""),
    ("vllm", 3, "fp8-only", ""),
    ("vllm", 4, "cpu-offload", ""),
    ("vllm", 5, "final-boss", ""),
    ("sglang", 1, "no-cache", ""),
    ("sglang", 2, "prefix-only", ""),
    ("sglang", 3, "fp8-only", ""),
    ("sglang", 4, "cpu-offload", ""),
    ("sglang", 5, "final-boss", ""),
    # concurrency-16 / 100-session ladder
    ("vllm", 2, "prefix-only", "16"),
    ("vllm", 4, "cpu-offload", "16"),
    ("vllm", 5, "final-boss", "16"),
    ("sglang", 2, "prefix-only", "16"),
    ("sglang", 4, "cpu-offload", "16"),
    ("sglang", 5, "final-boss", "16"),
]


def _round(obj, nd: int = 4):
    if isinstance(obj, float):
        return round(obj, nd)
    if isinstance(obj, dict):
        return {k: _round(v, nd) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_round(v, nd) for v in obj]
    return obj


def _latency(bucket: dict | None) -> dict | None:
    if not bucket:
        return None
    keys = ("min", "p25", "mean", "median", "p75", "p90", "p95", "p99", "p99.9", "max")
    out = {k: bucket.get(k) for k in keys if bucket.get(k) is not None}
    return out or None


def _collect_one(eng: str, n: int, lab: str, suffix: str) -> dict:
    name = f"{eng}-case{n}-{lab}" + (f"-{suffix}" if suffix else "")
    latest = RESULTS / name / "latest"
    if not latest.exists():
        return {
            "id": name,
            "engine": eng,
            "case": n,
            "label": lab,
            "suffix": suffix or None,
            "run": None,
            "concurrency": None,
            "num_sessions": None,
            "status": "missing",
            "metrics": None,
        }

    real = latest.resolve()
    conc = None
    num_sessions = None
    cfg = real / "free-inference.case.yaml"
    if cfg.exists() and yaml is not None:
        y = yaml.safe_load(cfg.read_text()) or {}
        stages = (y.get("load") or {}).get("stages") or [{}]
        conc = stages[0].get("concurrent_sessions")
        num_sessions = stages[0].get("num_sessions")

    status_path = real / "status.txt"
    if status_path.exists():
        status = status_path.read_text().strip() or "unknown"
    else:
        status = "no_metrics"

    paths = list(real.rglob("summary_lifecycle_metrics.json"))
    metrics = None
    if paths:
        m = json.loads(paths[0].read_text())
        s = m.get("successes") or {}
        lat = s.get("latency") or {}
        thr = s.get("throughput") or {}
        gp = s.get("goodput_metrics") or {}
        metrics = _round(
            {
                "benchmark_time_s": m.get("benchmark_time_seconds"),
                "successes": s.get("count"),
                "failures": (m.get("failures") or {}).get("count"),
                "ttft": _latency(lat.get("time_to_first_token")),
                "itl": _latency(lat.get("inter_token_latency")),
                "tpot": _latency(lat.get("time_per_output_token")),
                "e2e": _latency(lat.get("request_latency")),
                "throughput": {
                    "input_tps": thr.get("input_tokens_per_sec"),
                    "output_tps": thr.get("output_tokens_per_sec"),
                    "rps": thr.get("requests_per_sec"),
                },
                "goodput_pct": gp.get("goodput_percentage"),
                "ttft_attain_pct": gp.get("ttft_attainment_percentage"),
                "itl_attain_pct": gp.get("itl_attainment_percentage"),
                "cached_prompt_tokens": (s.get("prompt_tokens") or {}).get("cached"),
                "uncached_prompt_tokens": (s.get("prompt_tokens") or {}).get("uncached"),
                "total_prompt_tokens": (s.get("prompt_tokens") or {}).get("total"),
            }
        )
        # Convenience fraction for canvas cache-compare charts (0–100).
        if metrics is not None:
            pt = s.get("prompt_tokens") or {}
            cached = pt.get("cached")
            total = pt.get("total")
            if (
                isinstance(cached, (int, float))
                and isinstance(total, (int, float))
                and total > 0
            ):
                metrics["cached_prompt_frac_pct"] = round(100.0 * float(cached) / float(total), 4)
        status = "ok"

    return {
        "id": name,
        "engine": eng,
        "case": n,
        "label": lab,
        "suffix": suffix or None,
        "run": real.name,
        "concurrency": conc,
        "num_sessions": num_sessions,
        "status": status,
        "metrics": metrics,
    }


def collect() -> list[dict]:
    return [_collect_one(eng, n, lab, suffix) for eng, n, lab, suffix in CASES]


def main() -> int:
    if not CANVAS.exists():
        print(f"canvas not found: {CANVAS}", file=sys.stderr)
        return 1

    rows = collect()
    literal = json.dumps(rows, indent=2)
    text = CANVAS.read_text()
    pattern = re.compile(
        r"// @@RUNS_START@@\nexport const RUNS = .*?\n// @@RUNS_END@@",
        re.DOTALL,
    )
    replacement = f"// @@RUNS_START@@\nexport const RUNS = {literal} as const;\n// @@RUNS_END@@"
    new_text, n = pattern.subn(replacement, text, count=1)
    if n != 1:
        print("failed to locate @@RUNS_START@@ / @@RUNS_END@@ markers", file=sys.stderr)
        return 1

    CANVAS.write_text(new_text)
    ok = sum(1 for r in rows if r["status"] == "ok")
    print(f"updated {CANVAS.name}: {ok}/{len(rows)} cases with metrics")
    for r in rows:
        ttft = ((r.get("metrics") or {}).get("ttft") or {}).get("median")
        cached = ((r.get("metrics") or {}).get("cached_prompt_tokens"))
        frac = ((r.get("metrics") or {}).get("cached_prompt_frac_pct"))
        print(
            f"  {r['id']:32} {r['status']:18} conc={r['concurrency']} "
            f"n_sess={r.get('num_sessions')} ttft_p50={ttft} "
            f"cached_frac={frac} cached={cached}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
