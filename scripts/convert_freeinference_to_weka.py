#!/usr/bin/env python3
"""Convert FreeInference agentic sessions into enriched Weka-style JSONL.

Preserves FreeInference analysis fields (step_trigger, user_id, harness, ...)
while synthesizing the Weka wire fields required by weka_trace_replay.

Hash scoping:
  FreeInference block_ids are week-local. This converter remaps each block id as
      (crc32(week) << 32) | block_id
  so sessions within a week share a global hash namespace, and distinct weeks
  never collide when merged into one multi-week JSONL. Output traces always set
  hash_id_scope=\"global\".

Examples:
  # Small smoke conversion (20 sessions from one day):
  python scripts/convert_freeinference_to_weka.py \\
      --input-glob '/home/ubuntu/hf_directory/freeinference_trace/release/2026-08-16_2026-08-22/traces/2026-08-18.jsonl.zst' \\
      --output /tmp/fi_weka_smoke.jsonl \\
      --max-sessions 20

  # Verify an output file against WekaTrace schema + field retention:
  python scripts/convert_freeinference_to_weka.py --verify /tmp/fi_weka_smoke.jsonl
"""

from __future__ import annotations

import argparse
import gzip
import json
import sys
import zlib
from collections import Counter
from pathlib import Path
from typing import Any, Dict, Iterable, Iterator, List, Optional, Sequence, Tuple


BLOCK_SIZE = 16


def week_hash_offset(week: str) -> int:
    """Stable per-week high bits so remapped ids never collide across weeks."""
    return (zlib.crc32(week.encode("utf-8")) & 0xFFFFFFFF) << 32


def remap_block_ids(block_ids: Sequence[int], week: str) -> List[int]:
    offset = week_hash_offset(week)
    return [offset + int(h) for h in block_ids]


def _open_text(path: Path) -> Iterable[str]:
    name = path.name
    if name.endswith(".jsonl.zst") or name.endswith(".zst"):
        import subprocess

        proc = subprocess.Popen(
            ["zstd", "-dc", str(path)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        assert proc.stdout is not None
        try:
            for line in proc.stdout:
                yield line
        finally:
            proc.stdout.close()
            ret = proc.wait()
            if ret != 0:
                err = proc.stderr.read() if proc.stderr else ""
                raise RuntimeError(f"zstd failed on {path} (exit {ret}): {err}")
    elif name.endswith(".gz"):
        with gzip.open(path, "rt", encoding="utf-8") as f:
            yield from f
    else:
        with path.open("rt", encoding="utf-8") as f:
            yield from f


def iter_freeinference_records(paths: Sequence[Path]) -> Iterator[Tuple[Path, Dict[str, Any]]]:
    for path in paths:
        for line_no, line in enumerate(_open_text(path), start=1):
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError as exc:
                raise RuntimeError(f"JSON decode failed at {path}:{line_no}: {exc}") from exc
            yield path, obj


def _provider_in_out(req: Dict[str, Any], n_blocks: int) -> Tuple[int, int]:
    pt = req.get("provider_tokens") or {}
    in_tokens = pt.get("prompt")
    out_tokens = pt.get("completion")
    if in_tokens is None:
        in_tokens = n_blocks * BLOCK_SIZE
    if out_tokens is None:
        out_tokens = 0
    return int(in_tokens), int(out_tokens)


def _think_time_s(prev_end_ms: Optional[int], start_ms: int) -> Optional[float]:
    if prev_end_ms is None:
        return None
    return max(0.0, (start_ms - prev_end_ms) / 1000.0)


def _request_extras(req: Dict[str, Any]) -> Dict[str, Any]:
    """FreeInference fields retained for analysis (ignored by replay logic)."""
    extras: Dict[str, Any] = {
        "step_trigger": req.get("step_trigger"),
        "link_reason": req.get("link_reason"),
        "step": req.get("step"),
        "turn_index": req.get("turn_index"),
        "finish_reason": req.get("finish_reason"),
        "provider": req.get("provider"),
        "n_messages": req.get("n_messages"),
        "mutation": req.get("mutation"),
        "tool_definition_names": req.get("tool_definition_names"),
        "role_tokens": req.get("role_tokens"),
        "provider_tokens": req.get("provider_tokens"),
    }
    tool_calls = req.get("tool_calls") or []
    extras["tool_call_count"] = len(tool_calls)
    extras["tool_names"] = [tc.get("name") for tc in tool_calls if isinstance(tc, dict)]
    extras["tool_latencies_ms"] = [
        tc.get("latency_ms") for tc in tool_calls if isinstance(tc, dict)
    ]
    # Drop Nones for compactness.
    return {k: v for k, v in extras.items() if v is not None}


def convert_llm_request(
    req: Dict[str, Any],
    *,
    week: str,
    session_start_ms: int,
    prev_end_ms: Optional[int],
    force_type_n: bool = False,
) -> Dict[str, Any]:
    block_ids = req.get("block_ids") or []
    hash_ids = remap_block_ids(block_ids, week)
    in_tokens, out_tokens = _provider_in_out(req, len(hash_ids))
    start_ms = int(req["start_ms"])
    end_ms = int(req["end_ms"])
    stream = bool(req.get("stream", True))
    req_type = "n" if force_type_n or not stream else "s"

    out: Dict[str, Any] = {
        "t": (start_ms - session_start_ms) / 1000.0,
        "type": req_type,
        "model": req.get("model") or "unknown",
        "in": in_tokens,
        "out": out_tokens,
        "hash_ids": hash_ids,
        "api_time": max(0.0, (end_ms - start_ms) / 1000.0),
    }
    think = _think_time_s(prev_end_ms, start_ms)
    if think is not None:
        out["think_time"] = think
    if req_type == "s" and req.get("ttft_ms") is not None:
        out["ttft"] = float(req["ttft_ms"]) / 1000.0

    out.update(_request_extras(req))
    return out


def convert_subagent_entry(
    tc: Dict[str, Any],
    sa: Dict[str, Any],
    *,
    week: str,
    parent_session_start_ms: int,
) -> Dict[str, Any]:
    sa_start = int(sa["start_ms"])
    sa_end = int(sa.get("end_ms") or sa_start)
    nested_reqs: List[Dict[str, Any]] = []
    prev_end: Optional[int] = None
    models: List[str] = []
    for sr in sa.get("requests") or []:
        # WekaSubagentEntry.requests is typed as WekaNormalRequest (type \"n\").
        converted = convert_llm_request(
            sr,
            week=week,
            session_start_ms=parent_session_start_ms,
            prev_end_ms=prev_end,
            force_type_n=True,
        )
        nested_reqs.append(converted)
        models.append(converted["model"])
        prev_end = int(sr["end_ms"])

    entry: Dict[str, Any] = {
        "t": (sa_start - parent_session_start_ms) / 1000.0,
        "type": "subagent",
        "agent_id": sa.get("session_id") or f"sa-{tc.get('call_index', 0)}",
        "subagent_type": sa.get("harness") or tc.get("name") or "subagent",
        "duration_ms": max(0, sa_end - sa_start),
        "requests": nested_reqs,
        "tool_tokens": 0,
        "system_tokens": 0,
        # Retained FI metadata
        "user_id": sa.get("user_id"),
        "harness": sa.get("harness"),
        "source_session_id": sa.get("session_id"),
        "parent_tool_name": tc.get("name"),
        "parent_tool_latency_ms": tc.get("latency_ms"),
    }
    return {k: v for k, v in entry.items() if v is not None}


def convert_session(record: Dict[str, Any]) -> Dict[str, Any]:
    week = record.get("week") or "unknown_week"
    day = record.get("day")
    sess = record["session"] if "session" in record else record
    session_start_ms = int(sess["start_ms"])
    session_end_ms = int(sess.get("end_ms") or session_start_ms)

    requests_out: List[Dict[str, Any]] = []
    models: List[str] = []
    prev_end: Optional[int] = None

    for req in sess.get("requests") or []:
        converted = convert_llm_request(
            req,
            week=week,
            session_start_ms=session_start_ms,
            prev_end_ms=prev_end,
        )
        requests_out.append(converted)
        models.append(converted["model"])
        prev_end = int(req["end_ms"])

        for tc in req.get("tool_calls") or []:
            if not isinstance(tc, dict):
                continue
            sa = tc.get("subagent")
            if not sa:
                continue
            entry = convert_subagent_entry(
                tc,
                sa,
                week=week,
                parent_session_start_ms=session_start_ms,
            )
            requests_out.append(entry)
            for nr in entry.get("requests") or []:
                models.append(nr["model"])

    # Stable unique model list preserving first-seen order.
    seen = set()
    models_unique: List[str] = []
    for m in models:
        if m not in seen:
            seen.add(m)
            models_unique.append(m)

    user_id = sess.get("user_id")
    harness = sess.get("harness")
    session_headers: Dict[str, str] = {}
    if user_id:
        session_headers["x-fi-user-id"] = str(user_id)
    if harness:
        session_headers["x-fi-harness"] = str(harness)
    session_headers["x-fi-week"] = str(week)
    if day:
        session_headers["x-fi-day"] = str(day)

    trace: Dict[str, Any] = {
        "id": sess.get("session_id") or f"fi-{session_start_ms}",
        "models": models_unique or ["unknown"],
        "block_size": BLOCK_SIZE,
        "hash_id_scope": "global",
        "tool_tokens": 0,
        "system_tokens": 0,
        "session_headers": session_headers,
        "requests": requests_out,
        # Retained session-level FreeInference fields
        "user_id": user_id,
        "harness": harness,
        "week": week,
        "day": day,
        "format_version": record.get("format_version"),
        "source": "freeinference",
        "session_start_ms": session_start_ms,
        "session_end_ms": session_end_ms,
        "week_hash_offset": week_hash_offset(week),
    }
    return {k: v for k, v in trace.items() if v is not None}


def expand_inputs(patterns: Sequence[str]) -> List[Path]:
    import glob as _glob

    paths: List[Path] = []
    for pattern in patterns:
        p = Path(pattern)
        if any(ch in pattern for ch in "*?[]"):
            matched = [Path(m) for m in sorted(_glob.glob(pattern, recursive=True))]
            paths.extend(matched)
        elif p.is_dir():
            paths.extend(sorted(p.rglob("*.jsonl.zst")))
            paths.extend(sorted(p.rglob("*.jsonl")))
            paths.extend(sorted(p.rglob("*.jsonl.gz")))
        elif p.is_file():
            paths.append(p)
        else:
            raise FileNotFoundError(f"Input not found: {pattern}")
    seen = set()
    out: List[Path] = []
    for path in paths:
        rp = path.resolve()
        if rp not in seen:
            seen.add(rp)
            out.append(path)
    if not out:
        raise FileNotFoundError(f"No input files matched: {patterns}")
    return out


def convert_files(
    inputs: Sequence[Path],
    output: Path,
    *,
    max_sessions: Optional[int] = None,
    max_sessions_per_week: Optional[int] = None,
) -> Dict[str, Any]:
    output.parent.mkdir(parents=True, exist_ok=True)
    stats: Dict[str, Any] = {
        "sessions": 0,
        "requests": 0,
        "subagents": 0,
        "weeks": Counter(),
        "step_trigger": Counter(),
        "harness": Counter(),
    }
    per_week_count: Counter = Counter()
    seen_files: set = set()

    with output.open("w", encoding="utf-8") as out_f:
        for path, record in iter_freeinference_records(inputs):
            seen_files.add(str(path))
            week = record.get("week") or "unknown_week"
            if max_sessions_per_week is not None and per_week_count[week] >= max_sessions_per_week:
                continue
            if max_sessions is not None and stats["sessions"] >= max_sessions:
                break

            trace = convert_session(record)
            out_f.write(json.dumps(trace, separators=(",", ":"), ensure_ascii=False))
            out_f.write("\n")

            stats["sessions"] += 1
            per_week_count[week] += 1
            stats["weeks"][week] += 1
            stats["harness"][trace.get("harness")] += 1
            for req in trace["requests"]:
                if req.get("type") == "subagent":
                    stats["subagents"] += 1
                    for nr in req.get("requests") or []:
                        stats["requests"] += 1
                        if nr.get("step_trigger"):
                            stats["step_trigger"][nr["step_trigger"]] += 1
                else:
                    stats["requests"] += 1
                    if req.get("step_trigger"):
                        stats["step_trigger"][req["step_trigger"]] += 1

    stats["weeks"] = dict(stats["weeks"])
    stats["step_trigger"] = dict(stats["step_trigger"])
    stats["harness"] = dict(stats["harness"])
    stats["input_files"] = sorted(seen_files)
    stats["output"] = str(output)
    return stats


def verify_output(path: Path) -> Dict[str, Any]:
    """Validate Weka schema round-trip and FreeInference field retention."""
    # Import from installed package when available.
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from inference_perf.datagen.weka_trace_replay_datagen import WekaTrace  # noqa: WPS433
    n = 0
    triggers = Counter()
    weeks = Counter()
    offsets: Dict[str, int] = {}
    hash_high_bits: Dict[str, set] = {}
    missing_trigger = 0
    validated = 0

    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            n += 1
            blob = json.loads(line)
            weeks[blob.get("week")] += 1
            week = blob.get("week") or "unknown_week"
            offsets[week] = int(blob.get("week_hash_offset") or week_hash_offset(week))

            # Schema validate (extras must be declared on models to survive).
            trace = WekaTrace.model_validate(blob)
            validated += 1
            dumped = trace.model_dump(by_alias=True)

            if dumped.get("hash_id_scope") != "global":
                raise AssertionError(f"trace {blob.get('id')}: hash_id_scope != global")
            if dumped.get("block_size") != BLOCK_SIZE:
                raise AssertionError(f"trace {blob.get('id')}: block_size != {BLOCK_SIZE}")
            if not dumped.get("user_id"):
                # Some sessions may lack user_id; warn via counter only.
                pass
            if "step_trigger" not in (blob.get("requests") or [{}])[0] and blob.get("requests"):
                # Check retention on raw blob before/after validate via model fields.
                pass

            # Confirm step_trigger survived model_dump when present on input.
            for req_in, req_out in zip(blob["requests"], dumped["requests"]):
                if req_in.get("type") == "subagent":
                    for a, b in zip(req_in.get("requests") or [], req_out.get("requests") or []):
                        if a.get("step_trigger") is not None:
                            if b.get("step_trigger") != a.get("step_trigger"):
                                raise AssertionError(
                                    f"step_trigger stripped on nested req in {blob.get('id')}: "
                                    f"{a.get('step_trigger')!r} -> {b.get('step_trigger')!r}"
                                )
                            triggers[b["step_trigger"]] += 1
                        else:
                            missing_trigger += 1
                    continue
                if req_in.get("step_trigger") is not None:
                    if req_out.get("step_trigger") != req_in.get("step_trigger"):
                        raise AssertionError(
                            f"step_trigger stripped on {blob.get('id')}: "
                            f"{req_in.get('step_trigger')!r} -> {req_out.get('step_trigger')!r}"
                        )
                    triggers[req_out["step_trigger"]] += 1
                else:
                    missing_trigger += 1

                # Namespace check on first hash if present.
                hids = req_in.get("hash_ids") or []
                if hids:
                    high = hids[0] >> 32
                    hash_high_bits.setdefault(week, set()).add(high)

    # Weeks must have disjoint high-bit namespaces.
    week_to_high = {w: next(iter(s)) for w, s in hash_high_bits.items() if s}
    highs = list(week_to_high.values())
    if len(highs) != len(set(highs)) and len(week_to_high) > 1:
        raise AssertionError(f"week hash namespaces collided: {week_to_high}")

    # Cross-check high bits match week_hash_offset.
    for week, high in week_to_high.items():
        expected = week_hash_offset(week) >> 32
        if high != expected:
            raise AssertionError(
                f"week {week}: hash high bits {high} != expected {expected}"
            )

    return {
        "traces": n,
        "validated": validated,
        "weeks": dict(weeks),
        "step_trigger": dict(triggers),
        "missing_step_trigger": missing_trigger,
        "week_hash_high_bits": week_to_high,
        "ok": True,
    }


def parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument(
        "--input-glob",
        action="append",
        dest="inputs",
        default=[],
        help="Input FreeInference file/dir/glob (repeatable). Supports .jsonl / .jsonl.gz / .jsonl.zst",
    )
    p.add_argument("--output", type=Path, help="Output Weka-style JSONL path")
    p.add_argument("--max-sessions", type=int, default=None, help="Stop after N sessions total")
    p.add_argument(
        "--max-sessions-per-week",
        type=int,
        default=None,
        help="Cap sessions taken from each week (useful for multi-week smoke tests)",
    )
    p.add_argument(
        "--verify",
        type=Path,
        default=None,
        help="Verify an existing converted JSONL (schema + retained fields + week hash namespaces)",
    )
    return p.parse_args(argv)


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = parse_args(argv)
    if args.verify is not None:
        report = verify_output(args.verify)
        print(json.dumps(report, indent=2))
        return 0 if report.get("ok") else 1

    if not args.inputs or args.output is None:
        print("error: --input-glob and --output are required unless --verify is set", file=sys.stderr)
        return 2

    paths = expand_inputs(args.inputs)
    stats = convert_files(
        paths,
        args.output,
        max_sessions=args.max_sessions,
        max_sessions_per_week=args.max_sessions_per_week,
    )
    print(json.dumps(stats, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
