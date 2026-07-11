/**
 * projectConversionExpectedCost — the conversion-objective grounding step, the
 * mirror of groundUpperFunnelResultCost.
 *
 * Upper-funnel objectives ground their cost-per-result from the cited
 * funnelEstimator alone (no history to weigh — a click cost is a click cost).
 * Conversion objectives (Sales / Leads / App) DO have a track record: this
 * product's own past cost per sale/lead. So here we gather BOTH the product's
 * history (buildPriorKnowledge → economics band) AND the category research
 * (funnelEstimator → normalized band) and hand them to projectExpectedResultCost,
 * which lets the model reason to a single expected cost — trusting real, recent,
 * clean history over a category average, and saying which it leaned on.
 *
 * Returns the { cents, confidence, source, rationale, weighted_toward } shape
 * runAdaptiveStrategist lands in decision_context.expected_outcome (what the plan
 * brief + analysis ledger read), or null for upper-funnel / when there's neither
 * history nor a research estimate to stand on. Best-effort — never blocks a build.
 */
import { funnelEstimator } from "@/lib/ai/agents/strategist/funnelEstimator";
import { isUpperFunnelObjective } from "@/lib/ads/business/objectiveMapping";
import { normalizeProductType } from "@/constants/productTypes";
import { projectExpectedResultCost, normalizeFunnelToResearch } from "./projectExpectedResultCost";

// Conversion objective → the plain-language result noun + the optimization event
// the funnelEstimator should reason the CVR against.
const CONVERSION_META = {
  OUTCOME_SALES: { noun: "sale", event: "PURCHASE" },
  OUTCOME_LEADS: { noun: "lead", event: "LEAD" },
  OUTCOME_APP_PROMOTION: { noun: "install", event: "INSTALL" },
};

/** Best-effort category research band from the cited funnelEstimator. Null on any miss. */
async function researchBand({ objective, contextSnapshot, builderInput, isoDate, estimator }) {
  const industry = contextSnapshot?.business?.industry || null;
  const pf = builderInput?.product_focus || {};
  if (!industry) return null;
  try {
    const est = await estimator({
      product: {
        industry,
        type: normalizeProductType(pf.product_type) || null,
        name: pf.name || null,
        // CVR keys on the advertised price the customer evaluates (mirrors
        // consultBudgetAssessment.buildFunnelProjection), not any inflated AOV.
        price_cents: pf.price_cents ?? null,
        aov_cents: pf.price_cents ?? pf.aov_cents ?? null,
        margin_pct: pf.margin_percent ?? null,
      },
      intent: {
        planned_audience_role: "cold",
        planned_optimization_event: CONVERSION_META[objective]?.event || "PURCHASE",
        planned_daily_budget_cents: builderInput?.budget?.daily_budget_cents ?? null,
        current_iso_date: isoDate,
      },
      metrics: ["cpm", "ctr", "cvr"],
    });
    return normalizeFunnelToResearch(est);
  } catch (err) {
    console.warn("[adaptiveStrategist] conversion research estimate failed:", err?.message);
    return null;
  }
}

export async function projectConversionExpectedCost({
  objective,
  contextSnapshot,
  builderInput,
  priorKnowledge = null,
  breakEvenCpaCents = 0,
  productName = "this product",
  isoDate = new Date().toISOString(),
  estimator = funnelEstimator,
  project = projectExpectedResultCost,
}) {
  if (isUpperFunnelObjective(objective)) return null;

  const research = await researchBand({ objective, contextSnapshot, builderInput, isoDate, estimator });
  return project({
    objective,
    resultNoun: CONVERSION_META[objective]?.noun || "result",
    priorKnowledge,
    research,
    breakEvenCpaCents,
    productName,
    nowIso: isoDate,
  });
}
