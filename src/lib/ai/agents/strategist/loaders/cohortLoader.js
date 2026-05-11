/**
 * Cohort metrics loader — account-wide cohort signals at draft start. Used
 * for archetype selection (BROAD_PLUS_RETENTION cohort gate) and
 * Value-Based Lookalike viability checks.
 *
 *   size              — proxy from largest Shopify customer_lists row
 *   repeat_rate       — from business_economics.repeat_purchase_rate_pct
 *   avg_ltv_cents     — from business_economics.ltv_cents
 *
 * Product-scoped cohort math (cohort_product_repeat_rate, etc.) lives in
 * `computeProductCohortMetrics` and surfaces via a tool call when the agent
 * has picked a product — too expensive to fetch all Shopify orders at draft
 * start.
 *
 * Returns null when neither business_economics nor customer_lists is populated.
 */

/**
 * @typedef {Object} CohortMetrics
 * @property {number | null} size
 * @property {number | null} repeat_rate — 0..1
 * @property {number | null} avg_ltv_cents
 * @property {number | null} product_repeat_rate — null at draft start (no product picked)
 * @property {number | null} product_aov_cents — null at draft start
 * @property {"high" | "med" | "low" | "none"} confidence
 * @property {string | null} as_of
 */

/**
 * @param {{ supabase: any, userId: string }} args
 * @returns {Promise<CohortMetrics | null>}
 */
export async function loadCohortMetrics({ supabase, userId }) {
  if (!supabase || !userId) return null;
  try {
    const [{ data: econ }, { data: lists }] = await Promise.all([
      supabase
        .from("business_economics")
        .select("ltv_cents, repeat_purchase_rate_pct, updated_at")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("customer_lists")
        .select("source, row_count")
        .eq("user_id", userId)
        .eq("source", "shopify"),
    ]);

    const repeatRate = econ?.repeat_purchase_rate_pct != null
      ? Number(econ.repeat_purchase_rate_pct) / 100
      : null;
    const avgLtv = econ?.ltv_cents ?? null;

    // Cohort size proxy: largest Shopify customer_lists row_count. Reflects
    // the customer pool the user has on file (uploaded to Meta).
    const size = (lists || []).reduce((max, row) => {
      return row?.row_count != null && row.row_count > max ? row.row_count : max;
    }, 0) || null;

    if (size == null && repeatRate == null && avgLtv == null) return null;

    // Confidence is high when both business_economics signals are present and
    // size has at least 100 customers — below that, retention math is noise.
    let confidence = "none";
    if (repeatRate != null && avgLtv != null && size != null && size >= 100) confidence = "high";
    else if (repeatRate != null || avgLtv != null) confidence = "med";
    else if (size != null) confidence = "low";

    return {
      size,
      repeat_rate: repeatRate,
      avg_ltv_cents: avgLtv,
      product_repeat_rate: null,
      product_aov_cents: null,
      confidence,
      as_of: econ?.updated_at || null,
    };
  } catch (err) {
    console.warn("[strategist/loadCohortMetrics]", err.message);
    return null;
  }
}
