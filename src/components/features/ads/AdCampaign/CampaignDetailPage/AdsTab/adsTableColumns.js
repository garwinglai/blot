import { objectiveMetricLabel, objectiveMetricValue, isSwitchedOn } from "../shared";

// Column definitions for the Ads table (sort/filter) — must match the header and
// the cells in AdRow. Built per-objective so the efficiency column reads ROAS for
// sales, cost per lead/click otherwise (same rule the card uses).
export function buildAdsColumns(objective) {
  return [
    { id: "name", label: "Ad name", align: "left", accessor: (ad) => ad.name || "", filterable: true, sortable: true },
    // ⚠️ SORTS THE SWITCH, NOT THE DELIVERY. See the same note on the ad sets
    // columns: the cell shows On/Off, so that is what the sort has to order by.
    { id: "status", label: "Status", align: "left", accessor: (ad) => (isSwitchedOn(ad) ? "On" : "Off"), filterable: true, sortable: true, filterType: "select" },
    { id: "spend", label: "Spend", align: "right", accessor: (ad) => ad.insights?.spend ?? null, sortable: true },
    { id: "efficiency", label: objectiveMetricLabel(objective), align: "right", accessor: (ad) => objectiveMetricValue(ad.insights, objective), sortable: true },
    { id: "frequency", label: "Frequency", align: "right", accessor: (ad) => (ad.insights?.frequency != null ? Number(ad.insights.frequency) : null), sortable: true },
    { id: "ctr", label: "CTR", align: "right", accessor: (ad) => (ad.insights?.ctr != null ? Number(ad.insights.ctr) : null), sortable: true },
    { id: "impressions", label: "Impressions", align: "right", accessor: (ad) => ad.insights?.impressions ?? null, sortable: true },
    { id: "reach", label: "Reach", align: "right", accessor: (ad) => ad.insights?.reach ?? null, sortable: true },
    { id: "clicks", label: "Clicks", align: "right", accessor: (ad) => ad.insights?.clicks ?? null, sortable: true },
    { id: "conversions", label: "Results", align: "right", accessor: (ad) => ad.insights?.conversions ?? null, sortable: true },
  ];
}
