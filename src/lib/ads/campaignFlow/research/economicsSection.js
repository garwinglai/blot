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
import { describeTestReads } from "./testReads";

const NOUN = { SALES: "sale", LEADS: "lead", TRAFFIC: "visit" };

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

/**
 * Where a projected cost came from, said IN THE SAME STRING as the number.
 *
 * ⚠️ IT USED TO BE A FIELD OF ITS OWN AND THAT IS NOT ENOUGH. `projected_cost_from` sat one
 * line under `projected cost: $94` in the prompt, and a model reading a labelled number
 * quotes the number. Live 2026-09-19: the unit-economics question told the owner "a lead
 * that costs $94 to acquire" with nothing saying where $94 came from. It was their first
 * sight of a number about their own business and it read as invented.
 *
 * So it is one sentence, the way `learning_floor_basis` and `budget_basis` already are:
 * quoting it IS the explanation, and a figure that cannot be lifted without its basis is
 * the only version of this rule that survives a model in a hurry. Written owner-facing, in
 * plain words, because Blot will often say it more or less as it stands.
 */
function projectedCostBasis({ costDisplay, rangeDisplay, noun, source, estimateBasis }) {
  if (!costDisplay) return null;
  // ⚠️ THE RANGE RIDES ALONG, for the same reason the basis does: left as its own field it
  // is one more figure that can be lifted without anything saying where it came from. It
  // also carries the uncertainty better than the point estimate does.
  const per = `${costDisplay} per ${noun}${rangeDisplay ? ` (anywhere from ${rangeDisplay})` : ""}`;
  if (source === "owner_reported") return `${per} is the figure they told you their ads cost today.`;
  if (source === "own_history") return `${per} is what this account's own ads have actually cost, so it is their real number.`;
  if (source === "blend") {
    return `${per} is part what this account's own ads have cost and part what this kind of business typically pays. It is a starting point to test against, not a measured number.`;
  }
  return estimateBasis === "recalled"
    ? `${per} is a typical cost for this kind of business, not anything measured on their account. No benchmark report backed it, so treat it as a rough starting point the test is there to replace.`
    : `${per} is a typical cost for this kind of business, taken from benchmark reports for this category. It is not measured on their account, so it is a starting point the test is there to replace.`;
}

/** Every source behind the estimate, once each, as "name (year): link", so Blot can cite it and the owner can open it. */
function benchmarkSources(sources) {
  const all = ["cpm", "ctr", "cvr"].flatMap((k) => sources?.[k] || []);
  const seen = new Set();
  return all.flatMap((s) => {
    const line = `${s.name}${s.year ? ` (${s.year})` : ""}${s.url ? `: ${s.url}` : ""}`;
    if (!s?.name || seen.has(line)) return [];
    seen.add(line);
    return [line];
  });
}

export function buildEconomicsOption(priced, { currency = "USD" } = {}) {
  const money = (c) => (c > 0 ? formatMoney(c, currency) : null);
  const noun = resultNoun(priced.objective);
  const cost = priced.projected?.cents || null;
  const range = priced.projected?.range;

  return {
    ...priced,
    result_noun: noun,
    // A subscription priced on its saved lifetime value says so (productSection's lifetimeLabels).
    ...(priced.revenue_basis === "stated_ltv" || priced.revenue_basis === "customer_value"
      ? { lifetime_value_per_customer_display: money(priced.revenue_per_order_cents), break_even_per_customer_display: money(priced.break_even_per_sale_cents) }
      : { revenue_per_order_display: money(priced.revenue_per_order_cents), break_even_per_sale_display: money(priced.break_even_per_sale_cents) }),
    break_even_per_result_display: money(priced.break_even_per_result_cents),
    projected_cost_display: money(cost),
    projected_range_display: range?.low > 0 && range?.high > 0 ? `${money(range.low)} to ${money(range.high)}` : null,
    // ⚠️ ONE FIELD, NOT TWO. The bare `projected_cost_from` phrase this replaced could be
    // read without the number and the number read without it, which is what happened.
    projected_cost_basis: projectedCostBasis({
      costDisplay: money(cost),
      rangeDisplay: range?.low > 0 && range?.high > 0 ? `${money(range.low)} to ${money(range.high)}` : null,
      noun, source: priced.projected?.source, estimateBasis: priced.projected?.estimate_basis,
    }),
    benchmark_sources: benchmarkSources(priced.projected?.sources),
    learning_floor_display: money(priced.learning_floor_daily_cents),
    daily_budget_display: money(priced.daily_budget_cents),
    learning_floor_basis: cost && priced.learning_floor_daily_cents
      ? `At a ${money(cost)} goal per ${noun}, ${money(priced.learning_floor_daily_cents)} a day aims for the ${LEARNING_EVENTS_PER_WEEK} ${noun}s a week Meta needs to finish learning.`
      : null,
    budget_basis: cost && priced.daily_budget_cents > 0
      ? `At a ${money(cost)} goal per ${noun}, ${money(priced.daily_budget_cents)} a day aims for about ${priced.weekly_results} ${noun}s a week.`
      : null,
    what_this_budget_can_learn: describeTestReads({ budgetCents: priced.daily_budget_cents, costCents: cost, cpmCents: priced.projected?.cpm_cents, noun, currency }),
  };
}

/** Signups, trials, bookings and calls are all leads: none of them is a paying customer yet. */
const LEAD_GOAL = /\b(leads?|sign ?ups?|signing up|trials?|book(ing)?s?|calls?|demos?|quotes?|inquir|enquir|regist|waitlist|appointments?|consult)/i;

/** Before anything is priced: a lead campaign is the kind they named, the only kind the product runs, or what their goal describes. */
export function leadsLikelyFor({ objective = null, productType = null, goal = null } = {}) {
  const candidates = candidateObjectives(objective, productType);
  return candidates.includes("LEADS") && (candidates.length === 1 || LEAD_GOAL.test(goal || ""));
}

/**
 * A lead's worth, and where leads land, are asked for when a lead campaign is what they
 * want, or the only one that could run. Otherwise a sale campaign that priced fine can be
 * chosen without asking.
 */
export function buildEconomicsSection(options, { reason = "no_product", goal = null } = {}) {
  const priced = (options || []).filter(Boolean);
  if (!priced.length) return { priced: false, reason, options: [] };
  const wantsLeads = LEAD_GOAL.test(goal || "");
  const leadsLikely = priced.some((o) => o.objective === "LEADS")
    && (wantsLeads || !priced.some((o) => o.objective !== "LEADS" && o.priced));
  return {
    priced: priced.some((o) => o.priced),
    needs_lead_value: leadsLikely && priced.some((o) => o.needs_lead_value),
    leads_likely: leadsLikely,
    options: priced,
  };
}
