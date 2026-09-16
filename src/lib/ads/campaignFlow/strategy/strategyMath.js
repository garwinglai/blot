/**
 * The numbers a strategy commits to, computed in code so Blot never states one it made.
 *
 * Input is the proposed strategy plus the campaign priced for ITS objective and budget.
 * Output is what the blueprint quotes: spend per ad, results over the test, when
 * learning can finish, whether each ad gets enough results to read on its own,
 * break-even after the offer, and the scale and pause lines. Pure.
 */
import { MIN_CONVERSIONS_PER_AD } from "@/lib/ads/business/computeTestSize";
import { budgetAtCost } from "@/lib/ads/business/priceCampaign";
import { buildScalePauseRules } from "@/lib/ads/business/buildScalePauseRules";
import { computeOfferImpact } from "@/lib/ads/strategy/offerImpact";
import { toMetaObjective } from "@/lib/ads/business/objectiveMapping";
import { daysToResults, daysToViews, VIEWS_TO_COMPARE } from "../research/testReads";

const DAY_MS = 86400000;
const addDays = (iso, days) => new Date(Date.parse(iso) + days * DAY_MS).toISOString().slice(0, 10);

/** What a lead can cost and still pay: its stated worth, else a sale's worth times the close rate, at the margin kept. */
function leadBreakEven(strategy, perSaleCents, revenueCents) {
  if (!perSaleCents) return null;
  if (strategy.lead_value_cents > 0 && revenueCents > 0) return Math.round(strategy.lead_value_cents * (perSaleCents / revenueCents));
  return strategy.close_rate_pct > 0 ? Math.round(perSaleCents * (strategy.close_rate_pct / 100)) : null;
}

export function computeStrategyMath({ strategy, priced, product, nowIso, delivery = null }) {
  const adCount = strategy.ads.length;
  const angleCount = new Set(strategy.ads.map((a) => a.angle.trim().toLowerCase())).size;
  const budget = strategy.daily_budget_cents;
  // The goal is Blot's call from the evidence (checkStrategy holds it to evidence that
  // exists), and every figure below is sized from it, so the blueprint and its numbers
  // rest on the same cost. The category projection stays alongside for comparison.
  const cost = strategy.goal_cost_per_result_cents > 0 ? strategy.goal_cost_per_result_cents : priced?.projected?.cents || null;
  const start = addDays(nowIso || new Date().toISOString(), 1);

  // The offer moves break-even by a ratio, applied to the priced figure so a price that
  // includes tax stays netted of it.
  const offer = strategy.offer ? computeOfferImpact({ product, offer: strategy.offer }) : null;
  const offerRatio = offer?.applied && offer.before.break_even_cents > 0 ? offer.after.break_even_cents / offer.before.break_even_cents : 1;
  const perSaleBefore = priced?.break_even_per_sale_cents ?? null;
  const perSaleAfter = perSaleBefore ? Math.round(perSaleBefore * offerRatio) : null;
  const perResultAfter = strategy.objective === "SALES" ? perSaleAfter
    : strategy.objective === "LEADS" ? leadBreakEven(strategy, perSaleAfter, priced?.revenue_per_order_cents)
      : null;

  const resultsOver = (days) => (cost ? Math.floor((budget * days) / cost) : null);
  const resultsOverTest = resultsOver(strategy.duration_days);
  const perAdResults = resultsOverTest == null ? null : Math.floor(resultsOverTest / adCount);
  // The alternatives, so a length and an ad count are argued against what else the budget buys.
  const lengths = [...new Set([14, 28, 60, 90, strategy.duration_days])].sort((a, b) => a - b);
  const adCounts = [...new Set([1, 2, 3, 4, 6, adCount])].sort((a, b) => a - b);
  // Learning is read at the goal too, so the floor, the weekly count and the dates all
  // describe the campaign the blueprint argues for rather than the projection it set aside.
  const atGoal = budgetAtCost({ dailyBudgetCents: budget, costCents: cost });
  const learningDays = atGoal.days_to_learning_events;
  // What the test plan plays against each other, and when each side can be judged.
  const compares = strategy.test_plan?.compares;
  const sides = compares === "angles" ? angleCount : compares === "ads" ? adCount : 1;
  // What it costs to be seen decides the views read, and it follows the same evidence the
  // goal rests on: a blueprint that prices results off this account and views off a
  // category estimate describes two different campaigns. Whether a thin account history is
  // worth resting on is Blot's call, made once, in goal_cost_basis.
  const onAccount = strategy.goal_cost_basis === "account_delivery";
  const cpm = (onAccount ? delivery?.cpm_cents : priced?.projected?.cpm_cents)
    || priced?.projected?.cpm_cents || delivery?.cpm_cents || null;

  const rules = buildScalePauseRules({
    targetCpaCents: perSaleAfter,
    breakEvenPerResultCents: perResultAfter,
    expectedCpaCents: cost,
    objective: toMetaObjective(strategy.objective),
  });

  return {
    ad_count: adCount,
    angle_count: angleCount,
    per_ad_daily_cents: Math.floor(budget / adCount),
    goal_cost_cents: cost,
    goal_cost_basis: strategy.goal_cost_basis || null,
    projected_cost_cents: priced?.projected?.cents || null,
    projected_range_cents: priced?.projected?.range || null,
    projection_source: priced?.projected?.source || null,
    cpm_cents: cpm,
    cpm_basis: cpm == null ? null : cpm === delivery?.cpm_cents && (onAccount || !priced?.projected?.cpm_cents) ? "account_delivery" : "category_estimate",
    weekly_results: atGoal.weekly_results,
    clears_learning: atGoal.clears_learning,
    results_over_test: resultsOverTest,
    results_per_ad: perAdResults,
    each_ad_readable: perAdResults == null ? null : perAdResults >= MIN_CONVERSIONS_PER_AD,
    min_results_per_ad: MIN_CONVERSIONS_PER_AD,
    days_until_each_ad_readable: cost ? Math.ceil((adCount * MIN_CONVERSIONS_PER_AD * cost) / budget) : null,
    results_by_test_length_days: cost ? Object.fromEntries(lengths.map((d) => [d, resultsOver(d)])) : null,
    results_per_ad_by_ad_count: resultsOverTest == null ? null : Object.fromEntries(adCounts.map((n) => [n, Math.floor(resultsOverTest / n)])),
    sides_compared: sides,
    results_per_side: resultsOverTest == null ? null : Math.floor(resultsOverTest / sides),
    days_until_results_call: daysToResults({ budgetCents: budget, costCents: cost, sides }),
    views_per_side: cpm ? Math.floor((budget * strategy.duration_days * 1000) / cpm / sides) : null,
    min_views_to_compare: VIEWS_TO_COMPARE,
    days_until_views_call: daysToViews({ budgetCents: budget, cpmCents: cpm, sides }),
    learning_floor_daily_cents: atGoal.learning_floor_daily_cents,
    learning_days: learningDays,
    budget_verdict_at_goal: atGoal.budget_verdict,
    start_date: start,
    learning_read_date: learningDays ? addDays(start, learningDays) : null,
    decision_date: addDays(start, strategy.duration_days),
    break_even_per_sale_cents: perSaleAfter,
    break_even_per_result_cents: perResultAfter,
    offer_moves_break_even_cents: offer?.applied && perSaleBefore ? perSaleAfter - perSaleBefore : null,
    scale_below_cents: rules.scaling_rules[0]?.cpa_threshold_cents ?? null,
    pause_above_cents: rules.pausing_rules.find((r) => r.id === "pause_break_even")?.cpa_threshold_cents ?? null,
    rules_unavailable_reason: rules.rules_unavailable_reason || null,
  };
}
