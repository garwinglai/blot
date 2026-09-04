import { formatCurrency } from "./utils";
import { objectiveFamily } from "./funnelStages";

/**
 * The objective-aware headline efficiency metric, used on ad set / ad cards AND
 * the ad sets table. Sales → ROAS, lead-gen → cost per lead, traffic → cost per
 * click, else cost per result. One classifier feeds the label, the raw sortable
 * value, and the formatted display, so every surface decides once.
 *
 * Expects a transformed insights object (spend/costPerResult/cpc in cents,
 * purchaseRoas a number).
 */
const HEADLINE_LABEL = {
  sales: "ROAS",
  leads: "Cost / lead",
  traffic: "Cost / click",
  default: "Cost / result",
};

// Only sales / leads / traffic get a bespoke headline metric here; awareness,
// engagement and app promotion all read as generic cost per result.
function classifyObjective(objective) {
  const family = objectiveFamily(objective);
  return family in HEADLINE_LABEL ? family : "default";
}

export function objectiveMetricLabel(objective) {
  return HEADLINE_LABEL[classifyObjective(objective)];
}

const RESULT_LABEL = {
  sales: "Purchases",
  leads: "Leads",
  traffic: "Link clicks",
  default: "Results",
};

// What the "result" count actually is for this objective — purchases, leads,
// link clicks, or generic results.
export function objectiveResultLabel(objective) {
  return RESULT_LABEL[classifyObjective(objective)];
}

// Raw, sortable value behind the headline metric — ROAS as a number, costs in
// cents. 0/missing collapses to null so it sorts and renders as "no data yet".
export function objectiveMetricValue(insights, objective) {
  const i = insights || {};
  switch (classifyObjective(objective)) {
    case "sales":
      return i.purchaseRoas || null;
    case "traffic":
      return i.cpc || null;
    default: // leads + default both use cost per result
      return i.costPerResult || null;
  }
}

// Formatted { label, value } for cards and the table efficiency cell.
// `currency` is the ad account's — every non-ROAS headline here is money.
export function objectiveHeadline(insights, objective, currency = "USD") {
  const kind = classifyObjective(objective);
  const raw = objectiveMetricValue(insights, objective);
  const value = raw == null ? "—" : kind === "sales" ? `${raw.toFixed(2)}x` : formatCurrency(raw, currency);
  return { label: HEADLINE_LABEL[kind], value };
}
