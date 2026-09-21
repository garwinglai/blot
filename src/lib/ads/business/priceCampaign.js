/**
 * What one result of this campaign is worth, what it will probably cost, and what a
 * daily budget buys. The arithmetic every strategy number rests on, in one place.
 *
 * Break-even is per RESULT: on a leads campaign a lead is worth a sale times the rate
 * it closes, so pricing a lead against a sale overstates what it can cost by the close
 * rate. Revenue goes through resolveRevenuePerOrder and is netted of tax the owner
 * confirmed. The projection takes the most specific evidence available: a cost the
 * owner reported, then the conversation's pinned projection, then this product's own
 * history weighed against the category funnel, then the funnel alone.
 */
import { calculateBreakEvenCPA, recommendedLearningDailyCents } from "./mathHelpers";
import { resolveRevenuePerOrder } from "./resolveRevenuePerOrder";
import { valuePerResult, resultBasisFor, RESULT_BASIS } from "./valuePerResult";
import { netOfTax } from "./marketProfile";
import { buildFunnelProjection } from "./funnelProjection";
import { projectExpectedResultCost } from "@/lib/ai/agents/strategist/adaptiveStrategist/projectExpectedResultCost";
import { toMetaObjective } from "./objectiveMapping";

import { META_LEARNING_EVENTS_PER_WEEK as LEARNING_EVENTS_PER_WEEK } from "./resultFloors";
// Re-exported under this module's long-standing name, because callers import it from here.
export { LEARNING_EVENTS_PER_WEEK };

/**
 * What a budget buys at a cost per result, and whether that is enough for Meta to finish
 * learning. One place, because the research prices it against the projection and the
 * strategy prices it against the goal Blot set, and the two must agree on the arithmetic.
 */
export function budgetAtCost({ dailyBudgetCents, costCents }) {
  const cost = costCents > 0 ? costCents : null;
  const floor = cost ? recommendedLearningDailyCents(cost, LEARNING_EVENTS_PER_WEEK) : null;
  const weekly = cost && dailyBudgetCents > 0 ? (dailyBudgetCents * 7) / cost : null;
  const ratio = floor && dailyBudgetCents > 0 ? dailyBudgetCents / floor : null;
  return {
    learning_floor_daily_cents: floor,
    weekly_results: weekly == null ? null : Math.round(weekly * 10) / 10,
    clears_learning: weekly == null ? null : weekly >= LEARNING_EVENTS_PER_WEEK,
    days_to_learning_events: weekly ? Math.ceil(LEARNING_EVENTS_PER_WEEK / (weekly / 7)) : null,
    budget_verdict: ratio == null ? null : ratio >= 0.8 ? "adequate" : ratio >= 0.3 ? "borderline" : "inadequate",
  };
}

async function projectCost({ objective, product, statedCpaCents, pin, priorKnowledge, breakEvenCents, funnelArgs, engines }) {
  if (statedCpaCents > 0) return { cents: statedCpaCents, range: null, source: "owner_reported", confidence: "moderate" };
  if (pin?.projected_cpa_range_cents?.mid > 0 && pin.objective === objective) {
    return { cents: pin.projected_cpa_range_cents.mid, range: pin.projected_cpa_range_cents, source: pin.projected_source || "pinned", confidence: pin.projected_confidence || null, cpm_cents: pin.projected_cpm_cents || null };
  }
  const funnel = await engines.funnel(funnelArgs).catch(() => null);
  const research = funnel ? { ...funnel.range, confidence: funnel.confidence, source: "category benchmarks" } : null;
  const weighed = await engines.history({
    objective: toMetaObjective(objective), resultNoun: objective === "LEADS" ? "lead" : "sale",
    priorKnowledge, research, breakEvenCpaCents: breakEvenCents || 0, productName: product?.title || "this product",
  }).catch(() => null);
  if (weighed?.cents > 0) {
    return { cents: weighed.cents, range: weighed.weighted_toward === "category_research" ? funnel?.range || null : null, source: weighed.weighted_toward, confidence: weighed.confidence, rationale: weighed.rationale, sources: funnel?.sources || null, estimate_basis: funnel?.basis || null, cpm_cents: funnel?.cpm_cents || null };
  }
  return null;
}

export async function priceCampaign({
  objective, product = null, dailyBudgetCents = null, industry = null, brandRecognition = "unknown",
  tax = null, statedLtvCents = null, closeRatePct = null, leadValueCents = null, statedCpaCents = null,
  pin = null, priorKnowledge = null, country = "US", benchmarkProgress = null,
  engines = { funnel: buildFunnelProjection, history: projectExpectedResultCost },
}) {
  const basis = resultBasisFor(objective);
  const revenue = resolveRevenuePerOrder({ product, statedLtvCents });
  const revenueNet = revenue ? netOfTax(revenue.cents, tax) : null;
  const margin = Number(product?.margin_percent) > 0 ? Number(product.margin_percent) : null;
  const breakEvenPerSale = revenueNet && margin ? calculateBreakEvenCPA(revenueNet, margin) : null;

  const value = valuePerResult({ objective, aovCents: revenueNet, leadValueCents, closeRatePct });
  const breakEvenPerResult = basis === RESULT_BASIS.SALE ? breakEvenPerSale
    : value.known && margin ? Math.round(value.cents * (margin / 100)) : null;

  if (basis === RESULT_BASIS.NONE) {
    return { objective, basis, priced: false, reason: "no_revenue_model", break_even_per_sale_cents: breakEvenPerSale, daily_budget_cents: dailyBudgetCents };
  }

  const projected = await projectCost({
    objective, product, statedCpaCents, pin, priorKnowledge, breakEvenCents: breakEvenPerResult, engines,
    funnelArgs: {
      industry, productType: product?.product_type, productName: product?.title, priceCents: product?.price_cents,
      aovCents: product?.aov_cents, marginPct: margin, country, metaObjective: toMetaObjective(objective), brandRecognition,
      progress: benchmarkProgress,
    },
  });

  const cost = projected?.cents || null;
  const atBudget = budgetAtCost({ dailyBudgetCents, costCents: cost });

  return {
    objective, basis, priced: Boolean(cost),
    revenue_per_order_cents: revenueNet, revenue_basis: revenue?.source || null, margin_pct: margin,
    break_even_per_sale_cents: breakEvenPerSale,
    break_even_per_result_cents: breakEvenPerResult,
    value_per_result_source: basis === RESULT_BASIS.SALE ? revenue?.source || null : value.source,
    needs_lead_value: basis === RESULT_BASIS.LEAD && !value.known,
    projected,
    daily_budget_cents: dailyBudgetCents,
    ...atBudget,
    unit_economics: cost && breakEvenPerResult ? (cost <= breakEvenPerResult ? "profitable_at_projection" : "loss_making_at_projection") : null,
  };
}
