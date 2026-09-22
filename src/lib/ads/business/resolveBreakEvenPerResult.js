/**
 * What one RESULT of this campaign has to cost to break even — resolved from the
 * one place that already knows, with a local recompute only as a fallback.
 *
 * ⚠️ `buildHypothesis` is the producer. It stamps
 * `hypothesis.expected_unit_economics.break_even_per_result_cents`, and this reads that
 * rather than re-deriving it, because two producers of one number is what made a plan say a
 * lead broke even at $11.06 and, in the same plan_data, that it could not say when to scale.
 *
 * ⚠️ AND ON A LEADS PLAN IT IS NOW USUALLY NULL, BY DESIGN. The hypothesis used to fall back
 * to `benchmarkCloseRatePct`, a cited signup-to-paid rate, so a per-lead break-even existed
 * whether or not anyone had said what a lead was worth. Owner's rule (2026-09-21): Blot does
 * not guess a close rate or a lifetime value — see valuePerResult.js — so that fallback is
 * gone and a LEADS plan with no owner-stated close rate resolves null here.
 *
 * That does NOT switch the scale/pause rules off. `buildScalePauseRules` anchors on the GOAL
 * cost per result when no break-even resolves, labelled `anchor_source: "goal"` with
 * `anchor_is_profit_line: false`. It emits nothing only when neither exists — deliberate,
 * because a wrong rule can tell the owner to scale a campaign losing money on every
 * conversion, and the guessed anchor did exactly that: $11.06 meant pause above $22.12 on a
 * campaign whose own plan expected a lead to cost $61.70.
 *
 * @param {Object} params
 * @param {number|null} [params.hypothesisCents] - `hypothesis.expected_unit_economics
 *   .break_even_per_result_cents`. Authoritative when positive and finite.
 * @param {{cents: number|null}|null} [params.resultValue] - A `valuePerResult()` return,
 *   used only when the hypothesis has nothing (an older plan, or a caller with no hypothesis).
 * @param {number|null} [params.marginPercent] - Gross margin, 0-100.
 * @returns {number|null} Break-even cents for one result, or null when unknowable.
 */
export function resolveBreakEvenPerResult({
  hypothesisCents = null,
  resultValue = null,
  marginPercent = null,
} = {}) {
  if (typeof hypothesisCents === "number" && Number.isFinite(hypothesisCents) && hypothesisCents > 0) {
    return hypothesisCents;
  }

  const valueCents = resultValue?.cents;
  const margin = typeof marginPercent === "number" && Number.isFinite(marginPercent) ? marginPercent : 0;
  if (typeof valueCents !== "number" || !Number.isFinite(valueCents) || valueCents <= 0) return null;
  if (margin <= 0) return null;

  const cents = Math.round(valueCents * (margin / 100));
  return cents > 0 ? cents : null;
}
