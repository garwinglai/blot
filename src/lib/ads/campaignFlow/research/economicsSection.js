/**
 * The priced campaign, with every figure formatted and its arithmetic in words.
 *
 * A figure without its derivation is one the owner can only swallow or distrust, so
 * the learning floor and the weekly results arrive as sentences built from the same
 * numbers. When the owner has not named a campaign type, every type the product could
 * run is priced, so the strategy chooses between real numbers. Pure.
 */
import { formatMoney } from "@/lib/utils/money";
import { LEARNING_EVENTS_PER_WEEK } from "@/lib/ads/business/priceCampaign";

const NOUN = { SALES: "sale", LEADS: "lead" };

const BY_PRODUCT_TYPE = {
  physical_product: ["SALES"],
  digital_product: ["SALES"],
  service: ["LEADS"],
  subscription: ["SALES", "LEADS"],
};

/** The objectives worth pricing: the one the owner named, else what the product can run. */
export function candidateObjectives(objective, productType) {
  if (objective) return [objective];
  return BY_PRODUCT_TYPE[productType] || ["SALES", "LEADS"];
}

export const resultNoun = (objective) => NOUN[objective] || "result";

export function buildEconomicsOption(priced, { currency = "USD" } = {}) {
  const money = (c) => (c > 0 ? formatMoney(c, currency) : null);
  const noun = resultNoun(priced.objective);
  const cost = priced.projected?.cents || null;
  const range = priced.projected?.range;

  return {
    ...priced,
    result_noun: noun,
    revenue_per_order_display: money(priced.revenue_per_order_cents),
    break_even_per_sale_display: money(priced.break_even_per_sale_cents),
    break_even_per_result_display: money(priced.break_even_per_result_cents),
    projected_cost_display: money(cost),
    projected_range_display: range?.low > 0 && range?.high > 0 ? `${money(range.low)} to ${money(range.high)}` : null,
    learning_floor_display: money(priced.learning_floor_daily_cents),
    daily_budget_display: money(priced.daily_budget_cents),
    learning_floor_basis: cost && priced.learning_floor_daily_cents
      ? `${money(priced.learning_floor_daily_cents)} a day buys ${LEARNING_EVENTS_PER_WEEK} ${noun}s a week at ${money(cost)} each, which is what Meta needs to finish learning.`
      : null,
    budget_basis: cost && priced.daily_budget_cents > 0
      ? `${money(priced.daily_budget_cents)} a day at ${money(cost)} per ${noun} is about ${priced.weekly_results} ${noun}s a week.`
      : null,
  };
}

/**
 * A lead's worth is only worth asking for when a lead campaign is the one that can
 * be graded: if a sale campaign priced fine, the strategy can choose it without asking.
 */
export function buildEconomicsSection(options, { reason = "no_product" } = {}) {
  const priced = (options || []).filter(Boolean);
  if (!priced.length) return { priced: false, reason, options: [] };
  return {
    priced: priced.some((o) => o.priced),
    needs_lead_value: priced.some((o) => o.needs_lead_value) && !priced.some((o) => o.objective !== "LEADS" && o.priced),
    options: priced,
  };
}
