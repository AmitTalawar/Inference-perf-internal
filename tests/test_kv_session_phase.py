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

from inference_perf.datagen.kv_session_phase import (
    TracePhaseDialect,
    build_phase_aware_kv_params,
    detect_phase_dialect,
    infer_kv_session_phase,
    phase_attrs_from_request,
)
from inference_perf.datagen.weka_trace_replay_datagen import (
    WekaNormalRequest,
    WekaTrace,
)


def test_detect_free_inference_dialect() -> None:
    assert (
        detect_phase_dialect({"finish_reason": "tool_calls"})
        is TracePhaseDialect.FREE_INFERENCE
    )
    assert (
        detect_phase_dialect({"tool_names": ["bash"]})
        is TracePhaseDialect.FREE_INFERENCE
    )


def test_detect_weka_cc_dialect() -> None:
    assert detect_phase_dialect({"stop": "tool_use"}) is TracePhaseDialect.WEKA_CC
    assert (
        detect_phase_dialect({"output_types": ["text", "tool_use"]})
        is TracePhaseDialect.WEKA_CC
    )


def test_free_inference_wins_over_weka_fields() -> None:
    attrs = {"finish_reason": "stop", "stop": "tool_use"}
    assert detect_phase_dialect(attrs) is TracePhaseDialect.FREE_INFERENCE
    assert infer_kv_session_phase(attrs) == "paused"


def test_infer_free_inference_phases() -> None:
    assert infer_kv_session_phase({"finish_reason": "tool_calls"}) == "hot"
    assert infer_kv_session_phase({"finish_reason": "stop"}) == "paused"
    assert (
        infer_kv_session_phase(
            {"finish_reason": "tool_calls", "tool_names": ["AskUserQuestion"]}
        )
        == "paused"
    )


def test_infer_weka_cc_phases() -> None:
    assert infer_kv_session_phase({"stop": "tool_use"}) == "hot"
    assert infer_kv_session_phase({"stop": "end_turn"}) == "paused"
    assert infer_kv_session_phase({"stop": ""}) == "paused"
    assert (
        infer_kv_session_phase({"output_types": ["text", "thinking", "tool_use"]})
        == "hot"
    )


def test_unknown_attrs_are_paused() -> None:
    assert infer_kv_session_phase({}) == "paused"
    assert detect_phase_dialect({}) is TracePhaseDialect.UNKNOWN


def test_phase_attrs_from_weka_request() -> None:
    req = WekaNormalRequest.model_validate(
        {
            "t": 0.0,
            "type": "n",
            "model": "claude-opus",
            "in": 64,
            "out": 8,
            "hash_ids": [1],
            "stop": "tool_use",
            "input_types": ["tool_result"],
            "output_types": ["tool_use"],
        }
    )
    attrs = phase_attrs_from_request(req)
    assert attrs["stop"] == "tool_use"
    assert attrs["output_types"] == ["tool_use"]
    assert infer_kv_session_phase(attrs) == "hot"


def test_phase_attrs_from_free_inference_request() -> None:
    req = WekaNormalRequest.model_validate(
        {
            "t": 0.0,
            "type": "n",
            "model": "mistral",
            "in": 64,
            "out": 8,
            "hash_ids": [1],
            "finish_reason": "tool_calls",
            "tool_names": ["bash"],
        }
    )
    attrs = phase_attrs_from_request(req)
    assert attrs["finish_reason"] == "tool_calls"
    assert infer_kv_session_phase(attrs) == "hot"


def test_hash_id_scope_local_normalized() -> None:
    trace = WekaTrace.model_validate(
        {
            "id": "t1",
            "models": ["m"],
            "block_size": 64,
            "hash_id_scope": "local",
            "requests": [
                {
                    "t": 0.0,
                    "type": "n",
                    "model": "m",
                    "in": 64,
                    "out": 1,
                    "hash_ids": [1],
                    "stop": "end_turn",
                }
            ],
        }
    )
    assert trace.hash_id_scope == "session"


def test_build_phase_aware_kv_params() -> None:
    hot = build_phase_aware_kv_params("gold", "hot", {"kv_store_tiers": []})
    assert hot["kv_eviction_priority"] == 5
    assert hot["kv_exclusive_to_secondary"] is False
    assert "kv_store_tiers" not in hot

    paused = build_phase_aware_kv_params("bronze", "paused")
    assert paused["kv_eviction_priority"] == 0
    assert paused["kv_exclusive_to_secondary"] is True
