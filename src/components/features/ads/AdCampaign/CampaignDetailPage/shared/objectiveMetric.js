import { formatCurrency } from "./utils";

/**
 * The objective-aware headline efficiency metric, used on ad set / ad cards AND
 * the ad sets table. Sales → ROAS, lead-gen → cost per lead, traffic → cost per
 * click, else cost per result. One classifier feeds the label, the raw sortable
 * value, and the formatted display, so every surface decides once.
 *
 * Expects a transformed insights object (spend/costPerResult/cpc in cents,
 * purchaseRoas a number).
 */
function classifyObjective(objective) {
  const o = (objective || "").toLowerCase();
  if (/sale|conversion|purchase|ecommerce|catalog/.test(o)) return "sales";
  if (/lead/.test(o)) return "leads";
  if (/traffic|link|visit/.test(o)) return "traffic";
  return "default";
}

const HEADLINE_LABEL = {
  sales: "ROAS",
  leads: "Cost / lead",
  traffic: "Cost / click",
  default: "Cost / result",
};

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
export function objectiveHeadline(insights, objective) {
  const kind = classifyObjective(objective);
  const raw = objectiveMetricValue(insights, objective);
  const value = raw == null ? "—" : kind === "sales" ? `${raw.toFixed(2)}x` : formatCurrency(raw);
  return { label: HEADLINE_LABEL[kind], value };
}
