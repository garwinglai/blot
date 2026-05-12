/**
 * Self-calibration overlay for the projection cascade.
 *
 * Reads `plan_checkpoints` history to learn how each cascade layer's
 * projections actually played out. If a layer's projections were historically
 * too optimistic (actual CPA > projected CPA on average), widen the high end
 * of THIS turn's projection range by the bias multiplier so the user sees a
 * more honest worst-case before launching.
 *
 * Dormant by design: returns multiplier=1.0 (no-op) when sample_size < 10.
 * That threshold means production behavior is unchanged until ~10 completed
 * Blot campaigns accumulate per layer source. Closing-the-loop work
 * (writing checkpoint rows on campaign completion with the layer source on
 * `projected_metrics.cpa_source`) is out of scope for this build but
 * documented in PRD.
 */

const MIN_SAMPLE_SIZE = 10;
const LOOKBACK_DAYS = 90;

/**
 * Compute the bias multiplier for a single projection layer source over the
 * last 90 days of completed checkpoints.
 *
 * @param {{
 *   supabase: Object,
 *   userId: string,
 *   layerSource: string  — one of the cascade source labels
 *     ("layer_0_product_learnings", "relevance_matched_funnel",
 *     "layer_2_blot_network", "funnel_estimator_sourced", etc.)
 * }} args
 * @returns {Promise<{ multiplier: number, sample_size: number, confidence: "low"|"med"|"high" }>}
 */
export async function computeBiasMultiplier({ supabase, userId, layerSource }) {
  const noop = { multiplier: 1.0, sample_size: 0, confidence: "low" };
  if (!supabase || !userId || !layerSource) return noop;

  try {
    const since = new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from("plan_checkpoints")
      .select("projected_metrics, actual_metrics")
      .eq("user_id", userId)
      .gte("created_at", since);
    if (error || !Array.isArray(data)) return noop;

    // Collect (projected, actual) pairs for the requested layer source where
    // both numbers are present and non-zero. Layer source lives on
    // projected_metrics.cpa_source by convention (set when the checkpoint is
    // written at campaign completion).
    const pairs = [];
    for (const row of data) {
      const projected = row.projected_metrics?.cpa_cents;
      const actual = row.actual_metrics?.cpa_cents;
      const source = row.projected_metrics?.cpa_source;
      if (source !== layerSource) continue;
      if (typeof projected !== "number" || projected <= 0) continue;
      if (typeof actual !== "number" || actual <= 0) continue;
      pairs.push({ projected, actual });
    }

    if (pairs.length < MIN_SAMPLE_SIZE) {
      return { multiplier: 1.0, sample_size: pairs.length, confidence: "low" };
    }

    // Mean ratio actual/projected. >1 means projections were systematically
    // optimistic — widen the high end. <1 means projections were too
    // pessimistic (we don't tighten the low end here; user expects a
    // conservative estimate, never an over-rosy one).
    const sumRatio = pairs.reduce((acc, p) => acc + p.actual / p.projected, 0);
    const meanRatio = sumRatio / pairs.length;
    const multiplier = meanRatio > 1 ? meanRatio : 1.0;

    const confidence = pairs.length >= 30 ? "high" : (pairs.length >= 15 ? "med" : "low");
    return { multiplier, sample_size: pairs.length, confidence };
  } catch (err) {
    console.warn(`[strategist:calibration] computeBiasMultiplier(${layerSource}) threw:`, err.message);
    return noop;
  }
}

/**
 * Apply the bias multiplier to the projection's high end. Mutates the
 * projected_range.high in place when multiplier > 1; leaves the low end
 * alone and never tightens. Pure synchronous function.
 *
 * @param {Object | null} projectedRange — { low, high } in cents
 * @param {number} multiplier
 * @returns {Object | null} new range (or original when no widening applied)
 */
export function widenHighEndByMultiplier(projectedRange, multiplier) {
  if (!projectedRange || typeof projectedRange.high !== "number") return projectedRange;
  if (!Number.isFinite(multiplier) || multiplier <= 1) return projectedRange;
  return {
    ...projectedRange,
    high: Math.round(projectedRange.high * multiplier),
  };
}
