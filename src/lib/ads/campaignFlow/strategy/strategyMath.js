/**
 * The numbers a strategy commits to, computed in code so Blot never states one it made.
 *
 * Input is the proposed strategy plus the campaign priced for ITS objective and budget.
 * Output is what the blueprint quotes: spend per ad, how much data the watch window brings
 * in (results, views, per ad and per side), what each read needs, whether the budget clears
 * learning, break-even after the offer, and the scale and pause lines. A calculator, with no
 * dates: calls are made when the data gets there, which no date worked out from a goal
 * cost can know. Pure.
 */
import { MIN_CONVERSIONS_PER_AD } from "@/lib/ads/business/computeTestSize";
import { budgetAtCost } from "@/lib/ads/business/priceCampaign";
import { buildScalePauseRules } from "@/lib/ads/business/buildScalePauseRules";
import { computeOfferImpact } from "@/lib/ads/strategy/offerImpact";
import { toMetaObjective } from "@/lib/ads/business/objectiveMapping";
import { VIEWS_TO_COMPARE } from "../research/testReads";
import { projectResultsAtGoal, resultsPerCost } from "@/lib/ads/business/projectResultsAtGoal";
import { computePlanGoal } from "@/lib/ads/business/planGoal";

/** What a lead can cost and still pay: its stated worth, else a sale's worth times the close rate, at the margin kept. */
function leadBreakEven(strategy, perSaleCents, revenueCents) {
  if (!perSaleCents) return null;
  if (strategy.lead_value_cents > 0 && revenueCents > 0) return Math.round(strategy.lead_value_cents * (perSaleCents / revenueCents));
  return strategy.close_rate_pct > 0 ? Math.round(perSaleCents * (strategy.close_rate_pct / 100)) : null;
}

export function computeStrategyMath({ strategy, priced, product, delivery = null, pastUsed = null }) {
  const adCount = strategy.ads.length;
  const angleCount = new Set(strategy.ads.map((a) => a.angle.trim().toLowerCase())).size;
  const budget = strategy.daily_budget_cents;

  // The offer moves break-even by a ratio, applied to the priced figure so a price that
  // includes tax stays netted of it.
  const offer = strategy.offer ? computeOfferImpact({ product, offer: strategy.offer }) : null;
  const offerRatio = offer?.applied && offer.before.break_even_cents > 0 ? offer.after.break_even_cents / offer.before.break_even_cents : 1;
  const perSaleBefore = priced?.break_even_per_sale_cents ?? null;
  const perSaleAfter = perSaleBefore ? Math.round(perSaleBefore * offerRatio) : null;
  const perResultAfter = strategy.objective === "SALES" ? perSaleAfter
    : strategy.objective === "LEADS" ? leadBreakEven(strategy, perSaleAfter, priced?.revenue_per_order_cents)
      : null;

  // The two numbers (planGoal.js), priced after the offer so a sales goal is held under the
  // break-even the offer leaves. Volume below is sized from EXPECTED, because that is what the
  // budget buys; the goal is what Blot aims for and grades against. An owner's own goal
  // (revise_goal) replaces Blot's and nothing else.
  const planGoal = computePlanGoal({
    objective: strategy.objective,
    priced: priced ? { ...priced, break_even_per_sale_cents: perSaleAfter, break_even_per_result_cents: perResultAfter } : null,
    pastUsed, dailyBudgetCents: budget, durationDays: strategy.duration_days, ownerGoalCents: strategy.owner_goal_cents,
  });
  const cost = planGoal?.expected.cost_per_result_cents || null;
  const goalCost = planGoal?.goal.cost_per_result_cents || null;

  // An awareness cost is per 1,000 people reached, so each cost buys a thousand results.
  const per = resultsPerCost(strategy.objective);
  const resultsOver = (days) => (cost ? Math.floor((budget * days * per) / cost) : null);
  // The headline volumes come from the SHARED projection, because the analyzer re-runs the same
  // arithmetic at every read to say what this promise means under the settings the campaign is
  // actually on now. Two copies would eventually disagree about one campaign.
  const at = projectResultsAtGoal({
    dailyBudgetCents: budget, durationDays: strategy.duration_days, goalCostCents: cost, adCount, resultsPer: per,
    sides: strategy.test_plan?.compares === "angles" ? angleCount : strategy.test_plan?.compares === "ads" ? adCount : 1,
  });
  const resultsOverWindow = at.over_window;
  const perAdResults = at.per_ad;
  // What other windows and ad counts would bring in: a calculator for how much data, never a date a call lands on.
  const lengths = [...new Set([14, 28, 60, 90, strategy.duration_days])].sort((a, b) => a - b);
  const adCounts = [...new Set([1, 2, 3, 4, 6, adCount])].sort((a, b) => a - b);
  // Learning is read at the expected cost: whether the budget clears it is about what it buys.
  const atGoal = budgetAtCost({ dailyBudgetCents: budget, costCents: cost ? cost / per : cost });
  // What the test plan plays against each other, and when each side can be judged.
  const compares = strategy.test_plan?.compares;
  const sides = compares === "angles" ? angleCount : compares === "ads" ? adCount : 1;
  // What it costs to be seen decides the views read, and it follows the same evidence the
  // goal rests on: a blueprint that prices results off this account and views off a
  // category estimate describes two different campaigns. Whether a thin account history is
  // worth resting on is Blot's call, made once, in goal_cost_basis.
  const cpm = priced?.projected?.cpm_cents || delivery?.cpm_cents || null;

  const rules = buildScalePauseRules({
    targetCpaCents: perSaleAfter,
    breakEvenPerResultCents: perResultAfter,
    // Blot no longer guesses a close rate, so on a LEADS campaign `perResultAfter` is null
    // unless the owner stated one. The goal anchors the rules then, labelled as a goal.
    goalCostPerResultCents: goalCost,
    expectedCpaCents: cost,
    objective: toMetaObjective(strategy.objective),
  });

  return {
    ad_count: adCount,
    angle_count: angleCount,
    per_ad_daily_cents: Math.floor(budget / adCount),
    plan_goal: planGoal,
    expected_cost_cents: cost,
    expected_roas: planGoal?.expected.roas ?? null,
    goal_cost_cents: goalCost,
    goal_roas: planGoal?.goal.roas ?? null,
    goal_results_over_window: planGoal?.goal.results_over_window ?? null,
    goal_cost_basis: planGoal?.goal.basis || null,
    projected_cost_cents: priced?.projected?.cents || null,
    projected_range_cents: priced?.projected?.range || null,
    projection_source: priced?.projected?.source || null,
    cpm_cents: cpm,
    cpm_basis: cpm == null ? null : priced?.projected?.cpm_cents ? "category_estimate" : "account_delivery",
    weekly_results: atGoal.weekly_results,
    clears_learning: atGoal.clears_learning,
    results_over_window: resultsOverWindow,
    results_per_ad: perAdResults,
    each_ad_readable: at.each_ad_readable,
    min_results_per_ad: MIN_CONVERSIONS_PER_AD,
    results_by_window_days: cost ? Object.fromEntries(lengths.map((d) => [d, resultsOver(d)])) : null,
    results_per_ad_by_ad_count: resultsOverWindow == null ? null : Object.fromEntries(adCounts.map((n) => [n, Math.floor(resultsOverWindow / n)])),
    sides_compared: sides,
    results_per_side: at.per_side,
    views_per_side: cpm ? Math.floor((budget * strategy.duration_days * 1000) / cpm / sides) : null,
    min_views_to_compare: VIEWS_TO_COMPARE,
    learning_floor_daily_cents: atGoal.learning_floor_daily_cents,
    budget_verdict_at_goal: atGoal.budget_verdict,
    break_even_per_sale_cents: perSaleAfter,
    break_even_per_result_cents: perResultAfter,
    offer_moves_break_even_cents: offer?.applied && perSaleBefore ? perSaleAfter - perSaleBefore : null,
    scale_below_cents: rules.scaling_rules[0]?.cpa_threshold_cents ?? null,
    pause_above_cents: rules.pausing_rules.find((r) => r.id === "pause_break_even")?.cpa_threshold_cents ?? null,
    /**
     * ⚠️ WHAT THOSE TWO THRESHOLDS ARE STANDING ON. `break_even` is the profit line: under it
     * the campaign makes money. `goal` is the plan line, used when nobody has said what a lead
     * is worth — beating it means beating what Blot planned, NOT that the campaign is provably
     * profitable. Two numbers this different cannot share one sentence unlabelled; the brief
     * that said "scale when a lead costs under $29.50" against a real $11.06 break-even is what
     * that costs.
     */
    rules_anchor_source: rules.scaling_rules[0]?.source ?? null,
    rules_anchor_cents: rules.scaling_rules[0]?.anchor_cents ?? null,
    rules_unavailable_reason: rules.rules_unavailable_reason || null,
  };
}
