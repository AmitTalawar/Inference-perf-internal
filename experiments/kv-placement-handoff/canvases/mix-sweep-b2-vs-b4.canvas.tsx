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
  LineChart,
  Pill,
  Row,
  Select,
  Spacer,
  Stack,
  Stat,
  Table,
  Text,
  useState,
} from "cursor/canvas";

const DATA = {"percentiles":[10,25,50,75,90,95,99],"rows":[{"policy":"b2_baseline","mix":"g30_s30_b40","n":167,"fails":0,"tok_s":22634.9,"req_s":0.2785,"ttft_all":{"p10":2.652,"p25":13.506,"p50":28.123,"p75":41.15,"p90":46.392,"p95":50.468,"p99":55.052},"lat_all":{"p10":12.571,"p25":23.435,"p50":43.366,"p75":53.306,"p90":66.785,"p95":89.746,"p99":197.747},"ttft_gold":{"p10":1.455,"p25":11.15,"p50":27.905,"p75":39.3,"p90":45.694,"p95":46.7,"p99":54.34},"ttft_silver":{"p10":10.277,"p25":15.32,"p50":30.67,"p75":43.766,"p90":47.266,"p95":51.453,"p99":57.637},"ttft_bronze":{"p10":6.575,"p25":14.444,"p50":27.983,"p75":41.797,"p90":46.536,"p95":50.234,"p99":54.165},"n_gold":84,"n_silver":32,"n_bronze":51,"cpu_store_gb":368.0,"ssd_write_gb":368.0,"ssd_read_share":18.1,"gpu_hit":20.0,"ext_hit":89.1,"cpu_peak":0.86,"promo_peak":145.0,"cascade_peak":13.0,"inject":{"n_sessions":100,"counts":{"bronze":44,"gold":23,"silver":33}}},{"policy":"b2_baseline","mix":"g40_s20_b40","n":163,"fails":0,"tok_s":21751.7,"req_s":0.2718,"ttft_all":{"p10":0.491,"p25":7.809,"p50":27.443,"p75":36.562,"p90":48.327,"p95":59.681,"p99":71.546},"lat_all":{"p10":8.155,"p25":17.482,"p50":39.002,"p75":51.896,"p90":71.534,"p95":94.722,"p99":208.668},"ttft_gold":{"p10":0.501,"p25":4.198,"p50":24.995,"p75":35.825,"p90":47.408,"p95":59.636,"p99":64.302},"ttft_silver":{"p10":1.456,"p25":10.914,"p50":25.771,"p75":31.697,"p90":38.565,"p95":39.875,"p99":40.923},"ttft_bronze":{"p10":0.445,"p25":8.585,"p50":30.241,"p75":38.588,"p90":51.646,"p95":59.025,"p99":73.564},"n_gold":105,"n_silver":11,"n_bronze":47,"cpu_store_gb":625.3,"ssd_write_gb":625.3,"ssd_read_share":19.4,"gpu_hit":28.3,"ext_hit":87.4,"cpu_peak":0.998,"promo_peak":192.0,"cascade_peak":12.0,"inject":{"n_sessions":100,"counts":{"bronze":44,"gold":33,"silver":23}}},{"policy":"b2_baseline","mix":"g50_s20_b30","n":157,"fails":0,"tok_s":21348.1,"req_s":0.2652,"ttft_all":{"p10":10.936,"p25":20.618,"p50":31.433,"p75":39.284,"p90":45.244,"p95":51.395,"p99":58.703},"lat_all":{"p10":20.462,"p25":32.341,"p50":41.666,"p75":56.186,"p90":71.932,"p95":95.08,"p99":210.01},"ttft_gold":{"p10":11.831,"p25":19.193,"p50":29.593,"p75":40.705,"p90":46.007,"p95":52.54,"p99":57.311},"ttft_silver":{"p10":8.318,"p25":24.663,"p50":33.891,"p75":39.041,"p90":45.432,"p95":50.281,"p99":59.476},"ttft_bronze":{"p10":14.338,"p25":25.363,"p50":33.087,"p75":38.237,"p90":40.511,"p95":41.436,"p99":42.198},"n_gold":98,"n_silver":37,"n_bronze":22,"cpu_store_gb":274.1,"ssd_write_gb":274.1,"ssd_read_share":14.7,"gpu_hit":15.3,"ext_hit":89.4,"cpu_peak":0.683,"promo_peak":52.0,"cascade_peak":13.0,"inject":{"n_sessions":100,"counts":{"bronze":27,"gold":43,"silver":30}}},{"policy":"b2_baseline","mix":"g60_s20_b20","n":155,"fails":0,"tok_s":21332.7,"req_s":0.2592,"ttft_all":{"p10":12.598,"p25":20.596,"p50":31.511,"p75":38.817,"p90":47.038,"p95":55.941,"p99":71.871},"lat_all":{"p10":21.734,"p25":31.459,"p50":43.453,"p75":56.896,"p90":73.77,"p95":90.128,"p99":176.338},"ttft_gold":{"p10":12.651,"p25":19.369,"p50":31.68,"p75":38.784,"p90":45.435,"p95":54.901,"p99":61.182},"ttft_silver":{"p10":12.629,"p25":20.198,"p50":32.223,"p75":40.745,"p90":47.818,"p95":60.56,"p99":73.468},"ttft_bronze":{"p10":20.897,"p25":25.589,"p50":28.542,"p75":32.337,"p90":35.259,"p95":44.056,"p99":51.094},"n_gold":108,"n_silver":36,"n_bronze":11,"cpu_store_gb":275.6,"ssd_write_gb":275.6,"ssd_read_share":15.8,"gpu_hit":14.8,"ext_hit":89.6,"cpu_peak":0.463,"promo_peak":29.0,"cascade_peak":12.0,"inject":{"n_sessions":100,"counts":{"bronze":15,"gold":56,"silver":29}}},{"policy":"b4_tiered","mix":"g30_s30_b40","n":141,"fails":1,"tok_s":18751.6,"req_s":0.2361,"ttft_all":{"p10":10.859,"p25":19.815,"p50":32.173,"p75":46.882,"p90":64.197,"p95":70.235,"p99":89.337},"lat_all":{"p10":21.986,"p25":33.223,"p50":46.295,"p75":66.536,"p90":100.304,"p95":119.812,"p99":201.957},"ttft_gold":{"p10":10.079,"p25":14.199,"p50":27.283,"p75":43.326,"p90":55.379,"p95":63.978,"p99":74.0},"ttft_silver":{"p10":10.793,"p25":16.217,"p50":33.133,"p75":46.858,"p90":66.572,"p95":72.57,"p99":87.033},"ttft_bronze":{"p10":23.106,"p25":29.069,"p50":37.705,"p75":55.702,"p90":70.335,"p95":73.766,"p99":86.528},"n_gold":77,"n_silver":25,"n_bronze":39,"cpu_store_gb":330.8,"ssd_write_gb":194.2,"ssd_read_share":21.4,"gpu_hit":16.5,"ext_hit":85.5,"cpu_peak":0.594,"promo_peak":32.0,"cascade_peak":6.0,"inject":{"n_sessions":100,"counts":{"bronze":44,"gold":23,"silver":33}}},{"policy":"b4_tiered","mix":"g40_s20_b40","n":127,"fails":0,"tok_s":17080.0,"req_s":0.2121,"ttft_all":{"p10":16.96,"p25":26.098,"p50":38.561,"p75":50.512,"p90":60.447,"p95":65.16,"p99":71.47},"lat_all":{"p10":28.705,"p25":38.051,"p50":50.89,"p75":68.143,"p90":84.047,"p95":119.65,"p99":216.317},"ttft_gold":{"p10":15.63,"p25":22.927,"p50":36.086,"p75":47.017,"p90":56.064,"p95":61.015,"p99":67.936},"ttft_silver":{"p10":25.44,"p25":29.449,"p50":30.115,"p75":41.318,"p90":57.12,"p95":58.613,"p99":59.808},"ttft_bronze":{"p10":22.085,"p25":33.409,"p50":43.296,"p75":59.092,"p90":63.911,"p95":67.064,"p99":72.433},"n_gold":82,"n_silver":9,"n_bronze":36,"cpu_store_gb":338.1,"ssd_write_gb":126.0,"ssd_read_share":19.0,"gpu_hit":16.5,"ext_hit":84.3,"cpu_peak":0.351,"promo_peak":36.0,"cascade_peak":4.0,"inject":{"n_sessions":100,"counts":{"bronze":44,"gold":33,"silver":23}}},{"policy":"b4_tiered","mix":"g50_s20_b30","n":142,"fails":0,"tok_s":19270.4,"req_s":0.2382,"ttft_all":{"p10":17.9,"p25":23.271,"p50":36.45,"p75":42.901,"p90":50.449,"p95":53.411,"p99":58.495},"lat_all":{"p10":26.728,"p25":37.26,"p50":50.034,"p75":60.904,"p90":73.095,"p95":109.321,"p99":172.485},"ttft_gold":{"p10":16.932,"p25":22.473,"p50":34.831,"p75":41.314,"p90":48.687,"p95":53.464,"p99":57.665},"ttft_silver":{"p10":21.932,"p25":25.752,"p50":37.813,"p75":43.996,"p90":51.581,"p95":53.556,"p99":58.247},"ttft_bronze":{"p10":19.786,"p25":29.71,"p50":38.775,"p75":46.669,"p90":50.537,"p95":52.827,"p99":53.188},"n_gold":90,"n_silver":31,"n_bronze":21,"cpu_store_gb":343.2,"ssd_write_gb":125.4,"ssd_read_share":19.2,"gpu_hit":16.4,"ext_hit":84.7,"cpu_peak":0.361,"promo_peak":20.0,"cascade_peak":4.0,"inject":{"n_sessions":100,"counts":{"bronze":27,"gold":43,"silver":30}}},{"policy":"b4_tiered","mix":"g60_s20_b20","n":132,"fails":0,"tok_s":17804.5,"req_s":0.221,"ttft_all":{"p10":19.469,"p25":26.268,"p50":38.433,"p75":50.312,"p90":55.522,"p95":61.93,"p99":66.928},"lat_all":{"p10":28.179,"p25":42.516,"p50":52.001,"p75":66.957,"p90":77.838,"p95":115.841,"p99":178.982},"ttft_gold":{"p10":18.193,"p25":25.365,"p50":34.722,"p75":46.88,"p90":52.538,"p95":57.088,"p99":63.239},"ttft_silver":{"p10":22.002,"p25":31.191,"p50":46.164,"p75":51.473,"p90":62.934,"p95":66.798,"p99":71.782},"ttft_bronze":{"p10":35.238,"p25":45.397,"p50":51.891,"p75":56.12,"p90":58.792,"p95":60.188,"p99":61.305},"n_gold":96,"n_silver":28,"n_bronze":8,"cpu_store_gb":354.8,"ssd_write_gb":100.1,"ssd_read_share":14.3,"gpu_hit":15.9,"ext_hit":84.5,"cpu_peak":0.2,"promo_peak":15.0,"cascade_peak":3.0,"inject":{"n_sessions":100,"counts":{"bronze":15,"gold":56,"silver":29}}}]} as const;

const MIX_LABELS: Record<string, string> = {
  g40_s20_b40: "40/20/40 gold/silver/bronze",
  g50_s20_b30: "50/20/30 gold/silver/bronze",
  g60_s20_b20: "60/20/20 gold/silver/bronze",
  g30_s30_b40: "30/30/40 gold/silver/bronze",
};

const MIX_ORDER = ["g40_s20_b40", "g50_s20_b30", "g60_s20_b20", "g30_s30_b40"];
const PCTS = DATA.percentiles.map((p) => `p${p}`);
const PCT_KEYS = DATA.percentiles.map((p) => `p${p}` as const);

type RowT = (typeof DATA.rows)[number];

function rowFor(mix: string, policy: string): RowT {
  const r = DATA.rows.find((x) => x.mix === mix && x.policy === policy);
  if (!r) throw new Error(`missing ${policy}/${mix}`);
  return r;
}

function curve(r: RowT, field: keyof RowT): number[] {
  const obj = r[field] as Record<string, number>;
  return PCT_KEYS.map((k) => obj[k]);
}

function delta(a: number, b: number): string {
  const d = a - b;
  const sign = d > 0 ? "+" : "";
  return `${sign}${d.toFixed(1)}s`;
}

export default function MixSweepCanvas() {
  const [mix, setMix] = useState(MIX_ORDER[0]);
  const b2 = rowFor(mix, "b2_baseline");
  const b4 = rowFor(mix, "b4_tiered");

  const ttftWin =
    b4.ttft_all.p50 < b2.ttft_all.p50
      ? "B4 median TTFT better"
      : "B2 median TTFT better";
  const goldWin =
    b4.ttft_gold.p50 < b2.ttft_gold.p50
      ? "Gold protected (B4 lower)"
      : "Gold not improved on median";

  return (
    <Stack gap={20} style={{ padding: 20, maxWidth: 1100 }}>
      <Stack gap={6}>
        <H1>KV placement mix sweep — B2 vs B4</H1>
        <Text tone="secondary">
          Concurrency 16 · warmup 300s · duration 900s · Ministral-3-8B · FreeInference→WEKA
          100 sessions. B2 = tier-blind LRU CPU+SSD. B4 = tiered_lru + eager
          write-through (bronze/silver) + CPU drop at 85% occupancy (lowest tier
          first). Source: benchmarks/mix-sweep/results_bundle.json
        </Text>
      </Stack>

      <Callout tone="warning" title="Headline">
        Across these higher-gold mixes at c16, B4 often loses on fleet-wide TTFT
        median vs B2, while cutting SSD write volume sharply. Gold is not
        uniformly faster — inspect per-mix CDFs below. Promo storms stay much
        lower on B4 than B2 in several mixes.
      </Callout>

      <Row gap={12} align="center" wrap>
        <Text weight="semibold">Traffic mix</Text>
        <Select
          value={mix}
          onChange={setMix}
          options={MIX_ORDER.map((m) => ({
            value: m,
            label: MIX_LABELS[m],
          }))}
        />
        <Pill tone="info">{MIX_LABELS[mix]}</Pill>
      </Row>

      <Grid columns={4} gap={12}>
        <Stat
          label="B2 TTFT p50"
          value={`${b2.ttft_all.p50.toFixed(1)}s`}
        />
        <Stat
          label="B4 TTFT p50"
          value={`${b4.ttft_all.p50.toFixed(1)}s`}
          tone={b4.ttft_all.p50 <= b2.ttft_all.p50 ? "success" : "danger"}
        />
        <Stat
          label="Δ TTFT p50 (B4−B2)"
          value={delta(b4.ttft_all.p50, b2.ttft_all.p50)}
          tone={b4.ttft_all.p50 <= b2.ttft_all.p50 ? "success" : "danger"}
        />
        <Stat
          label="SSD write (B2 → B4)"
          value={`${b2.ssd_write_gb.toFixed(0)} → ${b4.ssd_write_gb.toFixed(0)} GB`}
          tone="info"
        />
      </Grid>

      <Text tone="secondary">
        {ttftWin}. {goldWin}. Measured reqs B2={b2.n} (g/s/b {b2.n_gold}/{b2.n_silver}/
        {b2.n_bronze}) · B4={b4.n} ({b4.n_gold}/{b4.n_silver}/{b4.n_bronze}).
      </Text>

      <Card>
        <CardHeader trailing={<Text size="small" tone="secondary">X = percentile · Y = TTFT (s) · lines = policy</Text>}>
          Fleet TTFT CDF
        </CardHeader>
        <CardBody>
          <LineChart
            categories={PCTS}
            series={[
              { name: "B2 baseline", data: curve(b2, "ttft_all"), tone: "neutral" },
              { name: "B4 tiered", data: curve(b4, "ttft_all"), tone: "info" },
            ]}
            valueSuffix=" s"
            beginAtZero
            height={280}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader trailing={<Text size="small" tone="secondary">X = percentile · Y = end-to-end latency (s)</Text>}>
          Fleet request-latency CDF
        </CardHeader>
        <CardBody>
          <LineChart
            categories={PCTS}
            series={[
              { name: "B2 baseline", data: curve(b2, "lat_all"), tone: "neutral" },
              { name: "B4 tiered", data: curve(b4, "lat_all"), tone: "info" },
            ]}
            valueSuffix=" s"
            beginAtZero
            height={280}
          />
        </CardBody>
      </Card>

      <H2>Per-tier TTFT CDFs</H2>
      <Text tone="secondary">
        Same session→tier map on both policies for this mix (B2 label-only headers).
      </Text>
      <Grid columns={1} gap={16}>
        {(
          [
            ["Gold", "ttft_gold", "success"],
            ["Silver", "ttft_silver", "warning"],
            ["Bronze", "ttft_bronze", "danger"],
          ] as const
        ).map(([title, field, tone]) => (
          <Card key={field}>
            <CardHeader>{title} TTFT CDF</CardHeader>
            <CardBody>
              <LineChart
                categories={PCTS}
                series={[
                  {
                    name: "B2",
                    data: curve(b2, field),
                    tone: "neutral",
                  },
                  {
                    name: "B4",
                    data: curve(b4, field),
                    tone,
                  },
                ]}
                valueSuffix=" s"
                beginAtZero
                height={240}
              />
            </CardBody>
          </Card>
        ))}
      </Grid>

      <H2>Churn & cache evidence</H2>
      <Grid columns={2} gap={16}>
        <Card>
          <CardHeader trailing={<Text size="small" tone="secondary">Σ tiering_write_bytes</Text>}>
          SSD write volume (GB)
        </CardHeader>
          <CardBody>
            <BarChart
              categories={["B2", "B4"]}
              series={[
                {
                  name: "SSD written",
                  data: [b2.ssd_write_gb, b4.ssd_write_gb],
                  tone: "info",
                },
              ]}
              valueSuffix=" GB"
              showValues
              height={220}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader trailing={<Text size="small" tone="secondary">Σ kv_offload_store_bytes</Text>}>
          CPU store churn (GB)
        </CardHeader>
          <CardBody>
            <BarChart
              categories={["B2", "B4"]}
              series={[
                {
                  name: "CPU stores",
                  data: [b2.cpu_store_gb, b4.cpu_store_gb],
                  tone: "warning",
                },
              ]}
              valueSuffix=" GB"
              showValues
              height={220}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader trailing={<Text size="small" tone="secondary">fs queries / (primary+fs)</Text>}>
          SSD read-share %
        </CardHeader>
          <CardBody>
            <BarChart
              categories={["B2", "B4"]}
              series={[
                {
                  name: "SSD read share",
                  data: [b2.ssd_read_share, b4.ssd_read_share],
                },
              ]}
              valueSuffix="%"
              showValues
              height={220}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader trailing={<Text size="small" tone="secondary">active_promotion_jobs peak</Text>}>
            Peak SSD→CPU promotions
          </CardHeader>
          <CardBody>
            <BarChart
              categories={["B2", "B4"]}
              series={[
                {
                  name: "Promo peak",
                  data: [b2.promo_peak ?? 0, b4.promo_peak ?? 0],
                  tone: "danger",
                },
              ]}
              showValues
              height={220}
            />
          </CardBody>
        </Card>
      </Grid>

      <Grid columns={3} gap={12}>
        <Stat label="B2 ext hit %" value={`${b2.ext_hit ?? "—"}`} />
        <Stat label="B4 ext hit %" value={`${b4.ext_hit ?? "—"}`} />
        <Stat
          label="CPU usage peak"
          value={`B2 ${((b2.cpu_peak ?? 0) * 100).toFixed(0)}% · B4 ${((b4.cpu_peak ?? 0) * 100).toFixed(0)}%`}
        />
      </Grid>

      <Divider />
      <H2>All mixes — summary</H2>
      <Text tone="secondary">
        TTFT p50 overall and gold; throughput; SSD writes; promo peak. Negative Δ
        means B4 faster.
      </Text>
      <Table
        headers={[
          "Mix",
          "B2 p50",
          "B4 p50",
          "Δ p50",
          "B2 gold",
          "B4 gold",
          "B2 tok/s",
          "B4 tok/s",
          "B2 SSD GB",
          "B4 SSD GB",
          "B2 promo",
          "B4 promo",
        ]}
        rowTone={MIX_ORDER.map((m) => {
          const x = rowFor(m, "b2_baseline");
          const y = rowFor(m, "b4_tiered");
          return y.ttft_all.p50 <= x.ttft_all.p50 ? ("success" as const) : ("danger" as const);
        })}
        rows={MIX_ORDER.map((m) => {
          const x = rowFor(m, "b2_baseline");
          const y = rowFor(m, "b4_tiered");
          return [
            MIX_LABELS[m].split(" ")[0],
            x.ttft_all.p50.toFixed(1),
            y.ttft_all.p50.toFixed(1),
            delta(y.ttft_all.p50, x.ttft_all.p50),
            x.ttft_gold.p50.toFixed(1),
            y.ttft_gold.p50.toFixed(1),
            x.tok_s.toFixed(0),
            y.tok_s.toFixed(0),
            x.ssd_write_gb.toFixed(0),
            y.ssd_write_gb.toFixed(0),
            String(x.promo_peak ?? "—"),
            String(y.promo_peak ?? "—"),
          ];
        })}
      />

      <Spacer />
      <H3>How to read this</H3>
      <Stack gap={4}>
        <Text>
          · Line charts: percentile on X, seconds on Y — B2 vs B4 for the selected mix.
        </Text>
        <Text>
          · B4 consistently writes less to SSD (gold stays CPU-only; pressure drop
          avoids redundant exclusive residency), but fleet median TTFT often
          regresses at c16 under these gold-heavy mixes.
        </Text>
        <Text>
          · Use gold/silver/bronze CDFs to see whether the policy is delivering
          SLA differentiation even when the aggregate looks worse.
        </Text>
      </Stack>
    </Stack>
  );
}
