/**
 * The priced campaign, with every figure formatted and its arithmetic in words.
 *
 * A figure without its derivation is one the owner can only swallow or distrust, so
 * the learning floor and the weekly results arrive as sentences built from the same
 * numbers. Pure.
 */
import { formatMoney } from "@/lib/utils/money";
import { LEARNING_EVENTS_PER_WEEK } from "@/lib/ads/business/priceCampaign";

const NOUN = { SALES: "sale", LEADS: "lead" };

export function buildEconomicsSection(priced, { currency = "USD" } = {}) {
  if (!priced) return { priced: false, reason: "no_objective" };
  const money = (c) => (c > 0 ? formatMoney(c, currency) : null);
  const noun = NOUN[priced.objective] || "result";
  const cost = priced.projected?.cents || null;
  const range = priced.projected?.range;

  return {
    ...priced,
    result_noun: noun,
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
