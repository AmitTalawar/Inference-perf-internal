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
  Select,
  Spacer,
  Stack,
  Stat,
  Table,
  Text,
  useState,
} from "cursor/canvas";

/** Weka CC 042026 mix-sweep @ concurrency 16. Δ = B4 vs B2 (negative = B4 faster). */
const ROWS = {
  "g10_s70_b20": {
    label: "10/70/20",
    b2: {
      valid: true, fails: 1, n: 168, rps: 0.284,
      ttft: { p10: 2.5, p25: 11.2, p50: 24.18, p75: 35.0, p90: 48.01, p95: 62.0, p99: 112.5 },
      gpu: 14.5, ext: 84.5, ssd_gb: 594.5, ssd_share: 34.4, occ: 1.0, lru: 9154, excl: 0,
      sla: {
        gold: { n: 23, ttft_p50: 19.64, ttft_p90: 34.17, lat_p50: 29.66 },
        silver: { n: 98, ttft_p50: 24.38, ttft_p90: 49.01, lat_p50: 36.44 },
        bronze: { n: 47, ttft_p50: 27.55, ttft_p90: 54.56, lat_p50: 41.35 },
      },
    },
    b4: {
      valid: true, fails: 1, n: 170, rps: 0.292,
      ttft: { p10: 1.5, p25: 5.0, p50: 14.94, p75: 35.0, p90: 59.8, p95: 90.0, p99: 180.54 },
      gpu: 17.0, ext: 85.5, ssd_gb: 570.7, ssd_share: 35.7, occ: 1.0, lru: 4297, excl: 2824,
      lru_by: { "0": 575, "1": 1064, "2": 405, "3": 1170, "4": 1083 },
      excl_by: { "0": 842, "1": 1970, "2": 12 },
      phase: { hot: 242, paused: 38 },
      sla: {
        gold: { n: 28, ttft_p50: 1.99, ttft_p90: 44.34, lat_p50: 19.15 },
        silver: { n: 95, ttft_p50: 15.07, ttft_p90: 55.37, lat_p50: 34.63 },
        bronze: { n: 47, ttft_p50: 23.92, ttft_p90: 68.62, lat_p50: 44.31 },
      },
    },
  },
  "g40_s20_b40": {
    label: "40/20/40",
    b2: {
      valid: true, fails: 1, n: 147, rps: 0.248,
      ttft: { p50: 9.68, p90: 106.1, p99: 249.77 },
      gpu: 20.9, ext: 77.5, ssd_gb: 672.8, ssd_share: 33.8, occ: 1.0, lru: 8982, excl: 0,
      sla: {
        gold: { n: 46, ttft_p50: 7.01, ttft_p90: 62.8, lat_p50: 19.83 },
        silver: { n: 50, ttft_p50: 4.53, ttft_p90: 94.05, lat_p50: 22.01 },
        bronze: { n: 51, ttft_p50: 19.2, ttft_p90: 143.02, lat_p50: 34.03 },
      },
    },
    b4: {
      valid: true, fails: 1, n: 178, rps: 0.301,
      ttft: { p50: 20.95, p90: 38.07, p99: 57.21 },
      gpu: 4.8, ext: 88.6, ssd_gb: 375.7, ssd_share: 32.5, occ: 1.0, lru: 4013, excl: 1596,
      lru_by: { "0": 1486, "1": 16, "2": 192, "3": 1685, "4": 634 },
      excl_by: { "0": 1238, "1": 3, "2": 355 },
      phase: { hot: 243, paused: 40 },
      sla: {
        gold: { n: 54, ttft_p50: 12.02, ttft_p90: 27.24, lat_p50: 27.54 },
        silver: { n: 62, ttft_p50: 17.25, ttft_p90: 37.17, lat_p50: 33.62 },
        bronze: { n: 62, ttft_p50: 28.04, ttft_p90: 45.43, lat_p50: 38.93 },
      },
    },
  },
  "g50_s20_b30": {
    label: "50/20/30",
    b2: {
      valid: true, fails: 1, n: 146, rps: 0.247,
      ttft: { p50: 25.85, p90: 56.05, p99: 184.0 },
      gpu: 10.3, ext: 83.7, ssd_gb: 457.7, ssd_share: 36.9, occ: 1.0, lru: 5847, excl: 0,
      sla: {
        gold: { n: 66, ttft_p50: 22.93, ttft_p90: 49.51, lat_p50: 38.54 },
        silver: { n: 32, ttft_p50: 29.99, ttft_p90: 57.22, lat_p50: 41.53 },
        bronze: { n: 48, ttft_p50: 25.18, ttft_p90: 58.29, lat_p50: 38.32 },
      },
    },
    b4: {
      valid: true, fails: 1, n: 168, rps: 0.281,
      ttft: { p50: 24.24, p90: 44.45, p99: 91.45 },
      gpu: 7.9, ext: 87.4, ssd_gb: 430.1, ssd_share: 34.2, occ: 1.0, lru: 3674, excl: 1585,
      lru_by: { "0": 432, "1": 306, "2": 129, "3": 2222, "4": 99, "5": 486 },
      excl_by: { "0": 816, "1": 501, "2": 268 },
      phase: { hot: 238, paused: 40 },
      sla: {
        gold: { n: 80, ttft_p50: 15.3, ttft_p90: 37.5, lat_p50: 31.33 },
        silver: { n: 38, ttft_p50: 27.57, ttft_p90: 55.8, lat_p50: 39.13 },
        bronze: { n: 50, ttft_p50: 32.11, ttft_p90: 60.18, lat_p50: 44.78 },
      },
    },
  },
  "g60_s20_b20": {
    label: "60/20/20",
    b2: {
      valid: true, fails: 0, n: 124, rps: 0.208,
      ttft: { p50: 12.88, p90: 83.09, p99: 220.82 },
      gpu: 24.6, ext: 62.6, ssd_gb: 787.4, ssd_share: 35.0, occ: 1.0, lru: 11517, excl: 0,
      sla: {
        gold: { n: 81, ttft_p50: 18.52, ttft_p90: 85.11, lat_p50: 30.91 },
        silver: { n: 2, ttft_p50: 129.87, ttft_p90: 207.67, lat_p50: 134.97 },
        bronze: { n: 41, ttft_p50: 2.72, ttft_p90: 52.05, lat_p50: 22.91 },
      },
    },
    b4: {
      valid: false, fails: 98, n: 34, rps: 0.181,
      ttft: { p50: 13.28, p90: 53.62, p99: 60.14 },
      gpu: 2.8, ext: 81.9, ssd_gb: 212.4, ssd_share: 26.2, occ: 1.0, lru: 1234, excl: 1189,
      lru_by: { "0": 746, "1": 56, "2": 146, "3": 270, "5": 16 },
      excl_by: { "0": 648, "1": 375, "2": 166 },
      phase: { hot: 114, paused: 18 },
      sla: {
        gold: { n: 24, ttft_p50: 10.44, ttft_p90: 48.71, lat_p50: 20.54 },
        silver: { n: 2, ttft_p50: 40.76, ttft_p90: 54.26, lat_p50: 45.66 },
        bronze: { n: 8, ttft_p50: 39.86, ttft_p90: 56.34, lat_p50: 55.47 },
      },
    },
  },
} as const;

const MIX_ORDER = ["g10_s70_b20", "g40_s20_b40", "g50_s20_b30", "g60_s20_b20"] as const;
const PRIO = ["paused·bronze", "paused·silver", "paused·gold", "hot·bronze", "hot·silver", "hot·gold"];

function pct(a: number, b: number): string {
  if (!b) return "—";
  const d = ((a - b) / b) * 100;
  return `${d > 0 ? "+" : ""}${d.toFixed(1)}%`;
}

function toneDelta(d: number): "success" | "danger" | "info" {
  if (d <= -5) return "success";
  if (d >= 5) return "danger";
  return "info";
}

export default function WekaCcMixSweep() {
  const [mix, setMix] = useState<string>("g50_s20_b30");
  const row = ROWS[mix as keyof typeof ROWS];
  const b2 = row.b2;
  const b4 = row.b4;
  const deltaP50 = ((b4.ttft.p50 - b2.ttft.p50) / b2.ttft.p50) * 100;
  const deltaP90 = ((b4.ttft.p90 - b2.ttft.p90) / b2.ttft.p90) * 100;

  const fleetCats = MIX_ORDER.map((m) => ROWS[m].label);
  const fleetB2 = MIX_ORDER.map((m) => ROWS[m].b2.ttft.p50);
  const fleetB4 = MIX_ORDER.map((m) => (ROWS[m].b4.valid ? ROWS[m].b4.ttft.p50 : 0));

  const overviewRows = MIX_ORDER.map((m) => {
    const a = ROWS[m].b2;
    const b = ROWS[m].b4;
    return {
      Mix: ROWS[m].label,
      "B2 p50": a.ttft.p50,
      "B4 p50": b.valid ? b.ttft.p50 : "INVALID",
      "Δ p50": b.valid ? pct(b.ttft.p50, a.ttft.p50) : "server died mid-run",
      "B2 p90": a.ttft.p90,
      "B4 p90": b.valid ? b.ttft.p90 : "—",
      "Δ p90": b.valid ? pct(b.ttft.p90, a.ttft.p90) : "—",
      "B4 fails": b.fails,
      tone: (!b.valid ? "danger" : toneDelta(((b.ttft.p50 - a.ttft.p50) / a.ttft.p50) * 100)) as
        | "success"
        | "danger"
        | "info",
    };
  });

  const slaRows = (["gold", "silver", "bronze"] as const).map((t) => {
    const a = b2.sla[t];
    const b = b4.sla[t];
    const d = ((b.ttft_p50 - a.ttft_p50) / a.ttft_p50) * 100;
    return {
      Tier: t,
      "B2 p50": a.ttft_p50,
      "B4 p50": b.ttft_p50,
      "Δ p50": pct(b.ttft_p50, a.ttft_p50),
      "B2 p90": a.ttft_p90,
      "B4 p90": b.ttft_p90,
      "Δ p90": pct(b.ttft_p90, a.ttft_p90),
      "B2 n": a.n,
      "B4 n": b.n,
      tone: (!b4.valid ? "danger" : toneDelta(d)) as "success" | "danger" | "info",
    };
  });

  const lruKeys = Object.keys(b4.lru_by || {}).sort((a, b) => Number(a) - Number(b));
  const exclKeys = Object.keys(b4.excl_by || {}).sort((a, b) => Number(a) - Number(b));

  return (
    <Stack gap={24} style={{ padding: 24, maxWidth: 980 }}>
      <Stack gap={8}>
        <H1>Weka CC mix sweep — B2 vs B4</H1>
        <Text tone="secondary">
          SemiAnalysis cc-traces-weka-042026 · concurrency 16 · duration 900s / warmup 300s ·
          Ministral-3-8B. Phase dialect: stop/output_types (tool_use→hot).
        </Text>
      </Stack>

      <Callout tone="warning" title="8/10 cells usable">
        Missing: 30/30/40 B2+B4 (engine core init failed at startup — both policies). Invalid for
        latency: 60/20/20 B4 (98 session fails, server died mid-run, n=34). Trust 10/70, 40/20, 50/20.
      </Callout>

      <Grid columns={4} gap={12}>
        <Stat label="Healthy paired mixes" value="3 / 5" tone="info" />
        <Stat
          label={b4.valid ? "Selected · B4 valid" : "Selected · B4 INVALID"}
          value={row.label}
          tone={b4.valid ? "success" : "danger"}
        />
        <Stat
          label="Fleet TTFT p50 Δ"
          value={b4.valid ? pct(b4.ttft.p50, b2.ttft.p50) : "n/a"}
          tone={b4.valid ? toneDelta(deltaP50) : "danger"}
        />
        <Stat
          label="Fleet TTFT p90 Δ"
          value={b4.valid ? pct(b4.ttft.p90, b2.ttft.p90) : "n/a"}
          tone={b4.valid ? toneDelta(deltaP90) : "danger"}
        />
      </Grid>

      <H2>Fleet TTFT p50</H2>
      <Text size="small" tone="secondary">
        B4 bar is 0 when invalid (60/20). Lower is better.
      </Text>
      <BarChart
        categories={[...fleetCats]}
        series={[
          { name: "B2 TTFT p50 (s)", data: fleetB2, tone: "neutral" },
          { name: "B4 TTFT p50 (s)", data: fleetB4, tone: "info" },
        ]}
        height={240}
        valueSuffix=" s"
      />

      <Table
        headers={["Mix", "B2 p50", "B4 p50", "Δ p50", "B2 p90", "B4 p90", "Δ p90", "B4 fails"]}
        rows={overviewRows.map((r) => [
          r.Mix,
          r["B2 p50"],
          r["B4 p50"],
          r["Δ p50"],
          r["B2 p90"],
          r["B4 p90"],
          r["Δ p90"],
          r["B4 fails"],
        ])}
        rowTone={overviewRows.map((r) => r.tone)}
        columnAlign={["left", "right", "right", "right", "right", "right", "right", "right"]}
      />

      <Divider />

      <Row gap={12} align="center">
        <Text weight="semibold">Drill-down mix</Text>
        <Select
          value={mix}
          onChange={setMix}
          options={MIX_ORDER.map((m) => ({ value: m, label: ROWS[m].label }))}
        />
      </Row>

      {!b4.valid && (
        <Callout tone="danger" title="Selected B4 cell is invalid">
          98 failures / connection refused mid-run. Do not trust latency deltas for this mix.
        </Callout>
      )}

      <Grid columns={4} gap={12}>
        <Stat label={`B2 completed · fails=${b2.fails}`} value={String(b2.n)} />
        <Stat
          label={`B4 completed · fails=${b4.fails}`}
          value={String(b4.n)}
          tone={b4.valid ? "info" : "danger"}
        />
        <Stat label="B2 RPS" value={b2.rps.toFixed(3)} />
        <Stat label="B4 RPS" value={b4.rps.toFixed(3)} />
      </Grid>

      <H3>TTFT by SLA — {row.label}</H3>
      <Table
        headers={["Tier", "B2 p50", "B4 p50", "Δ p50", "B2 p90", "B4 p90", "Δ p90", "n2", "n4"]}
        rows={slaRows.map((r) => [
          r.Tier,
          r["B2 p50"],
          r["B4 p50"],
          r["Δ p50"],
          r["B2 p90"],
          r["B4 p90"],
          r["Δ p90"],
          r["B2 n"],
          r["B4 n"],
        ])}
        rowTone={slaRows.map((r) => r.tone)}
        columnAlign={["left", "right", "right", "right", "right", "right", "right", "right", "right"]}
      />

      <H3>Placement — {row.label}</H3>
      <Grid columns={2} gap={16}>
        <Card>
          <CardHeader>Hits / SSD</CardHeader>
          <CardBody>
            <Table
              headers={["Metric", "B2", "B4"]}
              rows={[
                ["GPU hit %", b2.gpu, b4.gpu],
                ["Ext hit %", b2.ext, b4.ext],
                ["SSD write GB", b2.ssd_gb, b4.ssd_gb],
                ["SSD read share %", b2.ssd_share, b4.ssd_share],
                ["Occupancy peak", b2.occ, b4.occ],
                ["Capacity LRU chunks", b2.lru, b4.lru],
                ["Exclusive drops", b2.excl, b4.excl],
              ]}
              columnAlign={["left", "right", "right"]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader>B4 phase pool</CardHeader>
          <CardBody>
            <Stack gap={8}>
              <Text>
                hot={b4.phase.hot} · paused={b4.phase.paused} (
                {((100 * b4.phase.paused) / (b4.phase.hot + b4.phase.paused)).toFixed(0)}% paused)
              </Text>
              <BarChart
                categories={lruKeys.map((k) => PRIO[Number(k)] ?? k)}
                series={[
                  {
                    name: "Capacity LRU",
                    data: lruKeys.map((k) => (b4.lru_by as Record<string, number>)[k] ?? 0),
                    tone: "warning",
                  },
                ]}
                height={180}
              />
              <BarChart
                categories={exclKeys.map((k) => PRIO[Number(k)] ?? k)}
                series={[
                  {
                    name: "Exclusive drops",
                    data: exclKeys.map((k) => (b4.excl_by as Record<string, number>)[k] ?? 0),
                    tone: "info",
                  },
                ]}
                height={140}
              />
            </Stack>
          </CardBody>
        </Card>
      </Grid>

      <H2>Takeaways (valid mixes only)</H2>
      <Stack gap={8}>
        <Text>
          10/70/20: B4 fleet TTFT p50 −38%; gold p50 −90% (19.6→2.0s). Silver also wins at p50
          (−38%). Tail (p90) still mixed.
        </Text>
        <Text>
          50/20/30: B4 fleet −6%; gold −33%, silver −8%, bronze +28%. Same asymmetric tax pattern as
          FI, but gold/silver gains are larger here.
        </Text>
        <Text>
          40/20/40: B4 p50 looks worse (+117%) but p90/p99 collapse (−64% / −77%) — B2 median was
          unusually low with a heavy tail; B4 is more consistent.
        </Text>
        <Text>
          Placement: DRAM still pegged at occ=1.0; exclusive drops 1.5–2.8k/run; capacity LRU still
          hits hot·bronze hardest on gold-heavy mixes. Ext hit rises under B4 (esp. 40/20, 50/20).
        </Text>
      </Stack>

      <Text size="small" tone="tertiary">
        Source: benchmarks/mix-sweep-weka-cc-phase-tier · analysis_summary.json
      </Text>
      <Spacer />
    </Stack>
  );
}
