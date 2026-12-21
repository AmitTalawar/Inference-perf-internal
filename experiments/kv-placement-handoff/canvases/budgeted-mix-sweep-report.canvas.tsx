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

const DATA = {"percentiles":[10,25,50,75,90,95,99],"rows":[{"policy":"b2_baseline","mix":"g10_s70_b20","n":157,"fails":2,"tok_s":20637.1,"req_s":0.2633,"ttft_all":{"p10":14.86,"p25":21.499,"p50":28.422,"p75":38.657,"p90":47.125,"p95":53.707,"p99":61.072},"lat_all":{"p10":22.669,"p25":32.094,"p50":42.945,"p75":58.277,"p90":71.361,"p95":98.177,"p99":207.124},"ttft_gold":{"p10":11.442,"p25":19.768,"p50":27.59,"p75":33.782,"p90":50.06,"p95":55.59,"p99":59.777},"ttft_silver":{"p10":16.516,"p25":21.503,"p50":28.454,"p75":39.462,"p90":47.125,"p95":53.707,"p99":61.373},"ttft_bronze":{"p10":18.542,"p25":23.65,"p50":28.642,"p75":30.329,"p90":32.316,"p95":37.791,"p99":42.17},"n_gold":29,"n_silver":117,"n_bronze":11,"cpu_store_gb":291.4,"ssd_write_gb":291.4,"ssd_read_share":12.9,"gpu_hit":15.5,"ext_hit":88.7,"cpu_peak":0.3631647211413748,"cpu_mean":0.03586607944584599,"occ_peak":1.0,"occ_mean":0.9541454654295122,"promo_peak":18.0,"cascade_peak":9.0,"excl_budget":0,"excl_drops":{},"lru_evicts":{"na":4922},"filter_skips":{},"prio_q":{"0":93339},"prio_hit":{"0":77852},"prio_miss":{"0":15487},"drop_events":0,"drop_chunks":0,"evict_events":350,"evict_chunks":4922,"policy_req":{"0":{"n":383,"ext_hit_ratio_p50":0.9423,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2308.0,"recompute_tokens_sum":2930136,"load_filter_skips_sum":0,"near_full_hit_frac":0.4255874673629243}},"policy_req_n":383,"primary_q":81340,"ssd_q":11999},{"policy":"b4_tiered","mix":"g10_s70_b20","n":162,"fails":0,"tok_s":21900.2,"req_s":0.2717,"ttft_all":{"p10":11.848,"p25":19.738,"p50":32.579,"p75":39.711,"p90":45.961,"p95":50.163,"p99":55.747},"lat_all":{"p10":21.689,"p25":30.308,"p50":43.364,"p75":54.629,"p90":73.675,"p95":106.428,"p99":240.951},"ttft_gold":{"p10":7.739,"p25":13.663,"p50":24.639,"p75":41.444,"p90":49.712,"p95":50.259,"p99":50.84},"ttft_silver":{"p10":12.579,"p25":19.726,"p50":33.165,"p75":39.692,"p90":46.022,"p95":49.387,"p99":57.072},"ttft_bronze":{"p10":25.755,"p25":32.45,"p50":34.637,"p75":36.913,"p90":40.216,"p95":41.703,"p99":42.893},"n_gold":31,"n_silver":121,"n_bronze":10,"cpu_store_gb":303.0,"ssd_write_gb":257.6,"ssd_read_share":19.6,"gpu_hit":16.5,"ext_hit":89.2,"cpu_peak":0.9255512321660182,"cpu_mean":0.0830119297045367,"occ_peak":1.0,"occ_mean":0.9254372087056912,"promo_peak":33.0,"cascade_peak":11.0,"excl_budget":7798,"excl_drops":{"0":2131,"1":3971},"lru_evicts":{"0":282,"1":685},"filter_skips":{"2":3212},"prio_q":{"1":57318,"2":2772,"0":1738},"prio_hit":{"2":3028,"1":41101,"0":2035},"prio_miss":{"1":11826,"2":15,"0":741},"drop_events":260,"drop_chunks":6329,"evict_events":45,"evict_chunks":1220,"policy_req":{"0":{"n":21,"ext_hit_ratio_p50":0.9879,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1129.0,"recompute_tokens_sum":659472,"load_filter_skips_sum":0,"near_full_hit_frac":0.6666666666666666},"1":{"n":303,"ext_hit_ratio_p50":0.9407,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2295.0,"recompute_tokens_sum":2221072,"load_filter_skips_sum":0,"near_full_hit_frac":0.38613861386138615},"2":{"n":63,"ext_hit_ratio_p50":0.9515,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2285.0,"recompute_tokens_sum":302046,"load_filter_skips_sum":3212,"near_full_hit_frac":0.5238095238095238}},"policy_req_n":387,"primary_q":83790,"ssd_q":20365},{"policy":"b2_baseline","mix":"g40_s20_b40","n":161,"fails":0,"tok_s":21190.0,"req_s":0.2692,"ttft_all":{"p10":1.481,"p25":18.009,"p50":28.171,"p75":36.225,"p90":44.594,"p95":49.777,"p99":62.083},"lat_all":{"p10":10.861,"p25":27.541,"p50":39.815,"p75":54.646,"p90":70.082,"p95":99.342,"p99":236.245},"ttft_gold":{"p10":5.302,"p25":19.504,"p50":28.366,"p75":37.994,"p90":43.339,"p95":46.645,"p99":61.444},"ttft_silver":{"p10":9.32,"p25":15.08,"p50":27.103,"p75":34.977,"p90":44.743,"p95":51.988,"p99":58.143},"ttft_bronze":{"p10":0.503,"p25":17.997,"p50":28.113,"p75":33.647,"p90":44.406,"p95":53.195,"p99":61.336},"n_gold":97,"n_silver":12,"n_bronze":52,"cpu_store_gb":435.2,"ssd_write_gb":435.2,"ssd_read_share":16.4,"gpu_hit":21.8,"ext_hit":88.4,"cpu_peak":0.9997405966277562,"cpu_mean":0.10800587220820684,"occ_peak":1.0,"occ_mean":0.9529995296532262,"promo_peak":172.0,"cascade_peak":9.0,"excl_budget":0,"excl_drops":{},"lru_evicts":{"na":9253},"filter_skips":{},"prio_q":{"0":94383},"prio_hit":{"0":78165},"prio_miss":{"0":16218},"drop_events":0,"drop_chunks":0,"evict_events":338,"evict_chunks":9253,"policy_req":{"0":{"n":386,"ext_hit_ratio_p50":0.9390499999999999,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2349.0,"recompute_tokens_sum":3142056,"load_filter_skips_sum":0,"near_full_hit_frac":0.38860103626943004}},"policy_req_n":386,"primary_q":78913,"ssd_q":15470},{"policy":"b4_tiered","mix":"g40_s20_b40","n":131,"fails":0,"tok_s":17500.4,"req_s":0.2186,"ttft_all":{"p10":15.509,"p25":24.547,"p50":34.113,"p75":46.038,"p90":69.038,"p95":84.106,"p99":104.927},"lat_all":{"p10":26.198,"p25":38.304,"p50":48.888,"p75":71.127,"p90":102.042,"p95":138.146,"p99":253.209},"ttft_gold":{"p10":14.332,"p25":20.607,"p50":31.45,"p75":39.187,"p90":54.855,"p95":69.861,"p99":84.674},"ttft_silver":{"p10":21.634,"p25":33.982,"p50":48.459,"p75":52.857,"p90":67.973,"p95":76.365,"p99":83.078},"ttft_bronze":{"p10":27.297,"p25":33.327,"p50":44.411,"p75":59.45,"p90":93.372,"p95":103.176,"p99":109.615},"n_gold":88,"n_silver":9,"n_bronze":34,"cpu_store_gb":345.9,"ssd_write_gb":124.7,"ssd_read_share":18.4,"gpu_hit":15.9,"ext_hit":84.9,"cpu_peak":0.4466926070038911,"cpu_mean":0.07263009364176679,"occ_peak":1.0,"occ_mean":0.9298841236584428,"promo_peak":20.0,"cascade_peak":3.0,"excl_budget":4396,"excl_drops":{"0":2965,"1":405},"lru_evicts":{"0":3047,"1":75,"2":321},"filter_skips":{"2":11260},"prio_q":{"0":10166,"2":27248,"1":2804},"prio_hit":{"2":29769,"0":6035,"1":1649},"prio_miss":{"0":4563,"2":138,"1":1414},"drop_events":136,"drop_chunks":3612,"evict_events":234,"evict_chunks":4219,"policy_req":{"0":{"n":97,"ext_hit_ratio_p50":0.9525,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1764.0,"recompute_tokens_sum":996546,"load_filter_skips_sum":0,"near_full_hit_frac":0.5154639175257731},"1":{"n":38,"ext_hit_ratio_p50":0.899,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":3480.0,"recompute_tokens_sum":187861,"load_filter_skips_sum":0,"near_full_hit_frac":0.3157894736842105},"2":{"n":223,"ext_hit_ratio_p50":0.9378,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2673.0,"recompute_tokens_sum":2213005,"load_filter_skips_sum":11227,"near_full_hit_frac":0.34977578475336324}},"policy_req_n":358,"primary_q":68787,"ssd_q":15544},{"policy":"b2_baseline","mix":"g50_s20_b30","n":155,"fails":0,"tok_s":21878.3,"req_s":0.2648,"ttft_all":{"p10":4.9,"p25":20.248,"p50":31.829,"p75":43.17,"p90":53.052,"p95":57.772,"p99":63.23},"lat_all":{"p10":17.023,"p25":31.873,"p50":46.492,"p75":59.769,"p90":77.145,"p95":103.838,"p99":248.188},"ttft_gold":{"p10":4.275,"p25":20.295,"p50":32.5,"p75":43.163,"p90":53.508,"p95":58.953,"p99":63.723},"ttft_silver":{"p10":12.724,"p25":22.89,"p50":30.982,"p75":44.141,"p90":54.376,"p95":57.062,"p99":59.0},"ttft_bronze":{"p10":5.626,"p25":18.98,"p50":31.228,"p75":40.612,"p90":46.741,"p95":50.224,"p99":59.785},"n_gold":96,"n_silver":36,"n_bronze":23,"cpu_store_gb":360.0,"ssd_write_gb":360.0,"ssd_read_share":19.0,"gpu_hit":18.9,"ext_hit":88.5,"cpu_peak":0.9302204928664073,"cpu_mean":0.0854520317555337,"occ_peak":1.0,"occ_mean":0.953307392996109,"promo_peak":43.0,"cascade_peak":14.0,"excl_budget":0,"excl_drops":{},"lru_evicts":{"na":6988},"filter_skips":{},"prio_q":{"0":101542},"prio_hit":{"0":83374},"prio_miss":{"0":18168},"drop_events":0,"drop_chunks":0,"evict_events":332,"evict_chunks":6988,"policy_req":{"0":{"n":380,"ext_hit_ratio_p50":0.9409,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2307.5,"recompute_tokens_sum":3007778,"load_filter_skips_sum":0,"near_full_hit_frac":0.4131578947368421}},"policy_req_n":380,"primary_q":82212,"ssd_q":19330},{"policy":"b4_tiered","mix":"g50_s20_b30","n":134,"fails":0,"tok_s":18057.9,"req_s":0.2237,"ttft_all":{"p10":16.616,"p25":27.255,"p50":36.755,"p75":47.032,"p90":55.226,"p95":62.702,"p99":68.213},"lat_all":{"p10":30.383,"p25":39.591,"p50":50.323,"p75":63.63,"p90":79.849,"p95":114.157,"p99":188.298},"ttft_gold":{"p10":13.978,"p25":22.842,"p50":31.347,"p75":42.086,"p90":50.043,"p95":54.476,"p99":57.447},"ttft_silver":{"p10":29.182,"p25":36.883,"p50":47.346,"p75":54.474,"p90":65.899,"p95":66.762,"p99":67.225},"ttft_bronze":{"p10":31.618,"p25":34.943,"p50":40.079,"p75":57.968,"p90":67.12,"p95":68.924,"p99":69.751},"n_gold":88,"n_silver":29,"n_bronze":17,"cpu_store_gb":344.7,"ssd_write_gb":114.3,"ssd_read_share":18.0,"gpu_hit":16.5,"ext_hit":84.7,"cpu_peak":0.34215304798962387,"cpu_mean":0.05766736506036117,"occ_peak":1.0,"occ_mean":0.9298812730719344,"promo_peak":44.0,"cascade_peak":4.0,"excl_budget":4494,"excl_drops":{"0":2291,"1":745},"lru_evicts":{"0":1685,"1":1080,"2":85},"filter_skips":{"2":11433},"prio_q":{"1":6532,"2":31851,"0":3458},"prio_hit":{"2":32953,"1":4471,"0":819},"prio_miss":{"1":2681,"2":174,"0":1539},"drop_events":129,"drop_chunks":3375,"evict_events":242,"evict_chunks":4225,"policy_req":{"0":{"n":41,"ext_hit_ratio_p50":0.9438,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1496.0,"recompute_tokens_sum":743422,"load_filter_skips_sum":0,"near_full_hit_frac":0.4634146341463415},"1":{"n":79,"ext_hit_ratio_p50":0.9521,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2021.0,"recompute_tokens_sum":366877,"load_filter_skips_sum":0,"near_full_hit_frac":0.5063291139240507},"2":{"n":237,"ext_hit_ratio_p50":0.9385,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2578.0,"recompute_tokens_sum":2241575,"load_filter_skips_sum":11353,"near_full_hit_frac":0.33755274261603374}},"policy_req_n":357,"primary_q":67362,"ssd_q":14821},{"policy":"b2_baseline","mix":"g60_s20_b20","n":154,"fails":1,"tok_s":20653.2,"req_s":0.2587,"ttft_all":{"p10":10.455,"p25":21.536,"p50":31.891,"p75":41.204,"p90":48.783,"p95":59.136,"p99":62.418},"lat_all":{"p10":20.924,"p25":31.733,"p50":43.755,"p75":59.835,"p90":80.042,"p95":91.947,"p99":203.438},"ttft_gold":{"p10":10.658,"p25":19.32,"p50":32.256,"p75":41.203,"p90":46.797,"p95":56.758,"p99":63.997},"ttft_silver":{"p10":12.182,"p25":23.336,"p50":30.521,"p75":40.225,"p90":47.607,"p95":58.344,"p99":59.833},"ttft_bronze":{"p10":14.581,"p25":30.959,"p50":40.656,"p75":56.347,"p90":60.373,"p95":60.612,"p99":60.803},"n_gold":105,"n_silver":40,"n_bronze":9,"cpu_store_gb":291.0,"ssd_write_gb":291.0,"ssd_read_share":16.2,"gpu_hit":15.3,"ext_hit":88.7,"cpu_peak":0.37042801556420235,"cpu_mean":0.05236242356864924,"occ_peak":1.0,"occ_mean":0.9544390758398542,"promo_peak":28.0,"cascade_peak":12.0,"excl_budget":0,"excl_drops":{},"lru_evicts":{"na":4909},"filter_skips":{},"prio_q":{"0":98384},"prio_hit":{"0":80815},"prio_miss":{"0":17569},"drop_events":0,"drop_chunks":0,"evict_events":343,"evict_chunks":4909,"policy_req":{"0":{"n":379,"ext_hit_ratio_p50":0.9428,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2307.0,"recompute_tokens_sum":3002041,"load_filter_skips_sum":0,"near_full_hit_frac":0.42744063324538256}},"policy_req_n":379,"primary_q":82411,"ssd_q":15973},{"policy":"b4_tiered","mix":"g60_s20_b20","n":135,"fails":1,"tok_s":17563.8,"req_s":0.2256,"ttft_all":{"p10":23.736,"p25":28.675,"p50":35.218,"p75":42.595,"p90":50.141,"p95":52.494,"p99":61.789},"lat_all":{"p10":31.21,"p25":37.491,"p50":49.936,"p75":59.078,"p90":81.818,"p95":122.659,"p99":255.024},"ttft_gold":{"p10":22.731,"p25":27.936,"p50":33.149,"p75":39.54,"p90":48.521,"p95":51.698,"p99":53.875},"ttft_silver":{"p10":29.027,"p25":32.935,"p50":39.595,"p75":45.545,"p90":52.051,"p95":53.847,"p99":61.196},"ttft_bronze":{"p10":30.059,"p25":32.67,"p50":37.043,"p75":48.358,"p90":52.947,"p95":58.119,"p99":62.256},"n_gold":93,"n_silver":34,"n_bronze":8,"cpu_store_gb":373.9,"ssd_write_gb":118.7,"ssd_read_share":14.8,"gpu_hit":15.9,"ext_hit":82.7,"cpu_peak":0.2861219195849546,"cpu_mean":0.04418694146320606,"occ_peak":1.0,"occ_mean":0.9300066988782942,"promo_peak":11.0,"cascade_peak":6.0,"excl_budget":4548,"excl_drops":{"0":2139,"1":1153},"lru_evicts":{"0":1769,"2":562,"1":1401},"filter_skips":{"2":11996},"prio_q":{"1":10399,"2":30322,"0":2152},"prio_hit":{"2":36603,"1":3800,"0":872},"prio_miss":{"1":4190,"2":189,"0":924},"drop_events":123,"drop_chunks":3374,"evict_events":271,"evict_chunks":4993,"policy_req":{"0":{"n":17,"ext_hit_ratio_p50":0.9888,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1082.0,"recompute_tokens_sum":553596,"load_filter_skips_sum":0,"near_full_hit_frac":0.6470588235294118},"1":{"n":83,"ext_hit_ratio_p50":0.9495,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1819.0,"recompute_tokens_sum":490590,"load_filter_skips_sum":0,"near_full_hit_frac":0.4939759036144578},"2":{"n":259,"ext_hit_ratio_p50":0.933,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2730.0,"recompute_tokens_sum":2810078,"load_filter_skips_sum":11996,"near_full_hit_frac":0.32432432432432434}},"policy_req_n":359,"primary_q":66381,"ssd_q":11530},{"policy":"b2_baseline","mix":"g30_s30_b40","n":153,"fails":0,"tok_s":20821.7,"req_s":0.2557,"ttft_all":{"p10":13.964,"p25":20.928,"p50":31.882,"p75":39.837,"p90":47.867,"p95":61.507,"p99":66.445},"lat_all":{"p10":23.159,"p25":32.241,"p50":43.014,"p75":54.732,"p90":79.151,"p95":98.167,"p99":214.304},"ttft_gold":{"p10":12.194,"p25":20.454,"p50":30.117,"p75":39.282,"p90":46.037,"p95":50.133,"p99":66.295},"ttft_silver":{"p10":17.758,"p25":20.157,"p50":35.196,"p75":38.185,"p90":43.717,"p95":53.851,"p99":65.279},"ttft_bronze":{"p10":17.165,"p25":23.321,"p50":32.167,"p75":40.284,"p90":57.211,"p95":61.771,"p99":70.68},"n_gold":75,"n_silver":33,"n_bronze":45,"cpu_store_gb":296.1,"ssd_write_gb":296.1,"ssd_read_share":17.7,"gpu_hit":16.5,"ext_hit":89.3,"cpu_peak":0.795071335927367,"cpu_mean":0.06701443822066391,"occ_peak":1.0,"occ_mean":0.9539715796525134,"promo_peak":18.0,"cascade_peak":15.0,"excl_budget":0,"excl_drops":{},"lru_evicts":{"na":5063},"filter_skips":{},"prio_q":{"0":102479},"prio_hit":{"0":84080},"prio_miss":{"0":18399},"drop_events":0,"drop_chunks":0,"evict_events":334,"evict_chunks":5063,"policy_req":{"0":{"n":382,"ext_hit_ratio_p50":0.9422,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2276.5,"recompute_tokens_sum":2983553,"load_filter_skips_sum":0,"near_full_hit_frac":0.4214659685863874}},"policy_req_n":382,"primary_q":84303,"ssd_q":18176},{"policy":"b4_tiered","mix":"g30_s30_b40","n":139,"fails":0,"tok_s":18946.2,"req_s":0.2349,"ttft_all":{"p10":12.858,"p25":20.844,"p50":31.105,"p75":47.627,"p90":65.86,"p95":71.141,"p99":109.865},"lat_all":{"p10":23.269,"p25":34.673,"p50":48.42,"p75":70.487,"p90":93.552,"p95":128.957,"p99":218.543},"ttft_gold":{"p10":12.769,"p25":19.029,"p50":29.703,"p75":38.574,"p90":58.726,"p95":64.431,"p99":68.111},"ttft_silver":{"p10":11.826,"p25":27.418,"p50":34.497,"p75":48.262,"p90":66.277,"p95":74.305,"p99":78.529},"ttft_bronze":{"p10":17.51,"p25":24.884,"p50":32.993,"p75":53.755,"p90":71.988,"p95":108.947,"p99":111.522},"n_gold":73,"n_silver":28,"n_bronze":38,"cpu_store_gb":299.7,"ssd_write_gb":172.4,"ssd_read_share":21.9,"gpu_hit":15.9,"ext_hit":87.2,"cpu_peak":0.6116731517509728,"cpu_mean":0.08016419378287082,"occ_peak":1.0,"occ_mean":0.9287182337765993,"promo_peak":66.0,"cascade_peak":6.0,"excl_budget":6282,"excl_drops":{"0":2923,"1":1266},"lru_evicts":{"0":1331,"1":327,"2":93},"filter_skips":{"2":8661},"prio_q":{"0":13447,"1":10958,"2":11990},"prio_hit":{"2":18710,"0":5881,"1":5262},"prio_miss":{"0":5055,"1":3635,"2":77},"drop_events":198,"drop_chunks":4913,"evict_events":133,"evict_chunks":2088,"policy_req":{"0":{"n":100,"ext_hit_ratio_p50":0.9592,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":1758.0,"recompute_tokens_sum":860665,"load_filter_skips_sum":0,"near_full_hit_frac":0.56},"1":{"n":94,"ext_hit_ratio_p50":0.8967499999999999,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":3132.0,"recompute_tokens_sum":584551,"load_filter_skips_sum":0,"near_full_hit_frac":0.40425531914893614},"2":{"n":172,"ext_hit_ratio_p50":0.9404,"ext_hit_ratio_p10":0.0,"recompute_tokens_p50":2539.5,"recompute_tokens_sum":1688008,"load_filter_skips_sum":8502,"near_full_hit_frac":0.36627906976744184}},"policy_req_n":366,"primary_q":73528,"ssd_q":20585}]} as const;

const MIX_LABELS: Record<string, string> = {
  g10_s70_b20: "10/70/20 gold/silver/bronze",
  g40_s20_b40: "40/20/40 gold/silver/bronze",
  g50_s20_b30: "50/20/30 gold/silver/bronze",
  g60_s20_b20: "60/20/20 gold/silver/bronze",
  g30_s30_b40: "30/30/40 gold/silver/bronze",
};

const MIX_ORDER = [
  "g10_s70_b20",
  "g40_s20_b40",
  "g50_s20_b30",
  "g60_s20_b20",
  "g30_s30_b40",
] as const;

const PCTS = DATA.percentiles.map((p) => `p${p}`);
const PCT_KEYS = DATA.percentiles.map((p) => `p${p}` as const);

type RowT = (typeof DATA.rows)[number];

function rowFor(mix: string, policy: string): RowT {
  const r = DATA.rows.find((x) => x.mix === mix && x.policy === policy);
  if (!r) throw new Error(`missing ${policy}/${mix}`);
  return r;
}

function curve(r: RowT, field: "ttft_all" | "lat_all" | "ttft_gold" | "ttft_silver" | "ttft_bronze"): number[] {
  const obj = r[field];
  if (!obj) return PCT_KEYS.map(() => 0);
  return PCT_KEYS.map((k) => obj[k]);
}

function delta(a: number, b: number): string {
  const d = a - b;
  const sign = d > 0 ? "+" : "";
  return `${sign}${d.toFixed(1)}s`;
}

function sumRecord(rec: Record<string, number> | undefined): number {
  if (!rec) return 0;
  return Object.values(rec).reduce((s, v) => s + v, 0);
}

function goldReq(r: RowT) {
  return (r.policy_req as Record<string, any>)["2"];
}

export default function BudgetedMixSweepReport() {
  const [mix, setMix] = useState<string>(MIX_ORDER[0]);
  const b2 = rowFor(mix, "b2_baseline");
  const b4 = rowFor(mix, "b4_tiered");
  const b4Gold = goldReq(b4);

  const fleetDelta = b4.ttft_all.p50 - b2.ttft_all.p50;
  const goldDelta =
    b4.ttft_gold && b2.ttft_gold ? b4.ttft_gold.p50 - b2.ttft_gold.p50 : 0;

  const winsFleet = MIX_ORDER.filter((m) => {
    const x = rowFor(m, "b2_baseline");
    const y = rowFor(m, "b4_tiered");
    return y.ttft_all.p50 <= x.ttft_all.p50;
  }).length;
  const winsGold = MIX_ORDER.filter((m) => {
    const x = rowFor(m, "b2_baseline");
    const y = rowFor(m, "b4_tiered");
    return (y.ttft_gold?.p50 ?? 999) <= (x.ttft_gold?.p50 ?? 0);
  }).length;

  return (
    <Stack gap={20} style={{ padding: 20, maxWidth: 1120 }}>
      <Stack gap={6}>
        <H1>Budgeted exclusive-drop mix sweep</H1>
        <Text tone="secondary">
          B2 vs B4 · c16 · warmup 300s · duration 900s · Ministral-3-8B ·
          FreeInference→WEKA 100 sessions. B4 now frees at most 2× new primary
          stores/step under occupancy ≥ 0.85 (no whole-class drain). Source:
          benchmarks/mix-sweep-budgeted/results_bundle.json (10/10 cells).
        </Text>
      </Stack>

      <Callout
        tone={winsFleet > 0 ? "warning" : "danger"}
        title="Headline"
      >
        Fleet TTFT median favors B2 on {5 - winsFleet}/5 mixes; gold median
        favors B4 on {winsGold}/5. True primary occupancy peaks at 1.0 on every
        cell (pressure is real). B4 exclusive-drops thousands of bronze/silver
        chunks under budget, cuts SSD writes on gold-heavy mixes, but gold still
        incurs large load_filter_skips (SSD invisible) and often a lower
        near-full external-hit fraction.
      </Callout>

      <Grid columns={4} gap={12}>
        <Stat label="Mixes (cells)" value="5 × 2" />
        <Stat
          label="Fleet wins (B4 ≤ B2 p50)"
          value={`${winsFleet}/5`}
          tone={winsFleet ? "success" : "danger"}
        />
        <Stat
          label="Gold wins (B4 ≤ B2 p50)"
          value={`${winsGold}/5`}
          tone={winsGold >= 3 ? "success" : "warning"}
        />
        <Stat label="Spill headroom" value="2.0×" />
      </Grid>

      <Divider />
      <H2>All mixes — fleet & gold TTFT</H2>
      <Text tone="secondary">
        Negative Δ means B4 faster. Occupancy is true primary fill
        (kv_offload_tiering_primary_occupancy_perc).
      </Text>
      <Table
        headers={[
          "Mix",
          "B2 p50",
          "B4 p50",
          "Δ fleet",
          "B2 gold",
          "B4 gold",
          "Δ gold",
          "B2 SSD GB",
          "B4 SSD GB",
          "B4 excl drops",
          "B4 filter skips",
        ]}
        rowTone={MIX_ORDER.map((m) => {
          const x = rowFor(m, "b2_baseline");
          const y = rowFor(m, "b4_tiered");
          return y.ttft_all.p50 <= x.ttft_all.p50
            ? ("success" as const)
            : ("danger" as const);
        })}
        rows={MIX_ORDER.map((m) => {
          const x = rowFor(m, "b2_baseline");
          const y = rowFor(m, "b4_tiered");
          return [
            MIX_LABELS[m].split(" ")[0],
            x.ttft_all.p50.toFixed(1),
            y.ttft_all.p50.toFixed(1),
            delta(y.ttft_all.p50, x.ttft_all.p50),
            x.ttft_gold!.p50.toFixed(1),
            y.ttft_gold!.p50.toFixed(1),
            delta(y.ttft_gold!.p50, x.ttft_gold!.p50),
            x.ssd_write_gb.toFixed(0),
            y.ssd_write_gb.toFixed(0),
            String(y.drop_chunks),
            String(sumRecord(y.filter_skips as Record<string, number>)),
          ];
        })}
      />

      <Card>
        <CardHeader trailing={<Text size="small" tone="secondary">Y = TTFT p50 (s)</Text>}>
          Fleet TTFT p50 by mix
        </CardHeader>
        <CardBody>
          <BarChart
            categories={MIX_ORDER.map((m) => MIX_LABELS[m].split(" ")[0])}
            series={[
              {
                name: "B2 baseline",
                data: MIX_ORDER.map((m) => rowFor(m, "b2_baseline").ttft_all.p50),
                tone: "neutral",
              },
              {
                name: "B4 budgeted",
                data: MIX_ORDER.map((m) => rowFor(m, "b4_tiered").ttft_all.p50),
                tone: "info",
              },
            ]}
            valueSuffix=" s"
            showValues
            height={260}
          />
        </CardBody>
      </Card>

      <Grid columns={2} gap={16}>
        <Card>
          <CardHeader trailing={<Text size="small" tone="secondary">Y = TTFT p50 (s)</Text>}>
            Gold TTFT p50 by mix
          </CardHeader>
          <CardBody>
            <BarChart
              categories={MIX_ORDER.map((m) => MIX_LABELS[m].split(" ")[0])}
              series={[
                {
                  name: "B2 gold",
                  data: MIX_ORDER.map(
                    (m) => rowFor(m, "b2_baseline").ttft_gold!.p50
                  ),
                  tone: "neutral",
                },
                {
                  name: "B4 gold",
                  data: MIX_ORDER.map(
                    (m) => rowFor(m, "b4_tiered").ttft_gold!.p50
                  ),
                  tone: "success",
                },
              ]}
              valueSuffix=" s"
              showValues
              height={240}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader trailing={<Text size="small" tone="secondary">Σ tiering_write_bytes</Text>}>
            SSD write volume (GB)
          </CardHeader>
          <CardBody>
            <BarChart
              categories={MIX_ORDER.map((m) => MIX_LABELS[m].split(" ")[0])}
              series={[
                {
                  name: "B2",
                  data: MIX_ORDER.map(
                    (m) => rowFor(m, "b2_baseline").ssd_write_gb
                  ),
                  tone: "neutral",
                },
                {
                  name: "B4",
                  data: MIX_ORDER.map((m) => rowFor(m, "b4_tiered").ssd_write_gb),
                  tone: "info",
                },
              ]}
              valueSuffix=" GB"
              showValues
              height={240}
            />
          </CardBody>
        </Card>
      </Grid>

      <Divider />
      <H2>Inspect one mix</H2>
      <Row gap={12} align="center">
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
        <Stat label="B2 TTFT p50" value={`${b2.ttft_all.p50.toFixed(1)}s`} />
        <Stat
          label="B4 TTFT p50"
          value={`${b4.ttft_all.p50.toFixed(1)}s`}
          tone={fleetDelta <= 0 ? "success" : "danger"}
        />
        <Stat
          label="Δ fleet (B4−B2)"
          value={delta(b4.ttft_all.p50, b2.ttft_all.p50)}
          tone={fleetDelta <= 0 ? "success" : "danger"}
        />
        <Stat
          label="Δ gold (B4−B2)"
          value={delta(b4.ttft_gold!.p50, b2.ttft_gold!.p50)}
          tone={goldDelta <= 0 ? "success" : "danger"}
        />
      </Grid>

      <Grid columns={4} gap={12}>
        <Stat
          label="Throughput B2→B4"
          value={`${b2.tok_s.toFixed(0)} → ${b4.tok_s.toFixed(0)} tok/s`}
        />
        <Stat
          label="Ext hit B2→B4"
          value={`${b2.ext_hit}% → ${b4.ext_hit}%`}
        />
        <Stat
          label="Occupancy peak"
          value={`B2 ${((b2.occ_peak ?? 0) * 100).toFixed(0)}% · B4 ${((b4.occ_peak ?? 0) * 100).toFixed(0)}%`}
        />
        <Stat
          label="B4 excl drops / LRU"
          value={`${b4.drop_chunks} / ${b4.evict_chunks}`}
        />
      </Grid>

      <Text tone="secondary">
        Measured reqs B2={b2.n} (g/s/b {b2.n_gold}/{b2.n_silver}/{b2.n_bronze}) ·
        B4={b4.n} ({b4.n_gold}/{b4.n_silver}/{b4.n_bronze}). Policy-req lines:
        B2={b2.policy_req_n}, B4={b4.policy_req_n}.
      </Text>

      <Grid columns={2} gap={16}>
        <Card>
          <CardHeader trailing={<Text size="small" tone="secondary">X = percentile · Y = s</Text>}>
            Fleet TTFT CDF
          </CardHeader>
          <CardBody>
            <LineChart
              categories={PCTS}
              series={[
                { name: "B2", data: curve(b2, "ttft_all"), tone: "neutral" },
                { name: "B4", data: curve(b4, "ttft_all"), tone: "info" },
              ]}
              valueSuffix=" s"
              beginAtZero
              height={240}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader trailing={<Text size="small" tone="secondary">X = percentile · Y = s</Text>}>
            End-to-end latency CDF
          </CardHeader>
          <CardBody>
            <LineChart
              categories={PCTS}
              series={[
                { name: "B2", data: curve(b2, "lat_all"), tone: "neutral" },
                { name: "B4", data: curve(b4, "lat_all"), tone: "info" },
              ]}
              valueSuffix=" s"
              beginAtZero
              height={240}
            />
          </CardBody>
        </Card>
      </Grid>

      <H3>Per-tier TTFT CDFs</H3>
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
                  { name: "B2", data: curve(b2, field), tone: "neutral" },
                  { name: "B4", data: curve(b4, field), tone },
                ]}
                valueSuffix=" s"
                beginAtZero
                height={220}
              />
            </CardBody>
          </Card>
        ))}
      </Grid>

      <H3>Policy artifacts (this mix)</H3>
      <Grid columns={2} gap={16}>
        <Card>
          <CardHeader>Exclusive drops vs LRU evictions (chunks)</CardHeader>
          <CardBody>
            <BarChart
              categories={["Excl drops", "LRU evicts"]}
              series={[
                {
                  name: "B2",
                  data: [b2.drop_chunks, b2.evict_chunks],
                  tone: "neutral",
                },
                {
                  name: "B4",
                  data: [b4.drop_chunks, b4.evict_chunks],
                  tone: "info",
                },
              ]}
              showValues
              height={220}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader trailing={<Text size="small" tone="secondary">priority 0/1/2</Text>}>
            B4 exclusive drops by store priority
          </CardHeader>
          <CardBody>
            <BarChart
              categories={["Bronze (0)", "Silver (1)", "Gold (2)"]}
              series={[
                {
                  name: "Dropped chunks",
                  data: [
                    (b4.excl_drops as Record<string, number>)["0"] ?? 0,
                    (b4.excl_drops as Record<string, number>)["1"] ?? 0,
                    (b4.excl_drops as Record<string, number>)["2"] ?? 0,
                  ],
                  tone: "warning",
                },
              ]}
              showValues
              height={220}
            />
          </CardBody>
        </Card>
      </Grid>

      <Grid columns={3} gap={12}>
        <Stat
          label="B4 load_filter_skips (gold)"
          value={String(
            (b4.filter_skips as Record<string, number>)["2"] ?? 0
          )}
          tone="warning"
        />
        <Stat
          label="Gold near-full hit frac (B4)"
          value={
            b4Gold
              ? `${(b4Gold.near_full_hit_frac * 100).toFixed(0)}%`
              : "—"
          }
        />
        <Stat
          label="Gold recompute tokens sum (B4)"
          value={b4Gold ? String(b4Gold.recompute_tokens_sum) : "—"}
        />
      </Grid>

      <Callout tone="info" title="Reading KV_POLICY_REQ on B2">
        B2 injects x-tier labels only — no kv_eviction_priority — so all B2
        policy-req lines land under priority 0. Per-tier TTFT above uses the
        client session→tier map. Gold hit/recompute stats are meaningful on B4
        (priority 2).
      </Callout>

      <Card>
        <CardHeader>Hit / recompute by request priority (B4)</CardHeader>
        <CardBody>
          <Table
            headers={[
              "Priority",
              "n req",
              "ext hit p50",
              "near-full ≥95%",
              "recompute p50",
              "recompute Σ",
              "filter skips Σ",
            ]}
            rows={["0", "1", "2"].map((p) => {
              const r = (b4.policy_req as Record<string, any>)[p];
              if (!r || !r.n) {
                return [p === "0" ? "bronze" : p === "1" ? "silver" : "gold", "0", "—", "—", "—", "—", "—"];
              }
              const name = p === "0" ? "bronze" : p === "1" ? "silver" : "gold";
              return [
                name,
                String(r.n),
                r.ext_hit_ratio_p50.toFixed(3),
                `${(r.near_full_hit_frac * 100).toFixed(0)}%`,
                r.recompute_tokens_p50.toFixed(0),
                String(r.recompute_tokens_sum),
                String(r.load_filter_skips_sum),
              ];
            })}
          />
        </CardBody>
      </Card>

      <Grid columns={2} gap={16}>
        <Card>
          <CardHeader>Churn: CPU store vs SSD write (GB)</CardHeader>
          <CardBody>
            <BarChart
              categories={["CPU store", "SSD write"]}
              series={[
                {
                  name: "B2",
                  data: [b2.cpu_store_gb, b2.ssd_write_gb],
                  tone: "neutral",
                },
                {
                  name: "B4",
                  data: [b4.cpu_store_gb, b4.ssd_write_gb],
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
          <CardHeader>Promo / cascade peaks</CardHeader>
          <CardBody>
            <BarChart
              categories={["Promo peak", "Cascade peak"]}
              series={[
                {
                  name: "B2",
                  data: [b2.promo_peak ?? 0, b2.cascade_peak ?? 0],
                  tone: "neutral",
                },
                {
                  name: "B4",
                  data: [b4.promo_peak ?? 0, b4.cascade_peak ?? 0],
                  tone: "danger",
                },
              ]}
              showValues
              height={220}
            />
          </CardBody>
        </Card>
      </Grid>

      <Divider />
      <H2>Insights</H2>
      <Stack gap={8}>
        <Text>
          1. Pressure was real this run: true occupancy peaks at 100% on every
          mix for both policies. The earlier “CPU half-empty” reading was the
          wrong gauge (usage excludes evictable ready chunks).
        </Text>
        <Text>
          2. Budgeted drop is active: B4 exclusive-drop chunk counts are
          thousands per mix (bronze preferred, then silver; gold drops = 0),
          while B2 shows 0 exclusive drops and relies on LRU (often more LRU
          chunks than B4).
        </Text>
        <Text>
          3. Fleet median TTFT still usually favors B2 (+3 to +6 s on four
          mixes). Only 30/30/40 is a slight B4 fleet win (−0.8 s). SSD write
          savings remain large on gold-heavy mixes (e.g. 435→125 GB on
          40/20/40).
        </Text>
        <Text>
          4. Gold is mixed, not uniformly protected: gold median improves on
          10/70/20 (−3.0 s), 50/20/30 (−1.2 s), 30/30/40 (−0.4 s), but regresses
          on 40/20/40 (+3.0 s) and slightly on 60/20/20 (+0.8 s). Differentiation
          exists, but not enough to carry the fleet.
        </Text>
        <Text>
          5. Gold load_filter_skips are large on gold-heavy mixes (11k–12k chunk
          skips). That matches empty kv_load_tiers: after bronze/silver CPU
          copies are dropped, gold cannot promote shared SSD-resident blocks and
          those lookups become skips → recompute pressure, visible as lower
          near-full hit fractions (~32–35% on 40–60% gold mixes).
        </Text>
        <Text>
          6. Your pushback on shared-prefix protection is partially validated:
          exclusive drops never list priority-2 chunks. The remaining gold pain
          is the SSD-blind load path after lower-tier exclusive drops, not
          gold being dropped from CPU.
        </Text>
        <Text>
          7. Silver-heavy 10/70/20 is the most interesting trade: gold TTFT
          improves and tok/s rises (20637→21900), but fleet p50 still +4.2 s —
          silver/bronze pay for gold’s win.
        </Text>
      </Stack>

      <Spacer />
      <H3>Method notes</H3>
      <Stack gap={4}>
        <Text tone="secondary">
          B2 = tier-blind LRU, cascade all tiers. B4 = tiered_lru +
          exclusive write-through for bronze/silver + budgeted drop at 0.85 with
          headroom_factor=2.0. Client tier splits use the sticky session→tier map.
        </Text>
        <Text tone="secondary">
          Open detail: whether allowing gold to load (but not store) SSD for
          shared prefixes would close the filter-skip / recompute gap without
          giving up gold’s CPU-only residency for gold-owned blocks.
        </Text>
      </Stack>
    </Stack>
  );
}
