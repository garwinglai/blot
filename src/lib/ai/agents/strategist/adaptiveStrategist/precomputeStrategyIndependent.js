/**
 * Precompute the strategy-INDEPENDENT numbers (BLOT-GENERIC-STRATEGIST-PLAN.md P1 step 1).
 *
 * These depend only on the business economics — value per conversion + margin —
 * NOT on the objective/event/structure the strategist hasn't chosen yet. So they
 * can be computed BEFORE the LLM turn and fed in as grounded context, resolving
 * the P1 circularity (you can't precompute choice-dependent numbers like the
 * learning floor before the choice exists; these aren't choice-dependent).
 *
 * This is also where the generic value concept lives: `valuePerConversionCents`
 * is AOV for ecom, value-per-lead for lead-gen, first-payment/LTV for SaaS, etc.
 * The canonical math (computeTargetCpa, break-even helpers) is already
 * business-model-agnostic — it just takes "the value of one conversion" — so
 * generalizing is a matter of WHAT we pass, not new math. Routes through the
 * single canonical implementations (decision C1); no formula is duplicated here.
 */
import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";

/**
 * @param {object} args
 * @param {number} args.valuePerConversionCents — revenue per conversion (AOV for ecom)
 * @param {number} args.marginPercent — gross margin 0..100
 * @param {number} [args.contributionBufferPct=0.30] — fraction of margin reserved as profit
 * @returns {{ breakEvenRoas:number, breakEvenCpaCents:number, targetCpaCents:number,
 *   valuePerConversionCents:number, marginPercent:number, contributionBufferPct:number }}
 *   Zero-valued fields when inputs are invalid (the canonical helpers guard).
 */
export function precomputeStrategyIndependent({
  valuePerConversionCents,
  marginPercent,
  contributionBufferPct = 0.30,
}) {
  return {
    breakEvenRoas: calculateBreakEvenROAS(marginPercent),
    breakEvenCpaCents: calculateBreakEvenCPA(valuePerConversionCents, marginPercent),
    targetCpaCents: computeTargetCpa(valuePerConversionCents, marginPercent, contributionBufferPct),
    valuePerConversionCents: Number(valuePerConversionCents) || 0,
    marginPercent: Number(marginPercent) || 0,
    contributionBufferPct,
  };
}
