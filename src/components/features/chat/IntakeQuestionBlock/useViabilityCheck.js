import { useMemo } from "react";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";

/**
 * Compute learning-phase viability from intake answers.
 * Returns the viability result object, or null if budget/goal data is missing.
 */
export default function useViabilityCheck({ answers, businessModel, industryCategory }) {
  return useMemo(() => {
    const dailyBudgetCents = answers?.budget?.dailyCents;
    const objective = answers?.goal?.objectiveKey;
    if (!dailyBudgetCents || !objective) return null;

    const product = answers?.margin?.products?.[0];
    const targetCpaCents =
      product?.price_cents && product?.margin_percent
        ? calculateBreakEvenCPA(product.price_cents, product.margin_percent)
        : null;

    return learningPhaseViabilityCheck({
      dailyBudgetCents,
      targetCpaCents,
      adSetCount: 1,
      metaObjective: objective,
      industryCategory,
      brandKit: { industry: industryCategory, business_model: businessModel },
      // Picked up the moment the user acknowledges the conflict at intake, so
      // the budget step's projected-conversions math stops recommending a
      // different objective once the user has confirmed intent.
      businessModelOverride: answers?.business_model_override || null,
    });
  }, [
    answers?.budget?.dailyCents,
    answers?.goal?.objectiveKey,
    answers?.margin?.products,
    answers?.business_model_override,
    businessModel,
    industryCategory,
  ]);
}
