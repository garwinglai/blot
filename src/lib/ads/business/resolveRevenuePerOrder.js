/**
 * resolveRevenuePerOrder — single source of truth for "what's the per-order
 * revenue we should use for profitability math?"
 *
 * Per-order revenue is what Blot multiplies by conversions to get projected
 * revenue, and what break-even CPA divides margin against.
 *
 * Cascade (highest signal first):
 *   1. Measured/override AOV — ad-attributed revenue per order from a comparable
 *      past Meta campaign or an explicit per-plan override. Truest, and the only
 *      lever that raises break-even above unit price.
 *   2. What one customer is worth, saved on the product — subscription and service
 *      products only. See below.
 *   3. product.price_cents — the advertised unit price. The default.
 *   4. product.aov_cents (any source) when there's no price — last resort so a
 *      priceless product still has economics.
 *   5. null — caller surfaces the gap (product_pricing intake card).
 *
 * Why subscriptions get a value step: a subscriber acquired at $59/mo who stays
 * eight months is worth $472, so pricing acquisition off one billing period sets
 * break-even far too low and the plan reads as unprofitable at CPAs that are fine.
 * The value is only used when the OWNER SAVED IT on the product
 * (products.customer_value_cents), never inferred from an assumed retention curve.
 * With none, it falls through to unit price, a conservative floor.
 *
 * ⚠️ NO ACCOUNT-WIDE FALLBACK (owner call 2026-11-03): business_economics.ltv_cents is
 * not read. "If there's no value, that means there's no value."
 *
 * Why unit price and not the product AOV (even user_manual): break-even is the max
 * CPA for ONE cold conversion, a first-time order worth the advertised price. The
 * product `aov_cents` is a store/basket average dominated by returning and
 * multi-item buyers, and not ad-attributed. Basket upside is earned by measured
 * data (step 1), not assumed. Mirrors effectiveAov in strategist/resolvers.js so
 * plan-build and strategist-phase math agree.
 *
 * No business_economics / account-wide AOV fallback: it would inflate a
 * low-priced item's revenue in a high-AOV catalog.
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
 * @property {string} [product_type] — enum; "subscription" / "service" unlock the value step
 * @property {number} [customer_value_cents] — what one customer is worth, saved on the product
 */

/**
 * @typedef {"past_campaign_aov" | "customer_value" | "product_basket_aov" | "product_price"} RevenueSource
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
/** The product types whose value is what a customer is worth, not one order. */
export const VALUE_TYPES = new Set(["subscription", "service"]);

/**
 * What one customer is worth, saved on the product. Null when not set. One rule for every caller
 * (research, the strategist's plan build, the bands) so they never disagree. Pure.
 */
export function customerValueFor(product) {
  return VALUE_TYPES.has(product?.product_type) && product?.customer_value_cents > 0 ? product.customer_value_cents : null;
}

export function resolveRevenuePerOrder({ override = null, product = null } = {}) {
  // 1. Measured/override AOV (ad-attributed past campaign, or explicit per-plan).
  if (override && Number.isFinite(override.cents) && override.cents > 0) {
    return {
      cents: override.cents,
      source: "past_campaign_aov",
      provenance: override,
    };
  }

  // 2. What one customer is worth, saved on the product (owner call 2026-11-03): the lifetime
  //    value of a subscription, the value per customer of a service. Gated on the type, so a
  //    stray value on a one-off product never inflates its break-even.
  if (
    VALUE_TYPES.has(product?.product_type)
    && Number.isFinite(product?.customer_value_cents)
    && product.customer_value_cents > 0
  ) {
    return {
      cents: product.customer_value_cents,
      source: "customer_value",
    };
  }

  // 3. DEFAULT: advertised unit price — honest, ad-attributable cold-conversion
  //    value. The product AOV (even user_manual) is a store/basket average, the
  //    wrong population for cold — not used for break-even (see header).
  if (product && Number.isFinite(product.price_cents) && product.price_cents > 0) {
    return {
      cents: product.price_cents,
      source: "product_price",
    };
  }

  // 4. No price at all — last-resort AOV so a priceless product still has
  //    economics, flagged honestly.
  if (product && Number.isFinite(product.aov_cents) && product.aov_cents > 0) {
    return {
      cents: product.aov_cents,
      source: "product_basket_aov",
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
    case "customer_value":
      return "the value per customer saved on the product";
    case "product_basket_aov":
      return "basket AOV from your order history";
    case "product_price":
      return "product unit price";
    default:
      return "unknown";
  }
}
