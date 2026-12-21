# Copyright 2026 The Kubernetes Authors.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

"""Per-call hot/paused inference for phase-aware KV placement.

Two public trace dialects carry residency signals differently:

* **FreeInference** — ``finish_reason`` / ``tool_names`` / ``step_trigger``
  (OpenAI-style ``tool_calls`` vs ``stop``, plus ask-user tool names).
* **Weka CC (SemiAnalysis)** — ``stop`` / ``input_types`` / ``output_types``
  (Anthropic-style ``tool_use`` vs ``end_turn``; tool payloads anonymized).

Lean Weka dumps with none of those fields yield ``paused`` (conservative).
"""

from __future__ import annotations

from enum import Enum
from typing import Any, Dict, Iterable, List, Mapping, Optional, Sequence, Union

_TIER_BASE_PRIORITY = {"gold": 2, "silver": 1, "bronze": 0}
_HOT_PRIORITY_OFFSET = 3

_ASK_USER_TOOL_NAMES = frozenset(
    {
        "ask_user_questions",
        "ask_question",
        "askuserquestion",
        "askuserquestions",
    }
)

# OpenAI / FreeInference "keep going" finish reasons.
_FI_HOT_FINISH_REASONS = frozenset({"tool_calls", "tool_call", "function_call"})

# Anthropic / SemiAnalysis Weka "keep going" stop reasons.
_WEKA_HOT_STOP_REASONS = frozenset(
    {"tool_use", "tool_call", "tool_calls", "function_call"}
)


class TracePhaseDialect(str, Enum):
    """Which residency signal schema a call's attributes follow."""

    FREE_INFERENCE = "free_inference"
    WEKA_CC = "weka_cc"
    UNKNOWN = "unknown"


def is_ask_user_tool(name: Optional[str]) -> bool:
    if not name:
        return False
    normalized = name.lower().replace("-", "_")
    compact = normalized.replace("_", "")
    if normalized in _ASK_USER_TOOL_NAMES or compact in _ASK_USER_TOOL_NAMES:
        return True
    return "ask_user" in normalized or compact.startswith("askuser")


def detect_phase_dialect(attrs: Optional[Mapping[str, Any]]) -> TracePhaseDialect:
    """Pick a dialect from GraphCall.attributes / request phase fields.

    FreeInference wins when any of its fields are present (even if Weka
    fields were also copied). Weka CC wins on ``stop`` / content-type lists.
    """
    attrs = attrs or {}
    if (
        attrs.get("finish_reason") is not None
        or attrs.get("step_trigger") is not None
        or attrs.get("tool_names")
    ):
        return TracePhaseDialect.FREE_INFERENCE
    if (
        attrs.get("stop") is not None
        or attrs.get("input_types")
        or attrs.get("output_types")
    ):
        return TracePhaseDialect.WEKA_CC
    return TracePhaseDialect.UNKNOWN


def phase_attrs_from_request(req: Any) -> Dict[str, Any]:
    """Collect dialect-specific fields from a parsed Weka request object."""
    attrs: Dict[str, Any] = {}

    finish_reason = getattr(req, "finish_reason", None)
    if finish_reason is not None:
        attrs["finish_reason"] = finish_reason

    step_trigger = getattr(req, "step_trigger", None)
    if step_trigger is not None:
        attrs["step_trigger"] = step_trigger

    tool_names = getattr(req, "tool_names", None)
    if tool_names:
        attrs["tool_names"] = list(tool_names)

    stop = getattr(req, "stop", None)
    if stop is not None and stop != "":
        attrs["stop"] = stop
    elif stop == "":
        # Explicit empty stop is still a Weka signal (treat as paused later).
        attrs["stop"] = ""

    input_types = getattr(req, "input_types", None)
    if input_types:
        attrs["input_types"] = list(input_types)

    output_types = getattr(req, "output_types", None)
    if output_types:
        attrs["output_types"] = list(output_types)

    return attrs


def _infer_free_inference_phase(attrs: Mapping[str, Any]) -> str:
    tool_names: Sequence[Any] = attrs.get("tool_names") or []
    if any(is_ask_user_tool(n if isinstance(n, str) else None) for n in tool_names):
        return "paused"
    finish_reason = attrs.get("finish_reason")
    if isinstance(finish_reason, str) and finish_reason in _FI_HOT_FINISH_REASONS:
        return "hot"
    return "paused"


def _infer_weka_cc_phase(attrs: Mapping[str, Any]) -> str:
    """SemiAnalysis Weka: ``stop=tool_use`` (or output_types) ⇒ hot.

    No tool names are published (anonymized), so ask-user cannot be detected;
    ``end_turn`` / empty ``stop`` ⇒ paused.
    """
    stop = attrs.get("stop")
    if isinstance(stop, str) and stop in _WEKA_HOT_STOP_REASONS:
        return "hot"

    output_types: Iterable[Any] = attrs.get("output_types") or []
    for item in output_types:
        if isinstance(item, str) and item in _WEKA_HOT_STOP_REASONS:
            return "hot"

    return "paused"


def infer_kv_session_phase(
    attrs: Optional[Mapping[str, Any]],
    *,
    dialect: Optional[TracePhaseDialect] = None,
) -> str:
    """Infer residency phase for the KV written by this call.

    Returns:
        ``\"hot\"`` or ``\"paused\"``.
    """
    attrs = attrs or {}
    resolved = dialect or detect_phase_dialect(attrs)
    if resolved is TracePhaseDialect.FREE_INFERENCE:
        return _infer_free_inference_phase(attrs)
    if resolved is TracePhaseDialect.WEKA_CC:
        return _infer_weka_cc_phase(attrs)
    # No dialect signals: conservative free-DRAM path.
    return "paused"


def build_phase_aware_kv_params(
    tier: str,
    phase: str,
    base_params: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Compose kv_transfer_params for (tier, phase).

    Priority = tier_base + 3 if hot else tier_base. Exclusive only when paused.
    Always allow SSD store/load (strip empty tier filters) so paused gold can
    exclusive-drop without losing the only copy.
    """
    params = dict(base_params or {})
    tier_base = int(
        params.pop("kv_eviction_priority", _TIER_BASE_PRIORITY.get(tier, 0)) or 0
    )
    # Clamp bases that already include a hot bonus from a misconfigured YAML.
    if tier_base > 2:
        tier_base = tier_base % _HOT_PRIORITY_OFFSET
    priority = tier_base + (_HOT_PRIORITY_OFFSET if phase == "hot" else 0)
    params["kv_eviction_priority"] = priority
    params["kv_exclusive_to_secondary"] = phase == "paused"
    params["kv_session_phase"] = phase
    for key in ("kv_load_tiers", "kv_store_tiers"):
        if key in params and params[key] == []:
            params.pop(key)
    return params


def summarize_phase_attrs(attrs: Optional[Mapping[str, Any]]) -> Dict[str, Any]:
    """Compact fields for logging (dialect + primary stop/finish signal)."""
    attrs = attrs or {}
    dialect = detect_phase_dialect(attrs)
    summary: Dict[str, Any] = {"dialect": dialect.value}
    if dialect is TracePhaseDialect.FREE_INFERENCE:
        summary["finish_reason"] = attrs.get("finish_reason")
        summary["step_trigger"] = attrs.get("step_trigger")
    elif dialect is TracePhaseDialect.WEKA_CC:
        summary["stop"] = attrs.get("stop")
        summary["output_types"] = attrs.get("output_types")
    return summary


# Back-compat aliases used by older call sites / tests.
_is_ask_user_tool = is_ask_user_tool
_phase_attrs_from_request = phase_attrs_from_request
