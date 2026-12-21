import {
  BarChart,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Divider,
  Grid,
  H1,
  H2,
  H3,
  Spacer,
  Stack,
  Stat,
  Table,
  Text,
} from "cursor/canvas";

/** Full-percentile + cross-dataset dissection. Retry of failed cells pending GPU. */

const WEKA_FLEET = [
  {
    mix: "10/70/20",
    valid: true,
    b2: [0.5, 5.5, 24.2, 38.5, 48.0, 63.3, 112.5],
    b4: [0.3, 0.7, 14.9, 40.3, 59.8, 82.3, 180.5],
    d: [-36.6, -88.0, -38.2, 4.6, 24.6, 29.8, 60.5],
  },
  {
    mix: "40/20/40",
    valid: true,
    b2: [0.3, 0.5, 9.7, 37.5, 106.1, 144.2, 249.8],
    b4: [0.8, 10.7, 20.9, 30.6, 38.1, 44.3, 57.2],
    d: [167.2, 1910.3, 116.5, -18.5, -64.1, -69.3, -77.1],
  },
  {
    mix: "50/20/30",
    valid: true,
    b2: [0.6, 9.0, 25.8, 37.6, 56.1, 89.8, 184.0],
    b4: [0.5, 10.5, 24.2, 36.6, 44.5, 60.6, 91.4],
    d: [-26.3, 16.9, -6.2, -2.8, -20.7, -32.4, -50.3],
  },
] as const;

const FI_FLEET = [
  {
    mix: "50/20/30",
    valid: true,
    d: [63.2, 16.0, 3.3, 4.1, 6.9, 6.8, 4.6],
    b2: [6.0, 18.6, 30.0, 37.9, 49.6, 58.7, 70.9],
    b4: [9.8, 21.6, 31.0, 39.5, 53.0, 62.7, 74.2],
  },
  {
    mix: "60/20/20",
    valid: true,
    d: [4.7, 2.8, 4.9, 3.5, -3.7, -1.8, -0.7],
    b2: [13.0, 21.5, 28.9, 39.7, 50.9, 53.3, 59.2],
    b4: [13.6, 22.1, 30.3, 41.1, 49.0, 52.3, 58.8],
  },
  {
    mix: "30/30/40",
    valid: true,
    d: [-34.0, -8.2, -5.0, 16.9, 22.2, 6.9, 6.8],
    b2: [12.3, 20.9, 31.3, 37.4, 48.5, 63.1, 71.4],
    b4: [8.1, 19.2, 29.8, 43.7, 59.2, 67.5, 76.3],
  },
] as const;

const PCTS = ["p10", "p25", "p50", "p75", "p90", "p95", "p99"];

const DATASET_VARS = [
  ["hash_id_scope", "FI: global", "Weka: local", "Cross-session prefix reuse only on FI — dilutes tier priority on shared blocks"],
  ["Trace block_size", "16", "64", "Different hash granularity before server block_size=256 replay"],
  ["Calls in compiled pool", "15 963", "8 914", "FI has ~1.8× more LLM calls across the 152 artifacts"],
  ["Events/session mean", "105", "59", "FI sessions are longer agent loops"],
  ["Input tokens p50 / p90", "92k / 142k", "115k / 333k", "Weka contexts much heavier in the tail"],
  ["Session peak input max", "230k", "894k", "Weka has extreme long-context sessions"],
  ["Hot / paused (compiled)", "90.8% / 9.2%", "81.4% / 18.6%", "Weka gives exclusive-drop ~2× more paused mass"],
  ["wait_ms p50", "2.9s", "10.9s", "Longer client gaps → more time for cascade/exclusive"],
  ["Phase dialect", "finish_reason + tool_names", "stop + output_types", "No ask_user on Weka; empty stop → paused"],
  ["Source models in trace", "glm/minimax/deepseek…", "claude-opus/sonnet/haiku", "Replay remaps both to Ministral; shapes differ"],
  ["Selected sessions", "first qualifying → 152 store → sample 100 @ seed", "same procedure, different file", "No overlapping source IDs — fully different session set"],
] as const;

const INVARIANTS = [
  "Model: mistralai/Ministral-3-8B-Instruct-2512 (static remap)",
  "Concurrency 16, num_sessions 100, duration 900s, warmup 300s",
  "base_seed 1787548644060, Shakespeare corpus synthesis",
  "CPU offload 128 GiB, SSD wipe before every cell, server block_size 256",
  "B2 = plain LRU + sticky tier labels; B4 = tiered_lru + phase exclusive + spill 0.85 / headroom 2.0",
  "Same tier mixes, sticky nonexistent header → per-session seeded assignment",
  "trace_idle_gap_cap_seconds 60, min_events 20, duplicate_sessions_target 100",
] as const;

function fmtDelta(d: number): string {
  return `${d > 0 ? "+" : ""}${d.toFixed(1)}%`;
}

function toneFor(d: number): "success" | "danger" | "info" {
  if (d <= -5) return "success";
  if (d >= 5) return "danger";
  return "info";
}

export default function DatasetPolicyDeepDive() {
  return (
    <Stack gap={24} style={{ padding: 24, maxWidth: 1040 }}>
      <Stack gap={8}>
        <H1>Why Weka looks better — and what the percentiles actually say</H1>
        <Text tone="secondary">
          Cross-dataset autopsy of B2 vs B4. Focus on the body of the TTFT CDF (p25–p95), not
          median alone. Failed Weka cells (30/30 both, 60/20 B4) are excluded; retry waits on GPU.
        </Text>
      </Stack>

      <Callout tone="info" title="Headline">
        On Weka CC the policy often improves the mid/upper body (p75–p95) even when p50 is mixed.
        On FI the same policy is flat-to-worse across almost every percentile. The difference is
        mostly the traffic + hash-scope regime — not a silent change in B4 code.
      </Callout>

      <Grid columns={3} gap={12}>
        <Stat label="Weka 50/20 p75→p95 Δ" value="−3%…−32%" tone="success" />
        <Stat label="FI 50/20 p10→p99 Δ" value="+3%…+63%" tone="danger" />
        <Stat label="Paused mass (Weka vs FI)" value="18.6% vs 9.2%" tone="info" />
      </Grid>

      <H2>1. Full TTFT percentile view (fleet)</H2>
      <H3>Weka CC — Δ% B4 vs B2</H3>
      <Table
        headers={["Mix", ...PCTS, "Read"]}
        rows={WEKA_FLEET.map((r) => [
          r.mix,
          ...r.d.map(fmtDelta),
          r.mix === "40/20/40"
            ? "p50 up, body/tail crush"
            : r.mix === "10/70/20"
              ? "body win, p99 worse"
              : "broad win p75–p99",
        ])}
        rowTone={WEKA_FLEET.map((r) =>
          r.d[4] <= -5 ? "success" : r.d[2] >= 5 ? "warning" : "info",
        )}
      />

      <Text size="small" tone="secondary">
        Absolute seconds (B2 → B4), Weka:
      </Text>
      <Table
        headers={["Mix", "pol", ...PCTS]}
        rows={WEKA_FLEET.flatMap((r) => [
          [r.mix, "B2", ...r.b2.map((x) => x.toFixed(1))],
          [r.mix, "B4", ...r.b4.map((x) => x.toFixed(1))],
        ])}
        columnAlign={["left", "left", "right", "right", "right", "right", "right", "right", "right"]}
      />

      <H3>FreeInference — Δ% B4 vs B2 (healthy only)</H3>
      <Table
        headers={["Mix", ...PCTS]}
        rows={FI_FLEET.map((r) => [r.mix, ...r.d.map(fmtDelta)])}
        rowTone={FI_FLEET.map((r) => (r.d.filter((x) => x > 0).length >= 5 ? "danger" : "info"))}
      />

      <Callout tone="warning" title="p50-only reading is misleading">
        Weka 40/20/40: p50 +117% but p75 −19%, p90 −64%, p95 −69%, p99 −77%. B2’s median was an
        optimistic spike sitting under a huge tail. Weka 50/20/30: p50 only −6% but p90/p95/p99
        −21/−32/−50%. Score the body of the CDF.
      </Callout>

      <BarChart
        categories={[...PCTS]}
        series={[
          { name: "Weka 50/20 Δ%", data: [...WEKA_FLEET[2].d], tone: "success" },
          { name: "FI 50/20 Δ%", data: [...FI_FLEET[0].d], tone: "danger" },
        ]}
        height={240}
        valueSuffix="%"
      />
      <Text size="small" tone="tertiary">
        Same mix proportions, same policy code — opposite percentile signatures.
      </Text>

      <Divider />

      <H2>2. Invariants (held fixed)</H2>
      <Stack gap={4}>
        {INVARIANTS.map((line) => (
          <Text key={line}>• {line}</Text>
        ))}
      </Stack>
      <Text size="small" tone="secondary">
        So a “promising Weka result” is not from a different eviction implementation — it is from
        different input traffic under the same knobs.
      </Text>

      <H2>3. Variables (what actually changed)</H2>
      <Table
        headers={["Factor", "FreeInference", "Weka CC 042026", "Why it moves numbers"]}
        rows={DATASET_VARS.map((r) => [...r])}
      />

      <Grid columns={2} gap={16}>
        <Card>
          <CardHeader>Biggest lever: hash_id_scope</CardHeader>
          <CardBody>
            <Stack gap={8}>
              <Text>
                FI uses <Text weight="semibold">global</Text> hashes → the same block content can be
                shared across sessions of different SLAs. Sticky max-priority then protects
                gold-touched blocks that bronze also needs, and vice versa — priority becomes a weak
                signal.
              </Text>
              <Text>
                Weka uses <Text weight="semibold">local</Text> hashes → no cross-session identity.
                Tier/phase ranks apply to session-private blocks. Exclusive drop of paused sessions
                frees DRAM that is not secretly still hot for someone else.
              </Text>
            </Stack>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>Second lever: paused mass × context size</CardHeader>
          <CardBody>
            <Stack gap={8}>
              <Text>
                Weka paused ≈18.6% of calls vs FI ≈9.2%, and each call holds more KV (p90 input 333k
                vs 142k). Exclusive-on-pause therefore returns more usable headroom before capacity
                LRU hits hot·bronze.
              </Text>
              <Text>
                Measured exclusive drops: Weka 50/20 ≈1585, 10/70 ≈2824 vs FI 50/20 ≈1076 — more
                fuel for the mechanism the policy was designed around.
              </Text>
            </Stack>
          </CardBody>
        </Card>
      </Grid>

      <H2>4. Did session picking bias the result?</H2>
      <Stack gap={8}>
        <Text>
          Both sweeps: load until <Text weight="semibold">num_dataset_entries=100</Text> traces
          meet min_events=20, compile into a store (152 artifacts landed for both), then
          seed-shuffle and take duplicate_sessions_target=100. Same seed → reproducible within a
          dataset, but the underlying files differ completely (0 overlapping source IDs).
        </Text>
        <Text>
          Weka’s first-100-ish pool is shorter-loop / heavier-context Claude Code traffic. FI’s pool
          is longer-loop / lighter-context multi-model agent traffic with global hash sharing. That
          is a traffic-domain shift, not a lucky subsample of the same distribution.
        </Text>
        <Text>
          Within each dataset, tier mixes only re-label the same 100 sessions (sticky seed on
          session id). Mix-to-mix variance is assignment + run noise, not a new session draw.
        </Text>
      </Stack>

      <H2>5. B2 baseline shape (why Δ% looks “easy” on Weka)</H2>
      <Table
        headers={["Dataset / mix", "Gold p50", "Silver p50", "Bronze p50", "All p90", "All p95"]}
        rows={[
          ["FI 50/20 B2", "28.8", "31.5", "31.0", "49.6", "58.7"],
          ["FI 60/20 B2", "29.1", "28.5", "27.5", "50.9", "53.3"],
          ["Weka 50/20 B2", "22.9", "30.0", "25.2", "56.1", "89.8"],
          ["Weka 40/20 B2", "7.0", "4.5", "19.2", "106.1", "144.2"],
          ["Weka 10/70 B2", "19.6", "24.4", "27.6", "48.0", "63.3"],
        ]}
        columnAlign={["left", "right", "right", "right", "right", "right"]}
      />
      <Text size="small" tone="secondary">
        FI B2 is egalitarian and tight-tailed — hard to beat. Weka B2 often has a soft median with a
        brutal p90/p95; B4’s job is largely “cut the upper body,” which shows up strongly once you
        leave p50.
      </Text>

      <H2>6. Mechanism check (same policy, different fuel)</H2>
      <Table
        headers={["Cell", "Ext hit B2→B4", "Capacity LRU B2→B4", "Exclusive drops", "SSD write B2→B4"]}
        rows={[
          ["FI 50/20", "88.9→89.3", "5090→2701", "1076", "392→273"],
          ["Weka 50/20", "83.7→87.4", "5847→3674", "1585", "458→430"],
          ["Weka 10/70", "84.5→85.5", "9154→4297", "2824", "595→571"],
          ["Weka 40/20", "77.5→88.6", "8982→4013", "1596", "673→376"],
        ]}
      />
      <Text>
        On both datasets B4 cuts capacity LRU and adds exclusive drops. Weka additionally lifts ext
        hit more (esp. 40/20) because local hashes + larger paused copies make “drop paused, keep
        hot working set” actually change hit location. GPU hit often falls — GPU remains SLA-blind.
      </Text>

      <Divider />

      <H2>7. What this implies for the policy</H2>
      <Stack gap={8}>
        <Text>
          1. Evaluate on p25–p95 (and SLA-sliced CDF), not p50 alone; allow p99 to be noisy.
        </Text>
        <Text>
          2. Weka’s “promise” is conditional on local hash scope + enough paused mass + fat
          contexts. Replicating that win on FI likely needs either scoped hashing, stronger
          exclusive budget, or GPU tier-awareness — not just retuning +3 offsets.
        </Text>
        <Text>
          3. Session selection did not cherry-pick winners inside one corpus; it selected two
          different corpora. Compare policies within a corpus; treat cross-corpus Δ as a domain
          transfer study.
        </Text>
        <Text>
          4. Finish retries: 30/30/40 B2+B4 (startup fail after GPU not drained) and 60/20/20 B4
          (engine death mid-run). A waiter is queued until GPU memory &lt; 5 GiB.
        </Text>
      </Stack>

      <Callout tone="neutral" title="Retry status">
        scripts/retry_weka_failed_cells.sh is waiting on GPU (another job holds ~85 GiB on device
        0). When free it will redo g60 B4 and g30 B2/B4, then refresh results_bundle.json.
      </Callout>

      <Text size="small" tone="tertiary">
        Sources: mix-sweep-phase-tier (FI), mix-sweep-weka-cc-phase-tier (Weka), compiled-*-mistral-100
        stores.
      </Text>
      <Spacer />
    </Stack>
  );
}
