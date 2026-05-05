/**
 * AOV cascade resolver — pick the highest-confidence AOV source from a
 * multi-source breakdown. Source ranking is fixed by attribution quality:
 *
 *   shopify_meta > shopify_all
 *
 * Sample-size thresholds prevent low-confidence signals from outranking
 * high-volume ones. shopify_meta needs >=20 to ensure the Meta-attributed
 * subset is statistically meaningful; shopify_all only needs >=1 because
 * any paid order is a real number for the store — better than nothing.
 *
 * Account-wide Past Meta AOV (from action_values) was intentionally removed
 * from the global cascade. It blends purchases across every campaign the
 * user has ever run — different products, audiences, price points — so the
 * resulting "average" describes nothing. Per-campaign Past Meta AOV is a
 * better fit and lives at the per-plan layer (intake → plan generation),
 * not the global business_economics layer.
 *
 * @param {Object} sources
 * @param {Object|null} sources.shopify_meta - Shopify Meta-attributed only { cents, sample, window_days, synced_at }
 * @param {Object|null} sources.shopify_all  - All paid Shopify orders
 * @returns {{ winner: "shopify_meta"|"shopify_all"|null, source: Object|null }}
 */
export function resolveAovCascade(sources = {}) {
  const { shopify_meta, shopify_all } = sources || {};

  if (shopify_meta && shopify_meta.sample >= 20 && shopify_meta.cents > 0) {
    return { winner: "shopify_meta", source: shopify_meta };
  }
  if (shopify_all && shopify_all.sample >= 1 && shopify_all.cents > 0) {
    return { winner: "shopify_all", source: shopify_all };
  }
  return { winner: null, source: null };
}
