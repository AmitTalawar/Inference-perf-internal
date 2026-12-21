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
  useHostTheme,
  useState,
} from "cursor/canvas";

const DATA = {"rows":[{"mix":"g10_s70_b20","label":"10/70/20","policy":"B2","fails":0,"n":156,"rps":0.2612,"valid":true,"ttft":{"p10":11.23,"p25":21.26,"p50":32.83,"p75":40.21,"p90":49.51,"p95":52.43,"p99":60.01},"lat":{"p10":22.8,"p25":32.42,"p50":45.2,"p75":56.44,"p90":73.76,"p95":101.59,"p99":247.5},"tpot_p50":0.0389,"gpu":15.1,"ext":89.6,"ssd_gb":274.5,"cpu_gb":274.5,"ssd_share":17.4,"occ_peak":1.0,"occ_mean":0.954,"lru_total":4412,"excl_total":0,"cascade_peak":11.0,"promo_peak":17.0,"filter_skips":{},"lru":{"0":1654,"1":2531,"2":227},"excl":{},"phase":{"-":{"n":379,"ext_hit_ratio_p50":0.9438,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2272.0,"recompute_tokens_sum":2683861,"load_filter_skips_sum":0,"near_full_hit_frac":0.44854881266490765}},"req_prio":{"0":{"n":24,"ext_hit_ratio_p50":0.98875,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1069.0,"recompute_tokens_sum":664713,"load_filter_skips_sum":0,"near_full_hit_frac":0.7083333333333334},"1":{"n":297,"ext_hit_ratio_p50":0.9415,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2304.0,"recompute_tokens_sum":1732244,"load_filter_skips_sum":0,"near_full_hit_frac":0.4107744107744108},"2":{"n":58,"ext_hit_ratio_p50":0.95285,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2254.5,"recompute_tokens_sum":286904,"load_filter_skips_sum":0,"near_full_hit_frac":0.5344827586206896}},"sla":{"gold":{"n":25,"ttft_p50":34.21,"ttft_p90":47.86,"lat_p50":38.82},"silver":{"n":118,"ttft_p50":32.99,"ttft_p90":50.1,"lat_p50":46.72},"bronze":{"n":13,"ttft_p50":28.97,"ttft_p90":37.14,"lat_p50":33.11}}},{"mix":"g10_s70_b20","label":"10/70/20","policy":"B4","fails":100,"n":23,"rps":0.2299,"valid":false,"ttft":{"p10":11.12,"p25":11.96,"p50":19.05,"p75":25.85,"p90":29.57,"p95":30.49,"p99":31.33},"lat":{"p10":19.28,"p25":20.84,"p50":32.37,"p75":38.55,"p90":51.21,"p95":57.89,"p99":64.09},"tpot_p50":0.0397,"gpu":22.8,"ext":83.2,"ssd_gb":210.3,"cpu_gb":210.3,"ssd_share":8.1,"occ_peak":1.0,"occ_mean":0.883,"lru_total":1942,"excl_total":642,"cascade_peak":16.0,"promo_peak":8.0,"filter_skips":{},"lru":{"3":1382,"0":5,"1":428,"4":127},"excl":{"1":280,"0":362},"phase":{"hot":{"n":222,"ext_hit_ratio_p50":0.9148000000000001,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2595.0,"recompute_tokens_sum":1957888,"load_filter_skips_sum":0,"near_full_hit_frac":0.30180180180180183},"paused":{"n":18,"ext_hit_ratio_p50":0.84955,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2344.5,"recompute_tokens_sum":275646,"load_filter_skips_sum":0,"near_full_hit_frac":0.16666666666666666}},"req_prio":{"0":{"n":1,"ext_hit_ratio_p50":0.0136,"ext_hit_ratio_p10":0.0136,"recompute_tokens_p50":92768.0,"recompute_tokens_sum":92768,"load_filter_skips_sum":0,"near_full_hit_frac":0.0},"1":{"n":17,"ext_hit_ratio_p50":0.8617,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2279.0,"recompute_tokens_sum":182878,"load_filter_skips_sum":0,"near_full_hit_frac":0.17647058823529413},"3":{"n":11,"ext_hit_ratio_p50":0.0143,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":87323.0,"recompute_tokens_sum":546435,"load_filter_skips_sum":0,"near_full_hit_frac":0.45454545454545453},"4":{"n":175,"ext_hit_ratio_p50":0.9181,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2595.0,"recompute_tokens_sum":1206882,"load_filter_skips_sum":0,"near_full_hit_frac":0.2857142857142857},"5":{"n":36,"ext_hit_ratio_p50":0.91335,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2469.0,"recompute_tokens_sum":204571,"load_filter_skips_sum":0,"near_full_hit_frac":0.3333333333333333}},"sla":{"gold":{"n":4,"ttft_p50":15.15,"ttft_p90":22.17,"lat_p50":22.46},"silver":{"n":18,"ttft_p50":18.26,"ttft_p90":28.74,"lat_p50":35.81},"bronze":{"n":1,"ttft_p50":30.55,"ttft_p90":30.55,"lat_p50":32.37}}},{"mix":"g50_s20_b30","label":"50/20/30","policy":"B2","fails":0,"n":158,"rps":0.2645,"valid":true,"ttft":{"p10":6.03,"p25":18.64,"p50":30.0,"p75":37.92,"p90":49.61,"p95":58.7,"p99":70.94},"lat":{"p10":13.8,"p25":30.72,"p50":40.46,"p75":55.8,"p90":76.36,"p95":105.31,"p99":218.9},"tpot_p50":0.0378,"gpu":20.3,"ext":88.9,"ssd_gb":392.3,"cpu_gb":392.3,"ssd_share":16.9,"occ_peak":1.0,"occ_mean":0.952,"lru_total":7959,"excl_total":0,"cascade_peak":14.0,"promo_peak":133.0,"filter_skips":{},"lru":{"0":2403,"2":4131,"1":1425},"excl":{},"phase":{"-":{"n":384,"ext_hit_ratio_p50":0.93985,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2295.5,"recompute_tokens_sum":3083880,"load_filter_skips_sum":0,"near_full_hit_frac":0.3984375}},"req_prio":{"0":{"n":47,"ext_hit_ratio_p50":0.9522,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1421.0,"recompute_tokens_sum":752186,"load_filter_skips_sum":0,"near_full_hit_frac":0.5106382978723404},"1":{"n":95,"ext_hit_ratio_p50":0.9507,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2001.0,"recompute_tokens_sum":445137,"load_filter_skips_sum":0,"near_full_hit_frac":0.5052631578947369},"2":{"n":242,"ext_hit_ratio_p50":0.937,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2561.0,"recompute_tokens_sum":1886557,"load_filter_skips_sum":0,"near_full_hit_frac":0.3347107438016529}},"sla":{"gold":{"n":97,"ttft_p50":28.78,"ttft_p90":47.94,"lat_p50":41.91},"silver":{"n":40,"ttft_p50":31.46,"ttft_p90":53.86,"lat_p50":39.6},"bronze":{"n":21,"ttft_p50":30.99,"ttft_p90":40.54,"lat_p50":38.85}}},{"mix":"g50_s20_b30","label":"50/20/30","policy":"B4","fails":0,"n":154,"rps":0.2577,"valid":true,"ttft":{"p10":9.84,"p25":21.62,"p50":30.99,"p75":39.47,"p90":53.01,"p95":62.68,"p99":74.23},"lat":{"p10":23.18,"p25":33.32,"p50":42.26,"p75":58.89,"p90":81.95,"p95":108.89,"p99":210.52},"tpot_p50":0.0384,"gpu":15.3,"ext":89.3,"ssd_gb":273.3,"cpu_gb":273.3,"ssd_share":15.5,"occ_peak":1.0,"occ_mean":0.952,"lru_total":3502,"excl_total":1139,"cascade_peak":15.0,"promo_peak":29.0,"filter_skips":{},"lru":{"3":1931,"0":94,"2":782,"1":94,"4":475,"5":126},"excl":{"0":511,"2":614,"1":14},"phase":{"hot":{"n":347,"ext_hit_ratio_p50":0.9431,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2328.0,"recompute_tokens_sum":2617058,"load_filter_skips_sum":0,"near_full_hit_frac":0.43804034582132567},"paused":{"n":28,"ext_hit_ratio_p50":0.88965,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2440.5,"recompute_tokens_sum":285501,"load_filter_skips_sum":0,"near_full_hit_frac":0.17857142857142858}},"req_prio":{"0":{"n":7,"ext_hit_ratio_p50":0.9372,"ext_hit_ratio_p10":0.00816,"recompute_tokens_p50":2204.0,"recompute_tokens_sum":104679,"load_filter_skips_sum":0,"near_full_hit_frac":0.14285714285714285},"1":{"n":2,"ext_hit_ratio_p50":0.95555,"ext_hit_ratio_p10":0.94839,"recompute_tokens_p50":1893.5,"recompute_tokens_sum":3787,"load_filter_skips_sum":0,"near_full_hit_frac":0.5},"2":{"n":19,"ext_hit_ratio_p50":0.852,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":4400.0,"recompute_tokens_sum":177035,"load_filter_skips_sum":0,"near_full_hit_frac":0.15789473684210525},"3":{"n":38,"ext_hit_ratio_p50":0.95585,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1319.0,"recompute_tokens_sum":643280,"load_filter_skips_sum":0,"near_full_hit_frac":0.5263157894736842},"4":{"n":84,"ext_hit_ratio_p50":0.95775,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2048.5,"recompute_tokens_sum":486256,"load_filter_skips_sum":0,"near_full_hit_frac":0.5357142857142857},"5":{"n":225,"ext_hit_ratio_p50":0.9417,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2567.0,"recompute_tokens_sum":1487522,"load_filter_skips_sum":0,"near_full_hit_frac":0.38666666666666666}},"sla":{"gold":{"n":101,"ttft_p50":27.49,"ttft_p90":45.04,"lat_p50":40.9},"silver":{"n":32,"ttft_p50":39.73,"ttft_p90":58.14,"lat_p50":47.39},"bronze":{"n":21,"ttft_p50":35.09,"ttft_p90":58.26,"lat_p50":41.58}}},{"mix":"g60_s20_b20","label":"60/20/20","policy":"B2","fails":1,"n":153,"rps":0.256,"valid":true,"ttft":{"p10":12.99,"p25":21.47,"p50":28.89,"p75":39.73,"p90":50.86,"p95":53.25,"p99":59.23},"lat":{"p10":24.31,"p25":30.9,"p50":43.64,"p75":56.54,"p90":74.41,"p95":102.47,"p99":239.77},"tpot_p50":0.0383,"gpu":16.0,"ext":88.2,"ssd_gb":295.2,"cpu_gb":295.2,"ssd_share":14.4,"occ_peak":1.0,"occ_mean":0.953,"lru_total":5035,"excl_total":0,"cascade_peak":12.0,"promo_peak":6.0,"filter_skips":{},"lru":{"0":1684,"2":2977,"1":374},"excl":{},"phase":{"-":{"n":379,"ext_hit_ratio_p50":0.9423,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2275.0,"recompute_tokens_sum":3291473,"load_filter_skips_sum":0,"near_full_hit_frac":0.42744063324538256}},"req_prio":{"0":{"n":22,"ext_hit_ratio_p50":0.99075,"ext_hit_ratio_p10":0.0013600000000000012,"recompute_tokens_p50":868.0,"recompute_tokens_sum":553739,"load_filter_skips_sum":0,"near_full_hit_frac":0.7272727272727273},"1":{"n":93,"ext_hit_ratio_p50":0.9506,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1846.0,"recompute_tokens_sum":688750,"load_filter_skips_sum":0,"near_full_hit_frac":0.5161290322580645},"2":{"n":264,"ext_hit_ratio_p50":0.9388,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2610.0,"recompute_tokens_sum":2048984,"load_filter_skips_sum":0,"near_full_hit_frac":0.3712121212121212}},"sla":{"gold":{"n":103,"ttft_p50":29.09,"ttft_p90":51.07,"lat_p50":48.15},"silver":{"n":40,"ttft_p50":28.54,"ttft_p90":50.3,"lat_p50":35.43},"bronze":{"n":10,"ttft_p50":27.46,"ttft_p90":46.69,"lat_p50":44.1}}},{"mix":"g60_s20_b20","label":"60/20/20","policy":"B4","fails":1,"n":150,"rps":0.2513,"valid":true,"ttft":{"p10":13.6,"p25":22.06,"p50":30.3,"p75":41.13,"p90":48.96,"p95":52.28,"p99":58.84},"lat":{"p10":24.93,"p25":31.64,"p50":44.52,"p75":56.99,"p90":71.04,"p95":102.85,"p99":204.34},"tpot_p50":0.0384,"gpu":15.0,"ext":88.9,"ssd_gb":275.0,"cpu_gb":275.0,"ssd_share":18.4,"occ_peak":1.0,"occ_mean":0.952,"lru_total":3607,"excl_total":1109,"cascade_peak":7.0,"promo_peak":37.0,"filter_skips":{},"lru":{"3":1796,"0":5,"2":810,"4":741,"1":84,"5":171},"excl":{"1":134,"2":613,"0":362},"phase":{"hot":{"n":345,"ext_hit_ratio_p50":0.9432,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2318.0,"recompute_tokens_sum":2659992,"load_filter_skips_sum":0,"near_full_hit_frac":0.43768115942028984},"paused":{"n":29,"ext_hit_ratio_p50":0.8782,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2404.0,"recompute_tokens_sum":304844,"load_filter_skips_sum":0,"near_full_hit_frac":0.1724137931034483}},"req_prio":{"0":{"n":1,"ext_hit_ratio_p50":0.0136,"ext_hit_ratio_p10":0.0136,"recompute_tokens_p50":92711.0,"recompute_tokens_sum":92711,"load_filter_skips_sum":0,"near_full_hit_frac":0.0},"1":{"n":8,"ext_hit_ratio_p50":0.9438500000000001,"ext_hit_ratio_p10":0.64995,"recompute_tokens_p50":1897.0,"recompute_tokens_sum":15563,"load_filter_skips_sum":0,"near_full_hit_frac":0.25},"2":{"n":20,"ext_hit_ratio_p50":0.8482000000000001,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":4540.5,"recompute_tokens_sum":196570,"load_filter_skips_sum":0,"near_full_hit_frac":0.15},"3":{"n":19,"ext_hit_ratio_p50":0.9885,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1106.0,"recompute_tokens_sum":565615,"load_filter_skips_sum":0,"near_full_hit_frac":0.6842105263157895},"4":{"n":78,"ext_hit_ratio_p50":0.9527,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1881.0,"recompute_tokens_sum":524515,"load_filter_skips_sum":0,"near_full_hit_frac":0.5128205128205128},"5":{"n":248,"ext_hit_ratio_p50":0.9419500000000001,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2557.0,"recompute_tokens_sum":1569862,"load_filter_skips_sum":0,"near_full_hit_frac":0.3951612903225806}},"sla":{"gold":{"n":106,"ttft_p50":27.59,"ttft_p90":47.96,"lat_p50":44.79},"silver":{"n":34,"ttft_p50":33.91,"ttft_p90":50.7,"lat_p50":43.64},"bronze":{"n":10,"ttft_p50":38.68,"ttft_p90":52.39,"lat_p50":44.39}}},{"mix":"g30_s30_b40","label":"30/30/40","policy":"B2","fails":0,"n":154,"rps":0.2592,"valid":true,"ttft":{"p10":12.28,"p25":20.94,"p50":31.32,"p75":37.39,"p90":48.47,"p95":63.11,"p99":71.38},"lat":{"p10":20.63,"p25":33.25,"p50":41.34,"p75":55.81,"p90":76.95,"p95":96.59,"p99":190.01},"tpot_p50":0.0392,"gpu":15.7,"ext":89.5,"ssd_gb":278.1,"cpu_gb":278.1,"ssd_share":17.7,"occ_peak":1.0,"occ_mean":0.953,"lru_total":4521,"excl_total":0,"cascade_peak":11.0,"promo_peak":27.0,"filter_skips":{},"lru":{"0":2099,"1":1569,"2":853},"excl":{},"phase":{"-":{"n":382,"ext_hit_ratio_p50":0.9425,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2309.0,"recompute_tokens_sum":2860049,"load_filter_skips_sum":0,"near_full_hit_frac":0.43455497382198954}},"req_prio":{"0":{"n":110,"ext_hit_ratio_p50":0.9594,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1781.5,"recompute_tokens_sum":1030610,"load_filter_skips_sum":0,"near_full_hit_frac":0.5545454545454546},"1":{"n":99,"ext_hit_ratio_p50":0.9008,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2744.0,"recompute_tokens_sum":590604,"load_filter_skips_sum":0,"near_full_hit_frac":0.42424242424242425},"2":{"n":173,"ext_hit_ratio_p50":0.941,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2515.0,"recompute_tokens_sum":1238835,"load_filter_skips_sum":0,"near_full_hit_frac":0.36416184971098264}},"sla":{"gold":{"n":77,"ttft_p50":28.85,"ttft_p90":45.14,"lat_p50":39.71},"silver":{"n":31,"ttft_p50":34.0,"ttft_p90":45.34,"lat_p50":56.53},"bronze":{"n":46,"ttft_p50":31.77,"ttft_p90":62.96,"lat_p50":37.99}}},{"mix":"g30_s30_b40","label":"30/30/40","policy":"B4","fails":0,"n":153,"rps":0.2562,"valid":true,"ttft":{"p10":8.11,"p25":19.22,"p50":29.76,"p75":43.71,"p90":59.25,"p95":67.5,"p99":76.26},"lat":{"p10":18.84,"p25":31.82,"p50":43.61,"p75":62.12,"p90":81.07,"p95":107.68,"p99":198.19},"tpot_p50":0.0393,"gpu":15.4,"ext":89.3,"ssd_gb":292.1,"cpu_gb":292.1,"ssd_share":19.6,"occ_peak":1.0,"occ_mean":0.951,"lru_total":4131,"excl_total":1047,"cascade_peak":12.0,"promo_peak":24.0,"filter_skips":{},"lru":{"3":2258,"0":275,"1":386,"4":781,"2":202,"5":229},"excl":{"0":475,"1":541,"2":31},"phase":{"hot":{"n":348,"ext_hit_ratio_p50":0.94415,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2309.5,"recompute_tokens_sum":2620588,"load_filter_skips_sum":0,"near_full_hit_frac":0.4367816091954023},"paused":{"n":27,"ext_hit_ratio_p50":0.8973,"ext_hit_ratio_p10":0.00816,"recompute_tokens_p50":2268.0,"recompute_tokens_sum":210289,"load_filter_skips_sum":0,"near_full_hit_frac":0.25925925925925924}},"req_prio":{"0":{"n":9,"ext_hit_ratio_p50":0.9422,"ext_hit_ratio_p10":0.01088,"recompute_tokens_p50":1898.0,"recompute_tokens_sum":108178,"load_filter_skips_sum":0,"near_full_hit_frac":0.3333333333333333},"1":{"n":13,"ext_hit_ratio_p50":0.8412,"ext_hit_ratio_p10":0.12028000000000011,"recompute_tokens_p50":4680.0,"recompute_tokens_sum":80975,"load_filter_skips_sum":0,"near_full_hit_frac":0.07692307692307693},"2":{"n":5,"ext_hit_ratio_p50":0.9555,"ext_hit_ratio_p10":0.7566200000000001,"recompute_tokens_p50":2253.0,"recompute_tokens_sum":21136,"load_filter_skips_sum":0,"near_full_hit_frac":0.6},"3":{"n":96,"ext_hit_ratio_p50":0.95995,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1764.5,"recompute_tokens_sum":734959,"load_filter_skips_sum":0,"near_full_hit_frac":0.5833333333333334},"4":{"n":84,"ext_hit_ratio_p50":0.9157,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2769.0,"recompute_tokens_sum":831863,"load_filter_skips_sum":0,"near_full_hit_frac":0.44047619047619047},"5":{"n":168,"ext_hit_ratio_p50":0.9425,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2506.0,"recompute_tokens_sum":1053766,"load_filter_skips_sum":0,"near_full_hit_frac":0.35119047619047616}},"sla":{"gold":{"n":80,"ttft_p50":26.83,"ttft_p90":56.83,"lat_p50":41.1},"silver":{"n":31,"ttft_p50":30.89,"ttft_p90":61.73,"lat_p50":57.02},"bronze":{"n":42,"ttft_p50":36.53,"ttft_p90":59.35,"lat_p50":42.85}}}],"prio_b2":{"0":"bronze","1":"silver","2":"gold"},"prio_b4":{"0":"paused\u00b7bronze","1":"paused\u00b7silver","2":"paused\u00b7gold","3":"hot\u00b7bronze","4":"hot\u00b7silver","5":"hot\u00b7gold"},"labels":{"g10_s70_b20":"10/70/20","g50_s20_b30":"50/20/30","g60_s20_b20":"60/20/20","g30_s30_b40":"30/30/40"}} as const;


const MIX_ORDER = ["g10_s70_b20", "g50_s20_b30", "g60_s20_b20", "g30_s30_b40"] as const;
const PCTS = ["p10", "p25", "p50", "p75", "p90", "p95", "p99"] as const;

type RowT = (typeof DATA.rows)[number];

function row(mix: string, policy: "B2" | "B4"): RowT {
  const r = DATA.rows.find((x) => x.mix === mix && x.policy === policy);
  if (!r) throw new Error(`missing ${policy}/${mix}`);
  return r;
}

function prioName(policy: "B2" | "B4", p: string): string {
  const map = policy === "B2" ? DATA.prio_b2 : DATA.prio_b4;
  return (map as Record<string, string>)[p] ?? p;
}

function pct(a: number, b: number): string {
  if (!b) return "—";
  const d = ((a - b) / b) * 100;
  const sign = d > 0 ? "+" : "";
  return `${sign}${d.toFixed(1)}%`;
}

function toneForDelta(deltaPct: number): "success" | "danger" | "info" {
  if (deltaPct <= -5) return "success";
  if (deltaPct >= 5) return "danger";
  return "info";
}

function stackSeries(
  keys: string[],
  values: Record<string, number>,
  policy: "B2" | "B4",
): { categories: string[]; data: number[] } {
  return {
    categories: keys.map((k) => prioName(policy, k)),
    data: keys.map((k) => values[k] ?? 0),
  };
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <Row gap={6} align="center">
      <div style={{ width: 10, height: 10, borderRadius: 2, background: color }} />
      <Text size="small" tone="secondary">
        {label}
      </Text>
    </Row>
  );
}

export default function PhaseTierMixSweep() {
  const theme = useHostTheme();
  const [mix, setMix] = useState<string>("g50_s20_b30");
  const b2 = row(mix, "B2");
  const b4 = row(mix, "B4");
  const label = (DATA.labels as Record<string, string>)[mix] ?? mix;

  const deltaP50 = ((b4.ttft.p50 - b2.ttft.p50) / b2.ttft.p50) * 100;
  const deltaP90 = ((b4.ttft.p90 - b2.ttft.p90) / b2.ttft.p90) * 100;

  const fleetCategories = MIX_ORDER.map((m) => (DATA.labels as Record<string, string>)[m]);
  const fleetB2 = MIX_ORDER.map((m) => row(m, "B2").ttft.p50);
  const fleetB4 = MIX_ORDER.map((m) => {
    const r = row(m, "B4");
    return r.valid ? r.ttft.p50 : 0;
  });

  const ttftCurveCats = [...PCTS];
  const b2Curve = PCTS.map((p) => b2.ttft[p]);
  const b4Curve = PCTS.map((p) => b4.ttft[p]);

  const slaTiers = ["gold", "silver", "bronze"] as const;
  const slaDeltaRows = slaTiers.map((t) => {
    const a = b2.sla[t];
    const b = b4.sla[t];
    const d = a && b ? ((b.ttft_p50 - a.ttft_p50) / a.ttft_p50) * 100 : 0;
    return {
      Tier: t,
      "B2 p50 (s)": a?.ttft_p50 ?? "—",
      "B4 p50 (s)": b?.ttft_p50 ?? "—",
      "Δ p50": a && b ? pct(b.ttft_p50, a.ttft_p50) : "—",
      "B2 p90": a?.ttft_p90 ?? "—",
      "B4 p90": b?.ttft_p90 ?? "—",
      "B2 n": a?.n ?? 0,
      "B4 n": b?.n ?? 0,
      tone: !b4.valid ? ("neutral" as const) : toneForDelta(d),
    };
  });

  const b2LruKeys = Object.keys(b2.lru).sort((a, b) => Number(a) - Number(b));
  const b4LruKeys = Object.keys(b4.lru).sort((a, b) => Number(a) - Number(b));
  const b4ExclKeys = Object.keys(b4.excl).sort((a, b) => Number(a) - Number(b));
  const b2Lru = stackSeries(b2LruKeys.length ? b2LruKeys : ["0", "1", "2"], b2.lru as Record<string, number>, "B2");
  const b4Lru = stackSeries(
    b4LruKeys.length ? b4LruKeys : ["0", "1", "2", "3", "4", "5"],
    b4.lru as Record<string, number>,
    "B4",
  );
  const b4Excl = stackSeries(
    b4ExclKeys.length ? b4ExclKeys : ["0", "1", "2"],
    b4.excl as Record<string, number>,
    "B4",
  );

  const exclByMix = MIX_ORDER.map((m) => row(m, "B4").excl_total);
  const lruB2ByMix = MIX_ORDER.map((m) => row(m, "B2").lru_total);
  const lruB4ByMix = MIX_ORDER.map((m) => row(m, "B4").lru_total);
  const ssdB2 = MIX_ORDER.map((m) => row(m, "B2").ssd_gb);
  const ssdB4 = MIX_ORDER.map((m) => row(m, "B4").ssd_gb);
  const gpuB2 = MIX_ORDER.map((m) => row(m, "B2").gpu ?? 0);
  const gpuB4 = MIX_ORDER.map((m) => (row(m, "B4").valid ? row(m, "B4").gpu ?? 0 : 0));
  const extB2 = MIX_ORDER.map((m) => row(m, "B2").ext ?? 0);
  const extB4 = MIX_ORDER.map((m) => (row(m, "B4").valid ? row(m, "B4").ext ?? 0 : 0));
  const ssdShareB2 = MIX_ORDER.map((m) => row(m, "B2").ssd_share);
  const ssdShareB4 = MIX_ORDER.map((m) => row(m, "B4").ssd_share);

  const phaseRows = Object.entries(b4.phase)
    .filter(([k]) => k !== "-")
    .map(([ph, s]) => {
      const x = s as {
        n: number;
        ext_hit_ratio_p50: number;
        near_full_hit_frac: number;
        recompute_tokens_sum: number;
      };
      return {
        Phase: ph,
        Requests: x.n,
        "Ext hit p50": (x.ext_hit_ratio_p50 * 100).toFixed(1) + "%",
        "Near-full hit frac": ((x.near_full_hit_frac ?? 0) * 100).toFixed(1) + "%",
        "Recompute tok Σ": x.recompute_tokens_sum,
      };
    });

  const prioHitRows = Object.entries(b4.req_prio)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([p, s]) => {
      const x = s as {
        n: number;
        ext_hit_ratio_p50: number;
        near_full_hit_frac: number;
        recompute_tokens_sum: number;
      };
      return {
        Priority: prioName("B4", p),
        n: x.n,
        "Ext hit p50": (x.ext_hit_ratio_p50 * 100).toFixed(1) + "%",
        "Near-full %": ((x.near_full_hit_frac ?? 0) * 100).toFixed(1),
        "Recompute Σ": x.recompute_tokens_sum,
      };
    });

  const overviewRows = MIX_ORDER.map((m) => {
    const a = row(m, "B2");
    const b = row(m, "B4");
    const d50 = b.valid ? ((b.ttft.p50 - a.ttft.p50) / a.ttft.p50) * 100 : NaN;
    return {
      Mix: (DATA.labels as Record<string, string>)[m],
      "B2 TTFT p50": a.ttft.p50,
      "B4 TTFT p50": b.valid ? b.ttft.p50 : "INVALID",
      "Δ p50": b.valid ? pct(b.ttft.p50, a.ttft.p50) : "server died",
      "B2 fails": a.fails,
      "B4 fails": b.fails,
      "B4 excl drops": b.excl_total,
      "B2→B4 LRU": `${a.lru_total} → ${b.lru_total}`,
      tone: !b.valid ? ("danger" as const) : toneForDelta(d50),
    };
  });

  const healthy = MIX_ORDER.filter((m) => row(m, "B4").valid);
  const goldDeltaValid = healthy.map((m) => {
    const a = row(m, "B2").sla.gold?.ttft_p50 ?? 0;
    const b = row(m, "B4").sla.gold?.ttft_p50 ?? 0;
    return a ? ((b - a) / a) * 100 : 0;
  });
  const silverDeltaValid = healthy.map((m) => {
    const a = row(m, "B2").sla.silver?.ttft_p50 ?? 0;
    const b = row(m, "B4").sla.silver?.ttft_p50 ?? 0;
    return a ? ((b - a) / a) * 100 : 0;
  });
  const bronzeDeltaValid = healthy.map((m) => {
    const a = row(m, "B2").sla.bronze?.ttft_p50 ?? 0;
    const b = row(m, "B4").sla.bronze?.ttft_p50 ?? 0;
    return a ? ((b - a) / a) * 100 : 0;
  });
  const goldCats = healthy.map((m) => (DATA.labels as Record<string, string>)[m]);

  return (
    <Stack gap={24}>
      <Stack gap={8}>
        <H1>Phase + tier mix sweep</H1>
        <Text tone="secondary">
          B2 = plain LRU CPU+SSD with sticky SLA priority labels (no exclusive). B4 = phase+tier
          (hot keeps DRAM; paused exclusive-drops; gold mirrors SSD). Conc=16, warmup 300s + 900s.
          Four mixes finished; g40 still missing. Source: mix-sweep-phase-tier.
        </Text>
        <Row gap={8} wrap>
          <LegendDot color={theme.accent.primary} label="B4 (phase+tier)" />
          <LegendDot color={theme.text.tertiary} label="B2 (baseline LRU)" />
          <Pill tone="success">Δ ≤ −5% better</Pill>
          <Pill tone="warning">Δ ≥ +5% worse</Pill>
        </Row>
      </Stack>

      <Callout tone="danger" title="10/70/20 B4 is invalid for latency">
        Server died mid-run (connection reset → refused). 100 session failures, only 23 completed
        requests. Do not trust its TTFT “win”. Other three mixes are usable (0–1 fails, ~150 reqs).
      </Callout>

      <Grid columns={4} gap={12}>
        <Stat label="Healthy mixes (50/20/30 · 60/20/20 · 30/30/40)" value="3 / 4" tone="info" />
        <Stat
          label={b4.valid ? "Selected mix · B4 valid" : "Selected mix · B4 INVALID"}
          value={label}
          tone={b4.valid ? "success" : "danger"}
        />
        <Stat
          label={
            b4.valid
              ? `Fleet TTFT p50 Δ · B2 ${b2.ttft.p50}s → B4 ${b4.ttft.p50}s`
              : "Fleet TTFT p50 Δ · server crash"
          }
          value={b4.valid ? pct(b4.ttft.p50, b2.ttft.p50) : "n/a"}
          tone={b4.valid ? toneForDelta(deltaP50) : "danger"}
        />
        <Stat
          label={
            b4.valid
              ? `Fleet TTFT p90 Δ · B2 ${b2.ttft.p90}s → B4 ${b4.ttft.p90}s`
              : "Fleet TTFT p90 Δ · server crash"
          }
          value={b4.valid ? pct(b4.ttft.p90, b2.ttft.p90) : "n/a"}
          tone={b4.valid ? toneForDelta(deltaP90) : "danger"}
        />
      </Grid>

      <H2>Fleet overview</H2>
      <Text size="small" tone="secondary">
        TTFT p50 — B4 bar is 0 when the run is invalid (10/70). Lower is better.
      </Text>
      <BarChart
        categories={[...fleetCategories]}
        series={[
          { name: "B2 TTFT p50 (s)", data: fleetB2, tone: "neutral" },
          { name: "B4 TTFT p50 (s)", data: fleetB4, tone: "info" },
        ]}
        height={220}
        valueSuffix=" s"
        showValues
      />
      <Table
        headers={[
          "Mix",
          "B2 TTFT p50",
          "B4 TTFT p50",
          "Δ p50",
          "B2 fails",
          "B4 fails",
          "B4 excl drops",
          "B2→B4 LRU",
        ]}
        rows={overviewRows.map((r) => [
          r.Mix,
          r["B2 TTFT p50"],
          r["B4 TTFT p50"],
          r["Δ p50"],
          r["B2 fails"],
          r["B4 fails"],
          r["B4 excl drops"],
          r["B2→B4 LRU"],
        ])}
        rowTone={overviewRows.map((r) => r.tone)}
      />

      <H3>Per-SLA TTFT p50 Δ% on healthy mixes</H3>
      <BarChart
        categories={goldCats}
        series={[
          { name: "Gold Δ%", data: goldDeltaValid, tone: "success" },
          { name: "Silver Δ%", data: silverDeltaValid, tone: "warning" },
          { name: "Bronze Δ%", data: bronzeDeltaValid, tone: "danger" },
        ]}
        height={220}
        valueSuffix="%"
        beginAtZero={false}
        referenceLines={[{ value: 0, label: "parity" }]}
        showValues
      />

      <Grid columns={2} gap={16}>
        <Stack gap={8}>
          <H3>SSD write volume (GiB)</H3>
          <BarChart
            categories={[...fleetCategories]}
            series={[
              { name: "B2 SSD write", data: ssdB2, tone: "neutral" },
              { name: "B4 SSD write", data: ssdB4, tone: "info" },
            ]}
            height={200}
            valueSuffix=" GiB"
          />
        </Stack>
        <Stack gap={8}>
          <H3>SSD read share of offload lookups (%)</H3>
          <BarChart
            categories={[...fleetCategories]}
            series={[
              { name: "B2 SSD read share", data: ssdShareB2, tone: "neutral" },
              { name: "B4 SSD read share", data: ssdShareB4, tone: "info" },
            ]}
            height={200}
            valueSuffix="%"
            showValues
          />
        </Stack>
      </Grid>

      <Grid columns={2} gap={16}>
        <Stack gap={8}>
          <H3>GPU prefix hit % (final)</H3>
          <BarChart
            categories={[...fleetCategories]}
            series={[
              { name: "B2 GPU hit %", data: gpuB2, tone: "neutral" },
              { name: "B4 GPU hit %", data: gpuB4, tone: "info" },
            ]}
            height={200}
            valueSuffix="%"
            showValues
          />
        </Stack>
        <Stack gap={8}>
          <H3>External (offload) hit % (final)</H3>
          <BarChart
            categories={[...fleetCategories]}
            series={[
              { name: "B2 ext hit %", data: extB2, tone: "neutral" },
              { name: "B4 ext hit %", data: extB4, tone: "info" },
            ]}
            height={200}
            valueSuffix="%"
            yMin={80}
            showValues
          />
        </Stack>
      </Grid>

      <Grid columns={2} gap={16}>
        <Stack gap={8}>
          <H3>CPU capacity LRU evictions (chunks)</H3>
          <BarChart
            categories={[...fleetCategories]}
            series={[
              { name: "B2 LRU", data: lruB2ByMix, tone: "neutral" },
              { name: "B4 LRU", data: lruB4ByMix, tone: "warning" },
            ]}
            height={200}
          />
        </Stack>
        <Stack gap={8}>
          <H3>B4 exclusive drops (paused → free DRAM)</H3>
          <BarChart
            categories={[...fleetCategories]}
            series={[{ name: "Exclusive drop chunks", data: exclByMix, tone: "success" }]}
            height={200}
            showValues
          />
        </Stack>
      </Grid>

      <Divider />

      <Row gap={12} align="center">
        <H2>Drill-down</H2>
        <Select
          value={mix}
          onChange={setMix}
          options={MIX_ORDER.map((m) => ({
            value: m,
            label: `${(DATA.labels as Record<string, string>)[m]}${
              row(m, "B4").valid ? "" : " (INVALID)"
            }`,
          }))}
        />
      </Row>

      {!b4.valid && (
        <Callout tone="warning" title="Selected B4 cell is invalid">
          Charts below still show surviving samples, but fleet latency is not comparable.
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

      <H3>TTFT CDF — {label}</H3>
      <LineChart
        categories={[...ttftCurveCats]}
        series={[
          { name: "B2 TTFT (s)", data: b2Curve, tone: "neutral" },
          { name: "B4 TTFT (s)", data: b4Curve, tone: "info" },
        ]}
        height={240}
        valueSuffix=" s"
        fill
      />

      <H3>Request latency CDF — {label}</H3>
      <LineChart
        categories={[...ttftCurveCats]}
        series={[
          { name: "B2 latency (s)", data: PCTS.map((p) => b2.lat[p]), tone: "neutral" },
          { name: "B4 latency (s)", data: PCTS.map((p) => b4.lat[p]), tone: "info" },
        ]}
        height={240}
        valueSuffix=" s"
        fill
      />

      <H3>Per-SLA TTFT — {label}</H3>
      <BarChart
        categories={[...slaTiers]}
        series={[
          {
            name: "B2 TTFT p50 (s)",
            data: slaTiers.map((t) => b2.sla[t]?.ttft_p50 ?? 0),
            tone: "neutral",
          },
          {
            name: "B4 TTFT p50 (s)",
            data: slaTiers.map((t) => b4.sla[t]?.ttft_p50 ?? 0),
            tone: "info",
          },
        ]}
        height={220}
        valueSuffix=" s"
        showValues
      />
      <Table
        headers={["Tier", "B2 p50 (s)", "B4 p50 (s)", "Δ p50", "B2 p90", "B4 p90", "B2 n", "B4 n"]}
        rows={slaDeltaRows.map((r) => [
          r.Tier,
          r["B2 p50 (s)"],
          r["B4 p50 (s)"],
          r["Δ p50"],
          r["B2 p90"],
          r["B4 p90"],
          r["B2 n"],
          r["B4 n"],
        ])}
        rowTone={slaDeltaRows.map((r) => r.tone)}
      />

      <H2>Eviction by storage tier — {label}</H2>
      <Grid columns={3} gap={12}>
        <Card>
          <CardHeader>GPU</CardHeader>
          <CardBody>
            <Stack gap={8}>
              <Text size="small" tone="secondary">
                Plain LRU prefix cache — no SLA/phase labels.
              </Text>
              <Stat label="B2 prefix hit %" value={`${b2.gpu ?? "—"}`} />
              <Stat label="B4 prefix hit %" value={`${b4.gpu ?? "—"}`} />
            </Stack>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>CPU primary</CardHeader>
          <CardBody>
            <Stack gap={8}>
              <Stat label="B2 capacity LRU chunks" value={String(b2.lru_total)} />
              <Stat label="B4 capacity LRU chunks" value={String(b4.lru_total)} tone="warning" />
              <Stat label="B4 exclusive drops" value={String(b4.excl_total)} tone="success" />
              <Text size="small" tone="secondary">
                Occupancy peak {b2.occ_peak} / {b4.occ_peak} (B2 / B4). Mean {b2.occ_mean} /{" "}
                {b4.occ_mean}.
              </Text>
            </Stack>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>SSD (FS secondary)</CardHeader>
          <CardBody>
            <Stack gap={8}>
              <Text size="small" tone="secondary">
                Uncapped in this sweep — no capacity eviction.
              </Text>
              <Stat label="B2 write GiB" value={String(b2.ssd_gb)} />
              <Stat label="B4 write GiB" value={String(b4.ssd_gb)} />
              <Stat
                label="B2→B4 SSD read share"
                value={`${b2.ssd_share}% → ${b4.ssd_share}%`}
              />
              <Text size="small" tone="secondary">
                Load-filter skips: B2 {JSON.stringify(b2.filter_skips)} · B4{" "}
                {JSON.stringify(b4.filter_skips)} (empty = gold can load SSD).
              </Text>
            </Stack>
          </CardBody>
        </Card>
      </Grid>

      <Grid columns={2} gap={16}>
        <Stack gap={8}>
          <H3>B2 CPU LRU by SLA label</H3>
          <BarChart
            categories={b2Lru.categories}
            series={[{ name: "LRU chunks", data: b2Lru.data, tone: "neutral" }]}
            height={200}
            horizontal
            showValues
          />
        </Stack>
        <Stack gap={8}>
          <H3>B4 CPU LRU by phase·tier</H3>
          <BarChart
            categories={b4Lru.categories}
            series={[{ name: "LRU chunks", data: b4Lru.data, tone: "warning" }]}
            height={200}
            horizontal
            showValues
          />
        </Stack>
      </Grid>

      <Stack gap={8}>
        <H3>B4 exclusive drops by paused priority</H3>
        <Text size="small" tone="secondary">
          Only paused ranks should appear here (0–2). Hot sessions must not exclusive-drop.
        </Text>
        <BarChart
          categories={b4Excl.categories}
          series={[{ name: "Exclusive drop chunks", data: b4Excl.data, tone: "success" }]}
          height={180}
          horizontal
          showValues
        />
      </Stack>

      <H2>Phase & priority hit quality (B4) — {label}</H2>
      <Grid columns={2} gap={16}>
        <Stack gap={8}>
          <H3>By phase</H3>
          {phaseRows.length ? (
            <Table
              headers={[
                "Phase",
                "Requests",
                "Ext hit p50",
                "Near-full hit frac",
                "Recompute tok Σ",
              ]}
              rows={phaseRows.map((r) => [
                r.Phase,
                r.Requests,
                r["Ext hit p50"],
                r["Near-full hit frac"],
                r["Recompute tok Σ"],
              ])}
            />
          ) : (
            <Text tone="secondary">No phase tags in this cell.</Text>
          )}
        </Stack>
        <Stack gap={8}>
          <H3>By eviction priority</H3>
          <Table
            headers={["Priority", "n", "Ext hit p50", "Near-full %", "Recompute Σ"]}
            rows={prioHitRows.map((r) => [
              r.Priority,
              r.n,
              r["Ext hit p50"],
              r["Near-full %"],
              r["Recompute Σ"],
            ])}
          />
        </Stack>
      </Grid>

      <H2>Takeaways (healthy mixes only)</H2>
      <Stack gap={8}>
        <Callout tone="info" title="Policy plumbing works">
          Exclusive drops fire only on paused ranks; gold load-filter skips are gone (SSD mirror);
          phase tags show up as hot/paused on B4 requests.
        </Callout>
        <Callout tone="warning" title="Latency is mixed">
          On 50/20/30 and 60/20/20, fleet TTFT p50 is slightly worse (+3–5%). Gold improves a little
          (−5 to −7%); silver/bronze often regress. 30/30/40 fleet p50 improves (−5%) but p90 worsens
          (+22%).
        </Callout>
        <Callout tone="info" title="Still spilling hot bronze under capacity LRU">
          Even with phase ranks, most B4 capacity LRU chunks are hot·bronze (priority 3) — DRAM is
          full (occupancy peak 1.0), so hot low-SLA traffic still loses CPU residency.
        </Callout>
      </Stack>

      <Text size="small" tone="tertiary">
        Missing: g40_s20_b40. Invalid: g10_s70_b20 B4 (server crash). Re-run those cells before
        drawing final conclusions on silver-heavy traffic.
      </Text>
      <Spacer />
    </Stack>
  );
}
