/**
 * What one RESULT of this campaign has to cost to break even — resolved from the
 * one place that already knows, with a local recompute only as a fallback.
 *
 * ## ⚠️ TWO PRODUCERS OF ONE NUMBER IS WHAT BROKE THIS
 *
 * `buildHypothesis` resolves this and stamps it on
 * `hypothesis.expected_unit_economics.break_even_per_result_cents`. It calls
 * `valuePerResult` with FOUR arguments, the fourth being `benchmarkCloseRatePct` —
 * a cited signup-to-paid rate read off the plan's own bands, used as a labelled
 * fallback so a LEADS plan is still honest when the owner never stated a close rate.
 *
 * `proposePlanDocument` then recomputed the same number for the scale/pause rules
 * with only THREE of those arguments. On any LEADS campaign where the owner had not
 * volunteered a close rate, the hypothesis resolved a real value and the recompute
 * resolved null — so the rules refused to emit.
 *
 * Live plan 6dfaf726 carries both halves of that contradiction in one plan_data:
 *
 *   hypothesis.expected_unit_economics.break_even_per_result_cents   1106
 *   game_plan.rules_unavailable_reason            "no_per_result_break_even"
 *   game_plan.scaling_rules                       []
 *   game_plan.pausing_rules                       []
 *
 * The plan knew a lead breaks even at $11.06 and still told the owner it could not
 * say when to scale or pause. The fix is not to teach the second producer the fourth
 * argument — it is to stop having a second producer.
 *
 * ## Null is still a real answer
 *
 * When neither source resolves, this returns null and `buildScalePauseRules` emits
 * nothing with a reason. That refusal is deliberate and stays: a missing rule is a
 * brief that does not tell you what to do, a wrong rule is a brief that tells you to
 * scale a campaign losing money on every conversion.
 *
 * @param {Object} params
 * @param {number|null} [params.hypothesisCents] - `hypothesis.expected_unit_economics
 *   .break_even_per_result_cents`. Authoritative when positive and finite.
 * @param {{cents: number|null}|null} [params.resultValue] - A `valuePerResult()` return,
 *   used only when the hypothesis has nothing (a v4 plan, or a caller with no hypothesis).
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
