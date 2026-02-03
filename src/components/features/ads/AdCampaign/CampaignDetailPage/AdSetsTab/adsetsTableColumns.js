// Column definitions for Ad Sets (sort/filter) — must match AdSetRow table columns
export const ADSETS_COLUMNS = [
  { id: "name", label: "Ad set name", accessor: (adset) => adset.name || "", filterable: true, sortable: true },
  { id: "status", label: "Status", accessor: (adset) => adset.status || "", filterable: true, sortable: true, filterType: "select" },
  { id: "spend", label: "Spend", accessor: (adset) => adset.insights?.spend ?? null, sortable: true },
  { id: "costPerResult", label: "Cost/Result", accessor: (adset) => adset.insights?.costPerResult ?? null, sortable: true },
  { id: "frequency", label: "Frequency", accessor: (adset) => (adset.insights?.frequency != null ? Number(adset.insights.frequency) : null), sortable: true },
  {
    id: "resultsPct",
    label: "Results %",
    accessor: (adset) =>
      adset.insights?.clicks > 0 && adset.insights?.conversions != null
        ? (adset.insights.conversions / adset.insights.clicks) * 100
        : null,
    sortable: true,
  },
  { id: "ctr", label: "CTR", accessor: (adset) => (adset.insights?.ctr != null ? Number(adset.insights.ctr) : null), sortable: true },
  { id: "impressions", label: "Impressions", accessor: (adset) => adset.insights?.impressions ?? null, sortable: true },
  { id: "reach", label: "Reach", accessor: (adset) => adset.insights?.reach ?? null, sortable: true },
  { id: "clicks", label: "Clicks", accessor: (adset) => adset.insights?.clicks ?? null, sortable: true },
  { id: "results", label: "Results", accessor: (adset) => adset.insights?.conversions ?? null, sortable: true },
];
