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
 *   2. Stated lifetime value — subscription products only. See below.
 *   3. product.price_cents — the advertised unit price. The default.
 *   4. product.aov_cents (any source) when there's no price — last resort so a
 *      priceless product still has economics.
 *   5. null — caller surfaces the gap (product_pricing intake card).
 *
 * Why subscriptions get an LTV step: a subscriber acquired at $59/mo who stays
 * eight months is worth $472, so pricing acquisition off one billing period sets
 * break-even far too low and the plan reads as unprofitable at CPAs that are fine.
 * LTV is only used when the OWNER STATED IT (business_economics.ltv_cents), never
 * inferred from an assumed retention curve. With no stated LTV, a subscription
 * falls through to unit price, a conservative floor.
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
 * @property {string} [product_type] — enum; "subscription" unlocks the LTV step
 */

/**
 * @typedef {"past_campaign_aov" | "customer_value" | "stated_ltv" | "product_basket_aov" | "product_price"} RevenueSource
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
 * @param {number|null} [params.statedLtvCents] — business_economics.ltv_cents.
 *   Only consulted for subscription products, and only when the owner set it.
 * @returns {ResolvedRevenue | null}
 */
/** The product types whose value is what a customer is worth, not one order. */
export const VALUE_TYPES = new Set(["subscription", "service"]);

/**
 * What one customer is worth, the product's own value first, then the account lifetime value for a
 * subscription. Null when neither is set. One rule for every caller (research, the strategist's plan
 * build, the bands) so they never disagree. Pure.
 */
export function customerValueFor(product, statedLtvCents = null) {
  if (VALUE_TYPES.has(product?.product_type) && product?.customer_value_cents > 0) return product.customer_value_cents;
  if (product?.product_type === "subscription" && statedLtvCents > 0) return statedLtvCents;
  return null;
}

export function resolveRevenuePerOrder({ override = null, product = null, statedLtvCents = null } = {}) {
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

  // 2b. The account-wide lifetime value, the fallback for a subscription with none of its own.
  //    Stated lifetime value, subscriptions only. Gated on product_type rather
  //    than on the value being present, so a stray ltv_cents on a one-off
  //    product can never silently inflate its break-even.
  if (
    product?.product_type === "subscription"
    && Number.isFinite(statedLtvCents)
    && statedLtvCents > 0
  ) {
    return {
      cents: statedLtvCents,
      source: "stated_ltv",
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
    case "stated_ltv":
      return "the lifetime value you set";
    case "product_basket_aov":
      return "basket AOV from your order history";
    case "product_price":
      return "product unit price";
    default:
      return "unknown";
  }
}
