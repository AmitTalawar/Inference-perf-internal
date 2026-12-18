# Copyright 2026 The Kubernetes Authors.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
# http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
from enum import Enum
from typing import Any, Dict, List, Literal, Optional, Union

from pydantic import Field, model_validator

from inference_perf.config.common import Distribution, StrictBaseModel


class TraceFormat(Enum):
    AZURE_PUBLIC_DATASET = "AzurePublicDataset"


class BadToolCallHandling(str, Enum):
    """How to handle a tool-call response whose `function.arguments` is not
    valid JSON.

    Some server-side tool-call parsers (e.g. vLLM's `qwen3_xml`) leak parser
    markers into the `arguments` JSON string at decode time. vLLM still
    returns 200 on the response, but on the *next* turn the chat template's
    `json.loads(arguments)` raises and vLLM returns HTTP 400. Replaying the
    bad bytes verbatim therefore halts the session.

    none
        Default. No mitigation. Bytes propagate; vLLM may HTTP-400 on the
        next turn. Use for benchmarking the upstream bug or for strict
        trace fidelity.

    use_recorded
        When the live model returns malformed `arguments` for a tool_call,
        discard the live response and substitute the recorded assistant
        message at this slot. The recorded `tool_call_id` flows naturally
        into the recorded role:tool successor that follows. The next-turn
        request is structurally identical to a healthy replay: same
        message count, same roles, valid JSON in arguments, matching
        tool_call_id pairs. The next-turn live model never sees its own
        malformed output.

        If the recorded message ALSO has malformed tool_calls (the trace
        was captured from a buggy parser too), the current event is
        hard-failed via _fail_and_notify(); EventFailedError cascades to
        downstream events that await this one's output. Parallel DAG
        branches continue.
    """

    NONE = "none"
    USE_RECORDED = "use_recorded"


class TraceConfig(StrictBaseModel):
    file: str = Field(description="Path to the trace file to replay.")
    format: TraceFormat = Field(default=TraceFormat.AZURE_PUBLIC_DATASET, description="Format of the trace file.")


class ConversationReplayConfig(StrictBaseModel):
    """Configuration for conversation replay data generator.

    Generates synthetic multi-turn conversations in-memory from configurable
    distributions. Each conversation has a two-part system prompt (shared prefix
    + dynamic per-conversation suffix) and a sequence of user/assistant turns
    with independently sampled input/output token lengths.
    """

    seed: int = Field(42, description="Random seed for deterministic generation")
    num_conversations: int = Field(200, gt=0, description="Number of conversation blueprints to generate")
    shared_system_prompt_len: int = Field(8359, ge=0, description="Fixed shared system prompt length in tokens")
    dynamic_system_prompt_len: Optional[Distribution] = Field(
        None, description="Per-conversation dynamic system prompt length distribution"
    )
    turns_per_conversation: Optional[Distribution] = Field(None, description="Number of turns per conversation distribution")
    input_tokens_per_turn: Optional[Distribution] = Field(None, description="Input tokens per turn distribution")
    output_tokens_per_turn: Optional[Distribution] = Field(None, description="Output tokens per turn distribution")
    tool_call_latency_sec: Optional[Distribution] = Field(
        None,
        description=(
            "Per-turn tool execution latency distribution in seconds. "
            "When set, each turn sleeps for the sampled duration after model "
            "inference completes and before the next turn begins, simulating "
            "tool call round-trips. The sleep holds the session lock so the "
            "GPU is free to serve other concurrent conversations — correctly "
            "modelling offline agentic workloads. Omit for pure GPU throughput "
            "measurement. Values are in seconds; min/max are whole seconds, "
            "mean/std_dev may be fractional."
        ),
    )
    max_model_len: Optional[int] = Field(None, description="Maximum model context length in tokens")


class SessionReplayConfig(StrictBaseModel):
    """Base configuration for session replay data generators."""

    # Model configuration
    use_static_model: bool = Field(False, description="Use a single static model for all requests")
    static_model_name: str = Field("", description="Static model name (required if use_static_model=True)")
    model_mapping: Optional[Dict[str, str]] = Field(None, description="Map recorded model names to target models")

    # Request configuration
    default_max_tokens: int = Field(1000, gt=0, description="Default max_tokens if not specified in trace")
    override_tool_call_max_tokens: bool = Field(
        True,
        description="Override tool call max_tokens to 4096 instead of using trace recorded length",
    )

    # KV-cache invalidation
    inject_random_session_id: bool = Field(
        False, description="Inject random string into unique segments to invalidate KV-cache between sessions"
    )

    # Session duplication
    duplicate_sessions_target: Optional[int] = Field(
        None,
        gt=0,
        description="Target number of sessions to reach by duplicating existing sessions. If None, no duplication occurs.",
    )

    # Timing
    max_wait_ms: int = Field(
        15000,
        ge=0,
        description="Maximum inter-event wait time in milliseconds. Caps the delay between predecessor completion and event dispatch to avoid reproducing unusually long tool/agent execution times from the original trace.",
    )

    clamp_substituted_output_to_recorded: bool = Field(
        False,
        description=(
            "When True, truncate each live substituted assistant message to the "
            "character length of the recorded slot it replaces. Keeps growing-context "
            "replay from exceeding the compiled prompt size when the live model "
            "emits longer text than the trace slice (for example a reasoning model "
            "filling a large Weka `out` budget). Default False preserves full live "
            "output substitution."
        ),
    )

    # Error handling
    include_errors: bool = Field(True, description="Include spans with error status")
    skip_invalid_files: bool = Field(False, description="Skip invalid trace files instead of failing")

    @model_validator(mode="after")
    def validate_static_model(self) -> "SessionReplayConfig":
        # Validate static model configuration
        if self.use_static_model and not self.static_model_name:
            raise ValueError("static_model_name is required when use_static_model=True")
        if not self.use_static_model and self.static_model_name and not self.model_mapping:
            raise ValueError("Either use_static_model must be True or model_mapping must be provided")
        return self


class OTelTraceReplayConfig(SessionReplayConfig):
    """Configuration for OTel trace replay data generator."""

    trace_directory: Optional[str] = Field(None, description="Directory containing OTel JSON trace files")
    trace_files: Optional[List[str]] = Field(None, description="List of paths to specific OTel JSON trace files")
    hf_dataset_path: Optional[Union[str, Dict[str, Any]]] = Field(
        None,
        description=(
            "HuggingFace dataset path. Can be:\n"
            "  - String: 'username/dataset-name'\n"
            "  - Dict: {'path': 'username/dataset-name', 'revision': 'main', 'split': 'train'}\n"
            "Any extra keys in the dict are passed as kwargs to datasets.load_dataset()."
        ),
    )
    filter: Optional[str] = Field(
        None,
        description=(
            "Lambda expression to filter trace records. Applied uniformly to all data sources.\n"
            "Example: \"lambda x: x['benchmark'] == 'gsm8k'\" or \"lambda x: 'spans' in x and len(x['spans']) > 5\"\n"
            "Security: Filter expressions use eval() and should only contain trusted input."
        ),
    )
    disable_output_substitution: bool = Field(
        False,
        description=(
            "When True, replay each call with its recorded assistant output "
            "(text and tool calls) instead of substituting the live output from "
            "predecessor calls. Dependency timing (waiting for predecessors) is "
            "still enforced. Default False preserves faithful live-output replay."
        ),
    )
    attribute_to_header_map: Optional[Dict[str, str]] = Field(None, description="Map OTel span attributes to HTTP headers")
    attribute_to_label_map: Optional[Dict[str, str]] = Field(
        None, description="Map OTel span attributes to metrics reporting labels"
    )

    # Client-side mitigation for server-side tool-call parser bugs (e.g.
    # vLLM's `qwen3_xml` leaking closing XML markers into the JSON `arguments`
    # string at decode time). The default `none` preserves upstream behavior
    # (the bug reproduces). `use_recorded` substitutes the recorded
    # assistant message at the affected slot. See BadToolCallHandling.
    bad_tool_call_handling: BadToolCallHandling = Field(
        BadToolCallHandling.NONE,
        description=(
            "How to handle tool_calls whose function.arguments is not valid "
            "JSON. none (default): no mitigation, bytes propagate and vLLM "
            "may return HTTP 400 on the next turn. use_recorded: discard "
            "the live response and substitute the recorded assistant "
            "message at the affected slot; the recorded tool_call_id flows "
            "into the recorded role:tool successor unchanged."
        ),
    )

    @model_validator(mode="after")
    def validate_trace_sources(self) -> "OTelTraceReplayConfig":
        # Validate that exactly one of trace_directory, trace_files, or hf_dataset_path is provided
        sources_provided = sum(
            [
                self.trace_directory is not None,
                self.trace_files is not None,
                self.hf_dataset_path is not None,
            ]
        )

        if sources_provided == 0:
            raise ValueError("Either trace_directory, trace_files, or hf_dataset_path must be provided")
        if sources_provided > 1:
            raise ValueError(
                "Cannot specify multiple trace sources; choose one of: trace_directory, trace_files, or hf_dataset_path"
            )
        return self

    @model_validator(mode="after")
    def validate_output_substitution(self) -> "OTelTraceReplayConfig":
        # disable_output_substitution sends recorded assistant outputs verbatim.
        # Random session-ID injection (via inject_random_session_id or session
        # duplication) rewrites 'unique' segments, which runs the substitution
        # pass that also replaces 'output'/'shared' segments with live predecessor
        # output — the exact behavior disable_output_substitution asks to turn off.
        # The two settings contradict, so reject the combination up front rather
        # than silently substituting anyway.
        if self.disable_output_substitution:
            conflicting = []
            if self.inject_random_session_id:
                conflicting.append("inject_random_session_id")
            if self.duplicate_sessions_target is not None:
                conflicting.append("duplicate_sessions_target")
            if conflicting:
                raise ValueError(
                    "disable_output_substitution=True cannot be combined with "
                    f"{' or '.join(conflicting)}: those options trigger random "
                    "session-ID injection, which substitutes live predecessor "
                    "output into output/shared segments — the opposite of replaying "
                    "recorded outputs as-is. Disable "
                    f"{' and '.join(conflicting)} to replay recorded outputs, or "
                    "set disable_output_substitution=False to allow substitution."
                )
        return self


class TierInjectionConfig(StrictBaseModel):
    """Assign an SLA/user tier to each replayed session and emit it as a request
    header, so the serving stack can make tier-aware KV placement decisions.

    Tiers are assigned on the load-generator side (nothing is hardcoded in the
    trace), so proportions can be swept without recompiling the dataset. The
    assignment is sticky per ``sticky_header`` value (e.g. the FreeInference
    ``x-fi-user-id``) so that all sessions of one tenant share a tier, matching
    how real products tier by account rather than per request.
    """

    proportions: Dict[str, float] = Field(
        default_factory=lambda: {"gold": 0.1, "silver": 0.7, "bronze": 0.2},
        description=(
            "Mapping of tier name -> target traffic share. Values are normalized "
            "by their sum, so they need not add to exactly 1.0. Assignment order "
            "follows this mapping's insertion order (the last tier absorbs any "
            "rounding remainder)."
        ),
    )
    header_key: str = Field(
        "x-tier",
        description="HTTP header name carrying the assigned tier to the server.",
    )
    sticky_header: str = Field(
        "x-fi-user-id",
        description=(
            "Session-header key whose value is used as the sticky grouping key "
            "for tier assignment. When a session lacks this header, the session's "
            "source trace id is used as a fallback so assignment stays deterministic."
        ),
    )
    seed: Optional[int] = Field(
        None,
        description=(
            "Seed for deterministic tier assignment. When unset, the load "
            "generator's base_seed is used."
        ),
    )
    transfer_params: Dict[str, Dict[str, Any]] = Field(
        default_factory=dict,
        description=(
            "Optional mapping of tier name -> vLLM `kv_transfer_params` attached "
            "to that tier's requests (merged into the request body). Lets a tier "
            "drive server-side tier-aware KV placement, e.g. "
            "`{'gold': {'kv_eviction_priority': 2}}`. With `phase_aware=True`, "
            "per-request `kv_eviction_priority` / `kv_exclusive_to_secondary` "
            "are derived from session phase and these values are treated as "
            "tier bases (gold=2/silver=1/bronze=0). Empty `kv_load_tiers` / "
            "`kv_store_tiers` are stripped under phase_aware so gold can "
            "mirror to SSD and exclusive-drop when paused. Tiers absent from "
            "this mapping send no kv_transfer_params (default placement)."
        ),
    )
    phase_aware: bool = Field(
        False,
        description=(
            "When True, each request's kv_transfer_params combine the session "
            "tier with a per-call phase inferred from trace finish_reason / "
            "ask-user tools: hot → keep DRAM (exclusive=False, priority "
            "tier_base+3); paused → exclusive-drop eligible (exclusive=True, "
            "priority=tier_base). Requires GraphCall.attributes from a v2+ "
            "compiled store (or a fresh compile)."
        ),
    )

    @model_validator(mode="after")
    def validate_proportions(self) -> "TierInjectionConfig":
        if not self.proportions:
            raise ValueError("tier_injection.proportions must be non-empty")
        for name, share in self.proportions.items():
            if share < 0:
                raise ValueError(f"tier_injection.proportions[{name}] must be >= 0")
        if sum(self.proportions.values()) <= 0:
            raise ValueError("tier_injection.proportions must have a positive sum")
        return self


class WekaTraceReplayConfig(SessionReplayConfig):
    """Configuration for Weka trace replay data generator."""

    tier_injection: Optional[TierInjectionConfig] = Field(
        None,
        description=(
            "Optional SLA/user-tier assignment. When set, each session is tagged "
            "with a tier (sticky per tenant) and the tier is sent to the server as "
            "a request header for tier-aware KV placement experiments."
        ),
    )

    trace_directory: Optional[str] = Field(None, description="Directory containing Weka JSON trace files")
    trace_files: Optional[List[str]] = Field(None, description="List of paths to specific Weka JSON trace files")
    hf_dataset_path: Optional[Union[str, Dict[str, Any]]] = Field(
        None,
        description=(
            "HuggingFace dataset path. Can be:\n"
            "  - String: 'username/dataset-name'\n"
            "  - Dict: {'path': 'username/dataset-name', 'revision': 'main', 'split': 'train'}\n"
            "Any extra keys in the dict are passed as kwargs to datasets.load_dataset()."
        ),
    )
    trace_idle_gap_cap_seconds: float = Field(60.0, description="Cap idle timing gaps between turns in seconds")
    ignore_trace_delays: bool = Field(False, description="Ignore delays/delays from original trace and run back-to-back")
    use_think_time_only: bool = Field(False, description="Only use think_time attribute instead of timestamps")
    default_block_size: int = Field(64, description="Default block size if not specified in trace")
    num_dataset_entries: int = Field(100, description="Max number of dataset traces to load from HuggingFace")
    compile_parallelism_mode: Literal["off", "process"] = Field(
        "off",
        description=(
            "Weka compile-time parallelism mode. "
            "'off' keeps sequential trace materialization; "
            "'process' materializes traces in parallel worker processes."
        ),
    )
    compile_workers: int = Field(
        1,
        ge=1,
        description=(
            "Number of worker processes for compile_parallelism_mode='process'. "
            "Ignored when compile_parallelism_mode='off'."
        ),
    )
    compile_chunk_size: int = Field(
        1,
        ge=1,
        description=(
            "Chunk size for process-pool map scheduling during Weka compile-time "
            "parallel materialization. Ignored when compile_parallelism_mode='off'."
        ),
    )
    compile_inflight_limit: Optional[int] = Field(
        None,
        ge=1,
        description=(
            "Maximum number of traces kept in-flight concurrently during process-based "
            "Weka compile scheduling. When unset, compile_chunk_size is used as a "
            "backward-compatible fallback."
        ),
    )
    compile_timing_jsonl_path: Optional[str] = Field(
        None,
        description=(
            "Optional path to write compile-stage timing events as JSONL. "
            "When unset, compile timing events are not persisted."
        ),
    )
    compiled_store_path: Optional[str] = Field(
        None,
        description=(
            "Directory for the Weka compiled-session cache. When set, ReplayGraphs "
            "(including __dupseed duplicates) are written through on miss and reused on hit. "
            "Write-through is always on when this path is set. "
            "Raw trace sources remain required in config and are used on cache miss/fill."
        ),
    )
    min_events: Optional[int] = Field(
        None,
        ge=1,
        description=(
            "Minimum number of LLM-call events (compiled ReplayGraph events) a session "
            "must have to be selected for replay. Not part of compiled-store identity: "
            "all traces are still written to the store; this is a sample-time filter. "
            "When set, unique raw loading keeps scanning until num_dataset_entries "
            "sessions with at least this many events are available (non-qualifying "
            "traces encountered along the way are still stored), and store sampling / "
            "full-hit checks use only qualifying artifacts."
        ),
    )
    parallelize_sibling_subagents: bool = Field(
        False,
        description=(
            "When True, collapse parent-bracketed sibling subagent waves so their "
            "first turns start together (batched by max_parallel_subagents). "
            "Default False preserves recorded serial timing. Part of compiled-store identity."
        ),
    )
    max_parallel_subagents: int = Field(
        8,
        ge=0,
        description=(
            "Max sibling subagents that start together in one wave batch when "
            "parallelize_sibling_subagents is True. 0 means the whole wave. "
            "Unused (identity records 0) when parallelize_sibling_subagents is False."
        ),
    )
    max_inflight_requests: Optional[int] = Field(
        None,
        ge=1,
        description=(
            "Optional hard ceiling on concurrent live HTTP requests during Weka "
            "session replay. Acquired after predecessor wait, released when the "
            "request finishes. Cross-worker via the multiprocessing manager when "
            "num_workers > 0. When unset, peak in-flight can approach "
            "concurrent_sessions × max_parallel_subagents."
        ),
    )
    synthetic_system_prompt_tokens: int = Field(
        0,
        ge=0,
        description=(
            "If > 0, injects a synthetic system prompt of this many tokens at the "
            "start of every session (and sub-session) by prepending synthetic "
            "block hash IDs to all requests. Rounding is up to the next full block."
        ),
    )
    synthetic_system_prompt_scope: Literal["shared", "per_session"] = Field(
        "shared",
        description=(
            "How synthetic system-prompt block hashes are namespaced. "
            "'shared' (default) uses the same negative hash IDs for every session "
            "(identical prefix text → cross-session prefix-cache hits). "
            "'per_session' offsets hashes by trace/session id so each session gets "
            "a unique prefix (no cross-session sharing of the synthetic prefix; "
            "within a session the prefix is still shared across turns)."
        ),
    )

    @model_validator(mode="after")
    def validate_trace_sources(self) -> "WekaTraceReplayConfig":
        # Validate that exactly one of trace_directory, trace_files, or hf_dataset_path is provided
        sources_provided = sum(
            [
                self.trace_directory is not None,
                self.trace_files is not None,
                self.hf_dataset_path is not None,
            ]
        )

        if sources_provided == 0:
            raise ValueError("Either trace_directory, trace_files, or hf_dataset_path must be provided")
        if sources_provided > 1:
            raise ValueError(
                "Cannot specify multiple trace sources; choose one of: trace_directory, trace_files, or hf_dataset_path"
            )
        return self
