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
    });
  }, [
    answers?.budget?.dailyCents,
    answers?.goal?.objectiveKey,
    answers?.margin?.products,
    businessModel,
    industryCategory,
  ]);
}
