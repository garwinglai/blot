import { objectiveMetricLabel, objectiveMetricValue, isSwitchedOn } from "../shared";

// Column definitions for Ad Sets (sort/filter) — must match the header and the
// cells in AdSetRow. Built per-objective so the efficiency column reads ROAS for
// sales, cost per lead/click otherwise (same rule the card uses).
export function buildAdsetsColumns(objective) {
  return [
    { id: "name", label: "Ad set name", accessor: (a) => a.name || "", filterable: true, sortable: true },
    // ⚠️ SORTS THE SWITCH, NOT THE DELIVERY. The column shows On/Off, so sorting
    // it by Meta's effective status would order the rows by a value that is not
    // on screen — "Campaign Paused" and "Paused" landing apart while both read
    // Off. Descending puts On first, which is the question people open this on.
    { id: "status", label: "Status", accessor: (a) => (isSwitchedOn(a) ? "On" : "Off"), filterable: true, sortable: true, filterType: "select" },
    { id: "budget", label: "Budget", accessor: (a) => a.dailyBudget ?? a.lifetimeBudget ?? null, sortable: true },
    { id: "spend", label: "Spend", accessor: (a) => a.insights?.spend ?? null, sortable: true },
    { id: "efficiency", label: objectiveMetricLabel(objective), accessor: (a) => objectiveMetricValue(a.insights, objective), sortable: true },
    { id: "frequency", label: "Frequency", accessor: (a) => (a.insights?.frequency != null ? Number(a.insights.frequency) : null), sortable: true },
    { id: "ctr", label: "CTR", accessor: (a) => (a.insights?.ctr != null ? Number(a.insights.ctr) : null), sortable: true },
    { id: "impressions", label: "Impressions", accessor: (a) => a.insights?.impressions ?? null, sortable: true },
    { id: "reach", label: "Reach", accessor: (a) => a.insights?.reach ?? null, sortable: true },
    { id: "clicks", label: "Clicks", accessor: (a) => a.insights?.clicks ?? null, sortable: true },
    { id: "results", label: "Results", accessor: (a) => a.insights?.conversions ?? null, sortable: true },
  ];
}
