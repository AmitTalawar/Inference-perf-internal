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
  Row,
  Spacer,
  Stack,
  Stat,
  Table,
  Text,
} from "cursor/canvas";

/** Healthy mixes only (g10 B4 crash / g40 incomplete excluded). */
const MIXES = [
  {
    id: "g50",
    label: "50/20/30",
    delta: { all: 3.3, gold: -4.5, silver: 26.3, bronze: 13.3 },
    gpu: { b2: 20.3, b4: 15.3 },
    lruHotBronzeShare: 1674 / 2701,
    excl: 1076,
    lru: 2701,
  },
  {
    id: "g60",
    label: "60/20/20",
    delta: { all: 4.9, gold: -5.1, silver: 18.8, bronze: 40.8 },
    gpu: { b2: 16.0, b4: 15.0 },
    lruHotBronzeShare: 1600 / 2594,
    excl: 1052,
    lru: 2594,
  },
  {
    id: "g30",
    label: "30/30/40",
    delta: { all: -5.0, gold: -7.0, silver: -9.2, bronze: 15.0 },
    gpu: { b2: 15.7, b4: 15.4 },
    lruHotBronzeShare: 2067 / 2919,
    excl: 979,
    lru: 2919,
  },
] as const;

const PRIORITY_ORDER = [
  "paused·bronze",
  "paused·silver",
  "paused·gold",
  "hot·bronze",
  "hot·silver",
  "hot·gold",
];

export default function PolicyGapVsBaseline() {
  const labels = MIXES.map((m) => m.label);

  return (
    <Stack gap={24} style={{ padding: 24, maxWidth: 960 }}>
      <Stack gap={8}>
        <H1>Why B4 lags B2 — and what to change</H1>
        <Text tone="secondary">
          Healthy cells only: 50/20/30, 60/20/20, 30/30/40. Source: mix-sweep-phase-tier
          concurrency=16. Δ = B4 TTFT p50 vs B2 (negative = B4 faster).
        </Text>
      </Stack>

      <Callout tone="warning" title="Not a uniform regression">
        Gold is slightly better. Silver/bronze pay a larger tax. Fleet looks “behind”
        because that tax outweighs the gold win on gold-heavy mixes — not because
        every SLA got worse.
      </Callout>

      <Grid columns={3} gap={12}>
        <Stat label="Gold TTFT p50 (avg Δ)" value="−5.5%" tone="success" />
        <Stat label="Silver TTFT p50 (range)" value="+19…+26%" tone="danger" />
        <Stat label="Bronze TTFT p50 (range)" value="+13…+41%" tone="danger" />
      </Grid>

      <H2>Win / tax by mix</H2>
      <Text size="small" tone="secondary">
        TTFT p50 Δ% — lower (more negative) is better for B4.
      </Text>
      <BarChart
        categories={[...labels]}
        series={[
          { name: "Gold Δ%", data: MIXES.map((m) => m.delta.gold), tone: "success" },
          { name: "Silver Δ%", data: MIXES.map((m) => m.delta.silver), tone: "warning" },
          { name: "Bronze Δ%", data: MIXES.map((m) => m.delta.bronze), tone: "danger" },
          { name: "Fleet Δ%", data: MIXES.map((m) => m.delta.all), tone: "info" },
        ]}
        height={260}
        valueSuffix="%"
      />

      <Table
        headers={["Mix", "Fleet", "Gold", "Silver", "Bronze", "Hot·bronze of B4 LRU"]}
        rows={MIXES.map((m) => [
          m.label,
          `${m.delta.all > 0 ? "+" : ""}${m.delta.all}%`,
          `${m.delta.gold}%`,
          `${m.delta.silver > 0 ? "+" : ""}${m.delta.silver}%`,
          `+${m.delta.bronze}%`,
          `${(100 * m.lruHotBronzeShare).toFixed(0)}%`,
        ])}
        rowTone={MIXES.map((m) => (m.delta.all > 0 ? "danger" : "success"))}
        columnAlign={["left", "right", "right", "right", "right", "right"]}
      />

      <Divider />

      <H2>What we are actually missing vs baseline</H2>
      <Grid columns={2} gap={16}>
        <Card>
          <CardHeader>1. Hard priority reorders pain — it does not add capacity</CardHeader>
          <CardBody>
            <Stack gap={8}>
              <Text>
                DRAM stays pegged at occupancy 1.0 under both policies. B4 only changes
                who dies first. Capacity LRU still fires thousands of chunks; ~55–70% of
                B4 victims are hot·bronze.
              </Text>
              <Text size="small" tone="secondary">
                Exclusive drops (~1k/run) free paused copies, but the paused pool is only
                ~8% of requests — too small to keep hot traffic off the capacity path.
              </Text>
            </Stack>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>2. Lexicographic ranks over-tax silver</CardHeader>
          <CardBody>
            <Stack gap={8}>
              <Text>
                Order is strict: {PRIORITY_ORDER.join(" → ")}. Once bronze is exhausted,
                hot·silver is next. That matches the +19–26% silver tax on gold-heavy mixes.
              </Text>
              <Text size="small" tone="secondary">
                Plain LRU (B2) is harsher on everyone by recency, but fairer across SLAs —
                silver does not systematically lose.
              </Text>
            </Stack>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>3. GPU prefix cache is still SLA-blind</CardHeader>
          <CardBody>
            <Stack gap={8}>
              <Text>
                Metrics note: GPU is plain LRU with no phase/tier labels. B4 even loses
                GPU hit rate (e.g. 20.3% → 15.3% on 50/20/30). Gold’s small TTFT win is
                almost entirely from CPU/SSD reordering — the hottest tier is untouched.
              </Text>
              <BarChart
                categories={[...labels]}
                series={[
                  { name: "B2 GPU hit %", data: MIXES.map((m) => m.gpu.b2), tone: "neutral" },
                  { name: "B4 GPU hit %", data: MIXES.map((m) => m.gpu.b4), tone: "info" },
                ]}
                height={180}
                valueSuffix="%"
              />
            </Stack>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>4. Aggregate hit rate barely moves</CardHeader>
          <CardBody>
            <Stack gap={8}>
              <Text>
                Ext hit stays ~88–89% on both sides. We are not inventing more hits — we
                are reallocating misses toward lower ranks. Fleet TTFT only improves when
                that reallocation is mild (30/30/40).
              </Text>
              <Text size="small" tone="secondary">
                Shared-block sticky max priority also means bronze-unique working sets get
                hit hardest, while blocks touched by gold stay protected.
              </Text>
            </Stack>
          </CardBody>
        </Card>
      </Grid>

      <Divider />

      <H2>Highest-leverage policy changes</H2>
      <Table
        headers={["#", "Change", "Why", "Expected effect"]}
        rows={[
          [
            "1",
            "Soft / capped tax instead of hard class drain",
            "Strict (prio, recency) empties hot·bronze then eats silver",
            "Keep gold win; shrink silver/bronze Δ toward ≤+5%",
          ],
          [
            "2",
            "Tier-aware GPU prefix cache",
            "GPU is SLA-blind today; B4 GPU hit fell",
            "Gold/silver TTFT without relying only on CPU victims",
          ],
          [
            "3",
            "Protect active working-set blocks",
            "Capacity LRU can drop mid-session tips of low ranks",
            "Less recompute on bronze/silver hot turns",
          ],
          [
            "4",
            "Stronger pause→exclusive drop (more budget)",
            "Paused ≈8% of reqs; occupancy still 1.0",
            "More free DRAM before capacity LRU hits hot·bronze",
          ],
          [
            "5",
            "CPU reservation floors by SLA",
            "Priority alone cannot guarantee silver headroom",
            "Hard cap on how much silver/bronze can regress",
          ],
          [
            "6",
            "Optimize under constraint",
            "Current objective silently = maximize gold",
            "Gold p90 ↓ s.t. silver/bronze p50 ≤ B2+ε",
          ],
        ]}
        columnAlign={["right", "left", "left", "left"]}
      />

      <H3>Suggested next experiment knobs</H3>
      <Stack gap={6}>
        <Text>
          A. Collapse hot ranks: treat all hot tiers equal, phase-only (paused before hot) —
          isolates whether tier strictness is the silver tax.
        </Text>
        <Text>
          B. Keep phase+tier but add silver floor (never evict hot·silver while
          hot·bronze remains above a byte budget).
        </Text>
        <Text>
          C. Raise exclusive drop headroom / lower spill threshold; measure occupancy mean
          and hot·bronze LRU share.
        </Text>
        <Text>
          D. Prototype GPU eviction priority with the same 0..5 ranks on one mix (50/20/30).
        </Text>
      </Stack>

      <Callout tone="info" title="Invalid / incomplete cells">
        Ignore g10 B4 (server died, 100 fails) and g40 (B4 client incomplete). Re-run those
        before claiming silver-heavy behavior.
      </Callout>

      <Text size="small" tone="tertiary">
        Companion to phase-tier mix sweep canvas. Policy: priority = tier_base + 3 if hot;
        exclusive only when paused; gold always mirrors SSD.
      </Text>
      <Spacer />
    </Stack>
  );
}
