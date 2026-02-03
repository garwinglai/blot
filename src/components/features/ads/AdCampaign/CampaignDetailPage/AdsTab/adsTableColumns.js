// Column definitions for the Ads table (must match metrics shown on AdCard and table)
export const ADS_COLUMNS = [
  { id: "name", label: "Ad name", align: "left", accessor: (ad) => ad.name || "", filterable: true, sortable: true },
  { id: "status", label: "Status", align: "left", accessor: (ad) => ad.status || "", filterable: true, sortable: true, filterType: "select" },
  { id: "spend", label: "Spend", align: "right", accessor: (ad) => ad.insights?.spend || 0, sortable: true },
  { id: "costPerResult", label: "Cost/Result", align: "right", accessor: (ad) => ad.insights?.costPerResult || 0, sortable: true },
  { id: "frequency", label: "Frequency", align: "right", accessor: (ad) => (ad.insights?.frequency != null ? Number(ad.insights.frequency) : null), sortable: true },
  { id: "ctr", label: "CTR", align: "right", accessor: (ad) => ad.insights?.ctr || 0, sortable: true },
  { id: "convPct", label: "Conv %", align: "right", accessor: (ad) => (ad.insights?.clicks > 0 && ad.insights?.conversions != null ? (ad.insights.conversions / ad.insights.clicks) * 100 : null), sortable: true },
  { id: "impressions", label: "Impressions", align: "right", accessor: (ad) => ad.insights?.impressions ?? null, sortable: true },
  { id: "reach", label: "Reach", align: "right", accessor: (ad) => ad.insights?.reach ?? null, sortable: true },
  { id: "clicks", label: "Clicks", align: "right", accessor: (ad) => ad.insights?.clicks ?? null, sortable: true },
  { id: "conversions", label: "Results", align: "right", accessor: (ad) => ad.insights?.conversions ?? null, sortable: true },
];
