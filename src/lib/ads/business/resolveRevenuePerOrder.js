/**
 * resolveRevenuePerOrder — single source of truth for "what's the per-order
 * revenue we should use for profitability math?"
 *
 * Per-order revenue is what Blot multiplies by conversions to get projected
 * revenue, and what break-even CPA divides margin against.
 *
 * Cascade (highest signal first):
 *   1. Measured/override AOV — ad-attributed revenue per order from a comparable
 *      past Meta campaign (Phase 2) or an explicit per-plan override. Truest, and
 *      the only lever that raises break-even above unit price today.
 *   2. Stated lifetime value — SUBSCRIPTION PRODUCTS ONLY. See below.
 *   3. product.price_cents — the ADVERTISED UNIT PRICE. THE DEFAULT.
 *   4. product.aov_cents (any source) when there's no price — last resort so a
 *      priceless product still has economics.
 *   5. null — caller surfaces the gap (product_pricing intake card).
 *
 * WHY SUBSCRIPTIONS GET AN LTV STEP:
 * for a one-off product, unit price IS what one cold conversion is worth. For a
 * subscription it is not — a subscriber acquired at $59/mo who stays eight
 * months is worth $472, and pricing acquisition off one billing period sets a
 * break-even roughly 8x too low. That doesn't overspend, it UNDERSPENDS: the
 * plan reads as unprofitable at CPAs that are actually fine, and the campaign
 * gets throttled or never launches.
 *
 * The same discipline as basket AOV applies, though. A lifetime value is only
 * used when the OWNER STATED IT (business_economics.ltv_cents). We never infer
 * one from an assumed retention curve — that would fabricate the single number
 * the entire break-even rests on. With no stated LTV, a subscription falls
 * through to unit price: a conservative floor, and honestly labelled as one.
 *
 * WHY UNIT PRICE IS THE DEFAULT, not the product AOV (even user_manual):
 * break-even is the max CPA to acquire ONE cold conversion — a first-time,
 * single-intent order worth the advertised price, not the store's average basket.
 * The product-level `aov_cents` (shopify_basket OR user_manual) is a store/basket
 * average: dominated by returning + multi-item buyers, confounded (the order may
 * be driven by OTHER items), and not ad-attributed. A hand-entered AOV doesn't
 * rescue it — still the overall average, the wrong population for cold. Basket
 * upside is EARNED by measured data (step 1), not assumed. Mirror of effectiveAov
 * in strategist/resolvers.js so plan-build and strategist-phase math agree.
 *
 * STILL NO BUSINESS_ECONOMICS / ACCOUNT-WIDE AOV FALLBACK (would inflate a
 * low-priced item's revenue in a high-AOV catalog).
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
 * @typedef {"past_campaign_aov" | "stated_ltv" | "product_basket_aov" | "product_price"} RevenueSource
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
export function resolveRevenuePerOrder({ override = null, product = null, statedLtvCents = null } = {}) {
  // 1. Measured/override AOV (ad-attributed past campaign, or explicit per-plan).
  if (override && Number.isFinite(override.cents) && override.cents > 0) {
    return {
      cents: override.cents,
      source: "past_campaign_aov",
      provenance: override,
    };
  }

  // 2. Stated lifetime value, subscriptions only. Gated on product_type rather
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
