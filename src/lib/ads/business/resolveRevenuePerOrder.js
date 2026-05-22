/**
 * resolveRevenuePerOrder — single source of truth for "what's the per-order
 * revenue we should use for profitability math?"
 *
 * Per-order revenue (AOV — average order value) is what Blot multiplies by
 * conversions to get projected revenue, and what break-even CPA divides
 * margin against. It is NOT the same as the product's listed unit price —
 * an actual order containing this product may include bundled items,
 * upsells, or accessories, and that basket-level total is what Meta
 * captures via purchase action_values.
 *
 * Cascade (highest signal first):
 *   1. Past-campaign AOV override — actual ad-driven revenue per order from
 *      a comparable Meta campaign. Truest projection.
 *   2. product.aov_cents — basket AOV computed from order history containing
 *      this product (captures cross-sell, bundle uplift, multi-item carts).
 *      See computeProductCohortMetrics.js:209.
 *   3. product.price_cents — single-item floor. Under-counts cross-sell but
 *      is a SAFE error: it keeps revenue projections conservative when we
 *      don't have basket data, which is the right direction to err.
 *   4. null — caller decides how to surface the gap (typically the
 *      product_pricing intake card).
 *
 * INTENTIONALLY NO BUSINESS_ECONOMICS / ACCOUNT-WIDE AOV FALLBACK. Account-
 * level AOV is a weighted catalog average biased by high-AOV products;
 * pairing it with a low-priced item (e.g. $10 gift card while business
 * AOV is $1000) would inflate revenue projections by orders of magnitude
 * and make structurally unprofitable plans look fine. The same rationale
 * is documented at length in lib/ai/agents/strategist/resolvers.js — this
 * resolver mirrors that cascade so plan-build math and strategist-phase
 * math agree.
 */

/**
 * @typedef {Object} PastCampaignAovOverride
 * @property {number} cents
 * @property {number} [sample]
 * @property {number} [window_days]
 * @property {string} [campaign_id]
 * @property {string} [campaign_name]
 * @property {string} [synced_at]
 */

/**
 * @typedef {Object} ProductLike
 * @property {number} [aov_cents] — basket AOV from order history (preferred)
 * @property {number} [price_cents] — product unit price (fallback)
 */

/**
 * @typedef {"past_campaign_aov" | "product_basket_aov" | "product_price"} RevenueSource
 *
 * @typedef {Object} ResolvedRevenue
 * @property {number} cents — per-order revenue in cents
 * @property {RevenueSource} source — which step of the cascade resolved
 * @property {PastCampaignAovOverride} [provenance] — present only when source
 *   is "past_campaign_aov". Carries campaign + window metadata for citation.
 */

/**
 * @param {Object} params
 * @param {PastCampaignAovOverride|null} [params.override] — past-campaign AOV.
 *   Pass null when none. Caller is responsible for fetching this from
 *   past Meta campaign action_values.
 * @param {ProductLike|null} [params.product] — the product row.
 * @returns {ResolvedRevenue | null}
 */
export function resolveRevenuePerOrder({ override = null, product = null } = {}) {
  if (override && Number.isFinite(override.cents) && override.cents > 0) {
    return {
      cents: override.cents,
      source: "past_campaign_aov",
      provenance: override,
    };
  }

  if (product && Number.isFinite(product.aov_cents) && product.aov_cents > 0) {
    return {
      cents: product.aov_cents,
      source: "product_basket_aov",
    };
  }

  if (product && Number.isFinite(product.price_cents) && product.price_cents > 0) {
    return {
      cents: product.price_cents,
      source: "product_price",
    };
  }

  return null;
}

/**
 * Plain-English label for a revenue source, suitable for citing in
 * prose ("AOV from past campaign X" / "basket AOV from your order history"
 * / "product list price").
 *
 * @param {RevenueSource} source
 * @param {PastCampaignAovOverride} [provenance]
 * @returns {string}
 */
export function describeRevenueSource(source, provenance) {
  switch (source) {
    case "past_campaign_aov":
      return provenance?.campaign_name
        ? `past Meta campaign "${provenance.campaign_name}"`
        : "past Meta campaign";
    case "product_basket_aov":
      return "basket AOV from your order history";
    case "product_price":
      return "product list price";
    default:
      return "unknown";
  }
}
