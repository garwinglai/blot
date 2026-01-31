// Column definitions for the Ads table
export const ADS_COLUMNS = [
  { id: "adsetName", label: "Ad Set", align: "left", accessor: (ad) => ad.adsetName || "", filterable: true, sortable: true },
  { id: "name", label: "Ad", align: "left", accessor: (ad) => ad.name, filterable: true, sortable: true },
  { id: "status", label: "Status", align: "left", accessor: (ad) => ad.status, filterable: true, sortable: true, filterType: "select" },
  { id: "spend", label: "Spend", align: "right", accessor: (ad) => ad.insights?.spend || 0, sortable: true },
  { id: "results", label: "Results", align: "right", accessor: (ad) => ad.insights?.conversions || 0, sortable: true },
  { id: "ctr", label: "CTR", align: "right", accessor: (ad) => ad.insights?.ctr || 0, sortable: true },
  { id: "clicks", label: "Clicks", align: "right", accessor: (ad) => ad.insights?.clicks || 0, sortable: true },
];
