/**
 * Pure-ish helper: recompute and persist `products.review_summary` from
 * the current rows in `product_reviews` for a single product.
 *
 * Called after any manual insert/delete so the denormalised JSONB on
 * products stays in sync. When the real Shopify sync ships it will call
 * this same helper, so the math lives in one place.
 *
 * Shape it writes:
 * {
 *   avg_rating: number (1-5, one decimal),
 *   count: number,
 *   distribution: { "1": n, "2": n, "3": n, "4": n, "5": n },
 *   top_praise_themes: [],   // populated by future LLM extraction
 *   top_complaint_themes: [],
 *   last_synced_at: ISO string
 * }
 */
export async function recomputeReviewSummary(supabase, { userId, productId }) {
  const { data: rows, error } = await supabase
    .from("product_reviews")
    .select("rating")
    .eq("user_id", userId)
    .eq("product_id", productId);
  if (error) throw new Error(error.message);

  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let total = 0;
  for (const r of rows || []) {
    const k = Number(r.rating);
    if (k >= 1 && k <= 5) {
      distribution[k] += 1;
      total += k;
    }
  }
  const count = (rows || []).length;
  const avg = count > 0 ? Math.round((total / count) * 10) / 10 : 0;

  // Preserve existing LLM-derived themes if present — they're computed
  // by the future sync service, not by manual edits.
  const { data: existing } = await supabase
    .from("products")
    .select("review_summary")
    .eq("id", productId)
    .eq("user_id", userId)
    .maybeSingle();

  const summary = {
    avg_rating: avg,
    count,
    distribution,
    top_praise_themes: existing?.review_summary?.top_praise_themes || [],
    top_complaint_themes: existing?.review_summary?.top_complaint_themes || [],
    last_synced_at: new Date().toISOString(),
  };

  await supabase
    .from("products")
    .update({ review_summary: summary })
    .eq("id", productId)
    .eq("user_id", userId);

  return summary;
}
