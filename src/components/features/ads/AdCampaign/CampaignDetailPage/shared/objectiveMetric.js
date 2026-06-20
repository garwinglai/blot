import { formatCurrency } from "./utils";

/**
 * The objective-aware headline efficiency metric, used on ad set and ad cards.
 * Sales → ROAS, lead-gen → cost per lead, traffic → cost per click, else cost
 * per result. One rule applied everywhere so the user learns it once.
 *
 * Expects a transformed insights object (spend/costPerResult/cpc in cents,
 * purchaseRoas a number).
 */
export function objectiveHeadline(insights, objective) {
  const o = (objective || "").toLowerCase();
  const i = insights || {};

  if (/sale|conversion|purchase|ecommerce|catalog/.test(o)) {
    return { label: "ROAS", value: i.purchaseRoas ? `${i.purchaseRoas.toFixed(2)}x` : "—" };
  }
  if (/lead/.test(o)) {
    return { label: "Cost / lead", value: i.costPerResult ? formatCurrency(i.costPerResult) : "—" };
  }
  if (/traffic|link|visit/.test(o)) {
    return { label: "Cost / click", value: i.cpc ? formatCurrency(i.cpc) : "—" };
  }
  return { label: "Cost / result", value: i.costPerResult ? formatCurrency(i.costPerResult) : "—" };
}
