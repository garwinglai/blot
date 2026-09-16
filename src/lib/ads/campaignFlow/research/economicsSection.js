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

const ESTIMATE_BASIS = {
  searched: "a category estimate built from benchmark pages fetched for this segment, each linked below",
  recalled: "a category estimate from the model's memory, because the search couldn't back it; no page was checked",
};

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
    revenue_per_order_display: money(priced.revenue_per_order_cents),
    break_even_per_sale_display: money(priced.break_even_per_sale_cents),
    break_even_per_result_display: money(priced.break_even_per_result_cents),
    projected_cost_display: money(cost),
    projected_range_display: range?.low > 0 && range?.high > 0 ? `${money(range.low)} to ${money(range.high)}` : null,
    projected_cost_from: ESTIMATE_BASIS[priced.projected?.estimate_basis] || null,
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
