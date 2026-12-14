#!/usr/bin/env python3
"""Summarize placement-baseline cells into one table.

For each <backend>/concurrency_<c> cell under the results root, pulls client
latency/throughput from summary_lifecycle_metrics.json and server-side cache /
KV-offload signals from server.log (GPU prefix hit, external/CPU prefix hit,
and total bytes stored to the offload tiers). Prints a Markdown table.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(
    sys.argv[1]
    if len(sys.argv) > 1
    else "/home/ubuntu/amit/Inference-perf-internal/benchmarks/placement-baselines"
)

PREFIX_RE = re.compile(r"Prefix cache hit rate: ([0-9.]+)%")
EXT_RE = re.compile(r"External prefix cache hit rate: ([0-9.]+)%")
STORE_RE = re.compile(r"kv_offload_store_bytes=([0-9.eE+]+)")


def last_match(path: Path, rx: "re.Pattern"):
    val = None
    if path.exists():
        for line in path.read_text(errors="ignore").splitlines():
            m = rx.search(line)
            if m:
                val = m.group(1)
    return val


def sum_match(path: Path, rx: "re.Pattern"):
    """Sum all matches (kv_offload_store_bytes is a per-interval delta)."""
    total = None
    if path.exists():
        for line in path.read_text(errors="ignore").splitlines():
            m = rx.search(line)
            if m:
                total = (total or 0.0) + float(m.group(1))
    return total


def fmt(x, unit="", scale=1.0, nd=2):
    return f"{x * scale:.{nd}f}{unit}" if x is not None else "-"


def human_bytes(n):
    if n is None:
        return "-"
    n = float(n)
    for u in ["B", "KB", "MB", "GB", "TB"]:
        if n < 1024:
            return f"{n:.1f}{u}"
        n /= 1024
    return f"{n:.1f}PB"


rows = []
for backend_dir in sorted(ROOT.glob("b*")):
    if not backend_dir.is_dir():
        continue
    for cell in sorted(backend_dir.glob("concurrency_*")):
        summ = cell / "summary_lifecycle_metrics.json"
        if not summ.exists() or summ.stat().st_size == 0:
            continue
        d = json.loads(summ.read_text())
        s = d["successes"]
        lat = s["latency"]
        th = s["throughput"]
        srv = cell / "server.log"
        gpu_hit = last_match(srv, PREFIX_RE)
        ext_hit = last_match(srv, EXT_RE)
        store_b = sum_match(srv, STORE_RE)
        rows.append(
            {
                "cell": f"{backend_dir.name}/{cell.name.replace('concurrency_', 'c')}",
                "n": s["count"],
                "fail": d["failures"]["count"],
                "ttft_med": lat["time_to_first_token"]["median"],
                "ttft_p90": lat["time_to_first_token"]["p90"],
                "ttft_p99": lat["time_to_first_token"]["p99"],
                "req_med": lat["request_latency"]["median"],
                "tpot_med": lat["time_per_output_token"]["median"],
                "in_tput": th["input_tokens_per_sec"],
                "reqs": th["requests_per_sec"],
                "gpu_hit": gpu_hit,
                "ext_hit": ext_hit,
                "store": store_b,
            }
        )

hdr = (
    "| cell | n (fail) | TTFT med | TTFT p90 | TTFT p99 | ReqLat med | TPOT med "
    "| in tok/s | req/s | GPU hit | ext/CPU hit | offload stored |"
)
sep = "|" + "---|" * 12
print(hdr)
print(sep)
for r in rows:
    print(
        f"| {r['cell']} | {r['n']} ({r['fail']}) | {r['ttft_med']:.1f}s | "
        f"{r['ttft_p90']:.1f}s | {r['ttft_p99']:.1f}s | {r['req_med']:.1f}s | "
        f"{r['tpot_med'] * 1000:.0f}ms | {r['in_tput']:.0f} | {r['reqs']:.3f} | "
        f"{(r['gpu_hit'] + '%') if r['gpu_hit'] else '-'} | "
        f"{(r['ext_hit'] + '%') if r['ext_hit'] else '-'} | "
        f"{human_bytes(r['store'])} |"
    )
