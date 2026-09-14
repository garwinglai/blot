/**
 * What one RESULT of this campaign has to cost to break even — resolved from the
 * one place that already knows, with a local recompute only as a fallback.
 *
 * ⚠️ `buildHypothesis` is the producer. It stamps
 * `hypothesis.expected_unit_economics.break_even_per_result_cents` using
 * `valuePerResult` with `benchmarkCloseRatePct`, a cited signup-to-paid fallback
 * for LEADS plans with no owner-stated close rate. Recomputing here without that
 * argument resolves null on those plans and the scale/pause rules refuse to emit,
 * so the hypothesis value always wins.
 *
 * When neither source resolves, this returns null and `buildScalePauseRules` emits
 * nothing with a reason. That is deliberate: a wrong rule can tell the owner to
 * scale a campaign losing money on every conversion.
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
