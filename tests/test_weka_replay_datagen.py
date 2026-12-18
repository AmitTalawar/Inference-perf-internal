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

import json
from pathlib import Path
from unittest.mock import MagicMock

from inference_perf.config import APIConfig, APIType, DataConfig, DataGenType
from inference_perf.datagen.weka_trace_replay_datagen import (
    HashIdRandomGenerator,
    WekaTrace,
    WekaTraceReplayDataGenerator,
    RoleSegment,
    ConversationReconstructor,
    longest_common_prefix,
    synthetic_system_prefix_hashes,
    truncate_synth_buf_at_block,
    _IdleGapTimeWarp,
    WekaNormalRequest,
    WekaStreamingRequest,
    WekaSubagentEntry,
    parent_bracketed_subagent_waves,
    parallelize_sibling_subagent_requests,
    _sa_end_seconds,
)


def test_longest_common_prefix() -> None:
    assert longest_common_prefix([1, 2, 3], [1, 2, 4]) == 2
    assert longest_common_prefix([1, 2], [1, 2, 3]) == 2
    assert longest_common_prefix([1], [2]) == 0
    assert longest_common_prefix([], [1]) == 0


def test_synthetic_system_prefix_hashes_shared_identical() -> None:
    a = synthetic_system_prefix_hashes(4, scope="shared", trace_id="sess-a")
    b = synthetic_system_prefix_hashes(4, scope="shared", trace_id="sess-b")
    assert a == [-1, -2, -3, -4]
    assert a == b


def test_synthetic_system_prefix_hashes_per_session_unique_and_stable() -> None:
    a1 = synthetic_system_prefix_hashes(4, scope="per_session", trace_id="sess-a")
    a2 = synthetic_system_prefix_hashes(4, scope="per_session", trace_id="sess-a")
    b = synthetic_system_prefix_hashes(4, scope="per_session", trace_id="sess-b")
    assert a1 == a2
    assert a1 != b
    assert len(a1) == 4
    assert all(h < 0 for h in a1)
    # Contiguous block, no overlap across the two namespaces for this pad size.
    assert set(a1).isdisjoint(b)


def test_apply_synthetic_system_prompts_per_session_bumps_prefill(tmp_path: Path) -> None:
    from inference_perf.config.datagen.replay import WekaTraceReplayConfig

    trace_a = WekaTrace.model_validate(
        {
            "id": "trace-a",
            "models": ["m"],
            "block_size": 64,
            "system_tokens": 0,
            "requests": [
                {"t": 0.0, "type": "n", "model": "m", "in": 128, "out": 8, "hash_ids": [1, 2]},
                {"t": 1.0, "type": "n", "model": "m", "in": 192, "out": 8, "hash_ids": [1, 2, 3]},
            ],
        }
    )
    trace_b = trace_a.model_copy(deep=True)
    trace_b.id = "trace-b"

    data_cfg = DataConfig(type=DataGenType.WekaTraceReplay)
    data_cfg.weka_trace_replay = WekaTraceReplayConfig(
        trace_files=[str(tmp_path / "unused.jsonl")],
        default_block_size=64,
        synthetic_system_prompt_tokens=200,
        synthetic_system_prompt_scope="per_session",
    )
    # Avoid loading real traces; only exercise the inject helper.
    gen = object.__new__(WekaTraceReplayDataGenerator)
    gen.weka_config = data_cfg.weka_trace_replay

    gen._apply_synthetic_system_prompts([trace_a, trace_b])

    # 200 tokens → ceil(200/64)=4 blocks → 256 token pad.
    assert trace_a.requests[0].input_length == 128 + 256
    assert trace_a.requests[1].input_length == 192 + 256
    assert trace_a.system_tokens == 256
    assert trace_a.requests[0].hash_ids[:4] == synthetic_system_prefix_hashes(
        4, scope="per_session", trace_id="trace-a"
    )
    # Same pad on every turn within a session (shared intra-session prefix).
    assert trace_a.requests[0].hash_ids[:4] == trace_a.requests[1].hash_ids[:4]
    # Distinct across sessions.
    assert trace_a.requests[0].hash_ids[:4] != trace_b.requests[0].hash_ids[:4]


def test_truncate_synth_buf_at_block() -> None:
    def dummy_decode(tokens: list[int]) -> str:
        return ",".join(str(t) for t in tokens)

    segments = [
        RoleSegment(role="system", block_start=0, block_count=2, tokens=[10, 11], content="10,11"),
        RoleSegment(role="user", block_start=2, block_count=3, tokens=[20, 21, 22], content="20,21,22"),
    ]

    # Truncate at block 3
    # block 3 lies inside the second segment (since system has blocks 0,1 and user has 2,3,4)
    # Target blocks = 3, so we keep 3 blocks total: system (2) + user (1)
    # The user segment should be truncated to block_count=1, tokens=[20]
    disturbed = truncate_synth_buf_at_block(segments, target_blocks=3, block_size=1, decode_tokens_to_text=dummy_decode)

    assert disturbed == 1  # Index of disturbed segment
    assert len(segments) == 2
    assert segments[0].block_count == 2
    assert segments[1].block_count == 1
    assert segments[1].tokens == [20]
    assert segments[1].content == "20"


def test_hash_id_random_generator() -> None:
    rng1 = HashIdRandomGenerator(base_seed=42)
    rng1.set_trace_id("trace_xyz")
    rng1.reseed_for_hash_id(1001)
    val1_a = rng1.randrange(1000)
    val1_b = rng1.randrange(1000)

    # Re-instantiate with same seed, trace ID and hash ID
    rng2 = HashIdRandomGenerator(base_seed=42)
    rng2.set_trace_id("trace_xyz")
    rng2.reseed_for_hash_id(1001)
    val2_a = rng2.randrange(1000)
    val2_b = rng2.randrange(1000)

    assert val1_a == val2_a
    assert val1_b == val2_b

    # A different seed, trace ID, or hash ID should produce a different result
    rng3 = HashIdRandomGenerator(base_seed=43)
    rng3.set_trace_id("trace_xyz")
    rng3.reseed_for_hash_id(1001)
    val3_a = rng3.randrange(1000)
    assert val3_a != val1_a

    # Session scope: different trace_ids diverge for the same hash_id
    rng_session_a = HashIdRandomGenerator(base_seed=42)
    rng_session_a.set_trace_id("trace_a")
    rng_session_a.reseed_for_hash_id(1001)
    session_a = rng_session_a.randrange(1000)
    rng_session_b = HashIdRandomGenerator(base_seed=42)
    rng_session_b.set_trace_id("trace_b")
    rng_session_b.reseed_for_hash_id(1001)
    session_b = rng_session_b.randrange(1000)
    assert session_a != session_b

    # Global scope (empty trace_id): same hash_id is identical across sessions
    rng_global_a = HashIdRandomGenerator(base_seed=42)
    rng_global_a.set_trace_id("")
    rng_global_a.reseed_for_hash_id(1001)
    global_a = rng_global_a.randrange(1000)
    rng_global_b = HashIdRandomGenerator(base_seed=42)
    rng_global_b.set_trace_id("")
    rng_global_b.reseed_for_hash_id(1001)
    global_b = rng_global_b.randrange(1000)
    assert global_a == global_b


def test_idle_gap_time_warp() -> None:
    # Gap cap = 10s
    warp = _IdleGapTimeWarp(request_starts=[0.0, 5.0, 35.0, 45.0], cap_seconds=10.0)

    # 0.0 maps to 0.0
    assert warp.map(0.0) == 0.0
    # 5.0 maps to 5.0 (since 5.0 - 0.0 = 5.0 <= 10.0)
    assert warp.map(5.0) == 5.0

    # 35.0 has a gap from 5.0 of 30s. Cap is 10s. Excess is 20s.
    # So 35.0 shifts left by 20s to 15.0
    assert warp.map(35.0) == 15.0

    # 45.0 has a gap from 35.0 of 10s (equal to cap). So it shifts left by same 20s to 25.0
    assert warp.map(45.0) == 25.0


def test_conversation_reconstructor() -> None:
    def decode_block_tokens(hash_ids: list[int]) -> list[int]:
        # Simple dummy block decoder: block content is [hash_id]
        return [h for h in hash_ids]

    def sample_partial_tail_tokens(n: int, seed: str) -> list[int]:
        return [99] * n

    def decode_tokens_to_text(tokens: list[int]) -> str:
        return ",".join(str(t) for t in tokens)

    recon = ConversationReconstructor(
        block_size=1,
        decode_block_tokens=decode_block_tokens,
        sample_partial_tail_tokens=sample_partial_tail_tokens,
        decode_tokens_to_text=decode_tokens_to_text,
    )

    # Turn 0: input tokens = 3, hash_ids = [1, 2, 3]
    recon.init_turn_0(
        hash_ids=[1, 2, 3],
        in_tokens=3,
        tool_tokens=0,
        system_tokens=0,
        seed="seed0",
    )

    msgs = recon.snapshot_messages()
    assert len(msgs) == 1
    assert msgs[0]["role"] == "user"
    assert msgs[0]["content"] == "1,2,3"

    # Turn 1: curr_in_tokens = 5, hash_ids = [1, 2, 10, 11, 12], prev_out_tokens = 2
    # LCP of [1, 2, 3] and [1, 2, 10, 11, 12] is [1, 2] (length 2)
    # It will truncate the user segment at block 2, leaving system/user tokens [1, 2]
    # The previous assistant output size is 2. The remaining block capacity is curr_in_tokens - lcp = 3.
    # assistant blocks = min(ceil(2/1), 3) = 2. So assistant blocks = [10, 11].
    # User blocks = remaining = 1. User block = [12].
    recon.advance_turn(
        prev_hash_ids=[1, 2, 3],
        prev_in_tokens=3,
        prev_out_tokens=2,
        curr_hash_ids=[1, 2, 10, 11, 12],
        curr_in_tokens=5,
        seed="seed1",
    )

    msgs = recon.snapshot_messages()
    assert len(msgs) == 3
    assert msgs[0]["role"] == "user"
    assert msgs[0]["content"] == "1,2"
    assert msgs[1]["role"] == "assistant"
    assert msgs[1]["content"] == "10,11"
    assert msgs[2]["role"] == "user"
    assert msgs[2]["content"] == "12"


def test_conversation_reconstructor_turn_can_end_on_assistant() -> None:
    """When the next prompt is previous prompt + previous completion only, the
    reconstructed messages end on assistant. vLLM then requires
    continue_final_message rather than add_generation_prompt.
    """
    recon = ConversationReconstructor(
        block_size=1,
        decode_block_tokens=lambda ids: list(ids),
        sample_partial_tail_tokens=lambda n, seed: list(range(n)),
        decode_tokens_to_text=lambda tokens: ",".join(str(t) for t in tokens),
    )
    recon.init_turn_0(hash_ids=[1, 2, 3], in_tokens=3, tool_tokens=0, system_tokens=0, seed="seed0")
    recon.advance_turn(
        prev_hash_ids=[1, 2, 3],
        prev_in_tokens=3,
        prev_out_tokens=2,
        curr_hash_ids=[1, 2, 10, 11],
        curr_in_tokens=4,
        seed="seed1",
    )
    msgs = recon.snapshot_messages()
    assert msgs[-1]["role"] == "assistant"
    assert [m["role"] for m in msgs] == ["user", "assistant"]


def test_conversation_reconstructor_lcp_zero_can_be_assistant_only() -> None:
    """A full prefix miss (LCP=0) plus prev_out covering every new block
    yields a lone assistant prompt. ChatCompletionAPIData prepends a user stub."""
    recon = ConversationReconstructor(
        block_size=1,
        decode_block_tokens=lambda ids: list(ids),
        sample_partial_tail_tokens=lambda n, seed: list(range(n)),
        decode_tokens_to_text=lambda tokens: ",".join(str(t) for t in tokens),
    )
    recon.init_turn_0(hash_ids=[1, 2, 3], in_tokens=3, tool_tokens=0, system_tokens=0, seed="seed0")
    recon.advance_turn(
        prev_hash_ids=[1, 2, 3],
        prev_in_tokens=3,
        prev_out_tokens=2,
        curr_hash_ids=[10, 11],
        curr_in_tokens=2,
        seed="seed1",
    )
    msgs = recon.snapshot_messages()
    assert [m["role"] for m in msgs] == ["assistant"]
    assert msgs[0]["content"] == "10,11"


def _make_sa(agent_id: str, t: float, duration_ms: int, nested: list[tuple[float, float]]) -> WekaSubagentEntry:
    reqs = [
        WekaNormalRequest.model_validate(
            {"t": nt, "type": "n", "model": "m", "in": 10, "out": 2, "hash_ids": [1, 2], "api_time": api}
        )
        for nt, api in nested
    ]
    return WekaSubagentEntry(
        t=t,
        type="subagent",
        agent_id=agent_id,
        subagent_type="Subagent",
        duration_ms=duration_ms,
        requests=reqs,
    )


def test_parent_bracketed_subagent_waves_splits_on_parent() -> None:
    """Like line 2 of the Weka corpus: two SA waves separated by a parent turn."""
    parent = WekaStreamingRequest.model_validate(
        {"t": 0.0, "type": "s", "model": "m", "in": 10, "out": 2, "hash_ids": [0], "api_time": 1.0}
    )
    mid_parent = WekaStreamingRequest.model_validate(
        {"t": 50.0, "type": "s", "model": "m", "in": 20, "out": 2, "hash_ids": [0, 1], "api_time": 1.0}
    )
    requests = [
        parent,
        _make_sa("a", 1.0, 1000, [(1.0, 0.5)]),
        _make_sa("b", 2.0, 1000, [(2.0, 0.5)]),
        mid_parent,
        _make_sa("c", 51.0, 1000, [(51.0, 0.5)]),
        _make_sa("d", 52.0, 1000, [(52.0, 0.5)]),
        _make_sa("e", 53.0, 1000, [(53.0, 0.5)]),
    ]
    waves = parent_bracketed_subagent_waves(requests)
    assert waves == [[1, 2], [4, 5, 6]]


def test_parallelize_sibling_subagents_collapses_wave_starts() -> None:
    """Three abutting SAs share one start; nested second turns stay after first."""
    requests = [
        WekaStreamingRequest.model_validate(
            {"t": 0.0, "type": "s", "model": "m", "in": 10, "out": 2, "hash_ids": [0], "api_time": 10.0}
        ),
        _make_sa("sa1", 10.0, 5000, [(10.0, 1.0), (12.0, 3.0)]),
        _make_sa("sa2", 15.0, 4000, [(15.0, 1.0), (17.0, 2.0)]),
        _make_sa("sa3", 19.0, 5000, [(19.0, 1.0), (21.0, 3.0)]),
        WekaStreamingRequest.model_validate(
            {"t": 30.0, "type": "s", "model": "m", "in": 20, "out": 2, "hash_ids": [0, 1], "api_time": 1.0}
        ),
    ]
    out = parallelize_sibling_subagent_requests(requests, max_parallel_subagents=8)
    sa1, sa2, sa3 = out[1], out[2], out[3]
    assert isinstance(sa1, WekaSubagentEntry) and isinstance(sa2, WekaSubagentEntry) and isinstance(sa3, WekaSubagentEntry)
    assert sa1.t == sa2.t == sa3.t == 10.0
    assert sa1.requests[0].t == 10.0
    assert sa1.requests[1].t == 12.0  # internal gap preserved
    assert sa2.requests[0].t == 10.0
    assert sa2.requests[1].t == 12.0
    assert _sa_end_seconds(sa1) == 15.0
    assert out[4].t == 30.0  # following parent unchanged


def test_parallelize_sibling_subagents_batches_when_capped() -> None:
    """Wave of 10 with max_parallel=3 -> 4 batches; batch i+1 starts at prior batch end."""
    parent = WekaStreamingRequest.model_validate(
        {"t": 0.0, "type": "s", "model": "m", "in": 10, "out": 2, "hash_ids": [0], "api_time": 1.0}
    )
    sas = []
    t = 1.0
    for i in range(10):
        # 1s duration each, abutting serial
        sas.append(_make_sa(f"sa{i}", t, 1000, [(t, 1.0)]))
        t += 1.0
    requests = [parent, *sas]
    out = parallelize_sibling_subagent_requests(requests, max_parallel_subagents=3)
    starts = [out[i].t for i in range(1, 11)]
    # batch0: idxs 0-2 start at 1.0, end at 2.0
    assert starts[0:3] == [1.0, 1.0, 1.0]
    # batch1 starts at 2.0
    assert starts[3:6] == [2.0, 2.0, 2.0]
    assert starts[6:9] == [3.0, 3.0, 3.0]
    assert starts[9] == 4.0


def test_parallelize_sibling_subagents_noop_when_singleton_waves() -> None:
    requests = [
        WekaStreamingRequest.model_validate(
            {"t": 0.0, "type": "s", "model": "m", "in": 10, "out": 2, "hash_ids": [0], "api_time": 1.0}
        ),
        _make_sa("only", 1.0, 1000, [(1.0, 0.5)]),
        WekaStreamingRequest.model_validate(
            {"t": 5.0, "type": "s", "model": "m", "in": 20, "out": 2, "hash_ids": [0, 1], "api_time": 1.0}
        ),
    ]
    out = parallelize_sibling_subagent_requests(requests, max_parallel_subagents=8)
    assert out[1].t == 1.0


def test_weka_trace_replay_generator_mock(tmp_path: Path) -> None:
    # Create a mock Weka Trace file
    trace_data = {
        "id": "mock_trace_123",
        "models": ["claude-opus-4-8"],
        "block_size": 2,
        "tool_tokens": 0,
        "system_tokens": 0,
        "requests": [
            {
                "t": 0.1,
                "type": "n",
                "model": "claude-opus-4-8",
                "in": 4,
                "out": 2,
                "hash_ids": [10, 20],
                "api_time": 0.5,
            },
            {
                "t": 1.2,
                "type": "n",
                "model": "claude-opus-4-8",
                "in": 8,
                "out": 4,
                "hash_ids": [10, 20, 30, 40],
                "api_time": 0.8,
            },
        ],
    }

    trace_file = tmp_path / "mock_trace.json"
    trace_file.write_text(json.dumps(trace_data))

    # Mock tokenizer
    mock_tokenizer = MagicMock()
    mock_tokenizer.get_tokenizer().encode = lambda x: [9] * len(x)
    mock_tokenizer.get_tokenizer().decode = lambda x: "".join(str(i) for i in x)

    # API config
    api_cfg = APIConfig(type=APIType.Chat, streaming=False)

    # Datagen Config
    data_cfg = DataConfig(type=DataGenType.WekaTraceReplay)
    # Setup weka_trace_replay config mock
    from inference_perf.config.datagen.replay import WekaTraceReplayConfig

    weka_cfg = WekaTraceReplayConfig(
        trace_files=[str(trace_file)],
        default_block_size=2,
    )
    data_cfg.weka_trace_replay = weka_cfg

    # Initialize generator
    gen = WekaTraceReplayDataGenerator(
        api_config=api_cfg,
        config=data_cfg,
        tokenizer=mock_tokenizer,
        num_workers=1,
    )

    assert len(gen.sessions) == 1
    session = gen._get_session(0)
    assert session.source_id == "mock_trace_123"

    # Graph should have 2 events representing the 2 parent turns
    assert len(session.graph.events) == 2
    events = sorted(session.graph.events.values(), key=lambda e: e.t_start_ms)

    assert events[0].call.total_input_tokens == 4
    assert events[0].call.expected_output_tokens == 2

    assert events[1].call.total_input_tokens == 8
    assert events[1].call.expected_output_tokens == 4

    # Predecessor edge check
    assert events[1].predecessor_event_ids == [events[0].event_id]


def test_weka_trace_replay_generator_mock_no_warp(tmp_path: Path) -> None:
    # Create a mock Weka Trace file with a huge gap (100 seconds)
    trace_data = {
        "id": "mock_trace_no_warp",
        "models": ["claude-opus-4-8"],
        "block_size": 2,
        "tool_tokens": 0,
        "system_tokens": 0,
        "requests": [
            {
                "t": 0.1,
                "type": "n",
                "model": "claude-opus-4-8",
                "in": 4,
                "out": 2,
                "hash_ids": [10, 20],
                "api_time": 0.5,
            },
            {
                "t": 100.1,
                "type": "n",
                "model": "claude-opus-4-8",
                "in": 8,
                "out": 4,
                "hash_ids": [10, 20, 30, 40],
                "api_time": 0.8,
            },
        ],
    }

    trace_file = tmp_path / "mock_trace_no_warp.json"
    trace_file.write_text(json.dumps(trace_data))

    # Mock tokenizer
    mock_tokenizer = MagicMock()
    mock_tokenizer.get_tokenizer().encode = lambda x: [9] * len(x)
    mock_tokenizer.get_tokenizer().decode = lambda x: "".join(str(i) for i in x)

    # API config
    api_cfg = APIConfig(type=APIType.Chat, streaming=False)

    # Datagen Config with trace_idle_gap_cap_seconds = 0 (disabled)
    data_cfg = DataConfig(type=DataGenType.WekaTraceReplay)
    from inference_perf.config.datagen.replay import WekaTraceReplayConfig

    weka_cfg = WekaTraceReplayConfig(
        trace_files=[str(trace_file)],
        default_block_size=2,
        trace_idle_gap_cap_seconds=0,
    )
    data_cfg.weka_trace_replay = weka_cfg

    # Initialize generator
    gen = WekaTraceReplayDataGenerator(
        api_config=api_cfg,
        config=data_cfg,
        tokenizer=mock_tokenizer,
        num_workers=1,
    )

    assert len(gen.sessions) == 1
    session = gen._get_session(0)
    events = sorted(session.graph.events.values(), key=lambda e: e.t_start_ms)

    # In raw seconds: t0 = 0.1s (100ms), t1 = 100.1s (100100ms)
    # The gap is exactly 100000ms. Since gap warping is disabled (<= 0),
    # the start times should reflect original timing.
    assert events[0].t_start_ms == 100
    assert events[1].t_start_ms == 100100
    assert events[1].wait_ms == 100100 - events[0].t_end_ms
