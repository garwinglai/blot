/**
 * Effective-value resolvers — single source of truth for working_draft field
 * precedence. Every function returns { value, source, asOf? } so callers see
 * not just "what's the AOV?" but "where did it come from?" — drives source
 * labels on the review card and the audit trail.
 *
 * Critical lock: AOV and margin use a TRUNCATED cascade (user override →
 * brand_kit only). NO industry-prior fallback. Sensitive economics never get
 * silently filled with industry guesses; null effective value triggers a
 * HARD gap → strategist asks the user.
 *
 * Signature: (draft, contextSnapshot?). The contextSnapshot is the live
 * value loaded fresh each turn by `loadStrategistContext`. For backwards
 * compat (tests + legacy callers), resolvers fall back to
 * `draft.context_snapshot` when the explicit param isn't passed — but the
 * runtime call sites all pass it explicitly so the resolvers never depend
 * on stale persisted snapshot data.
 */

import { netOfTax } from "@/lib/ads/business/marketProfile";

const NULL_RESULT = Object.freeze({ value: null, source: null });

/**
 * @typedef {Object} EffectiveValue
 * @property {*} value
 * @property {"user_override" | "brand_kit" | "context" | "default" | null} source
 * @property {string} [asOf] — ISO timestamp of source data
 */

/**
 * Look up the product the user picked for this plan. Exported so the gap
 * classifier can check product-level fields directly (price/aov/margin)
 * instead of going through resolvers — gap detection needs to surface the
 * product_pricing card BEFORE the resolver silently cascades to brand_kit.
 */
export function chosenProduct(draft, contextSnapshot) {
  const id = draft?.user_inputs?.product_id_choice;
  if (!id) return null;
  const products = contextSnapshot?.business?.products || draft?.context_snapshot?.business?.products || [];
  return products.find((p) => p.id === id || p.shopify_product_id === id) || null;
}

/**
 * Cascade for the VALUE side (revenue per conversion → break-even / target CPA /
 * ROAS) of a single-product campaign:
 *   1. Per-plan override (aov_override_cents) — an explicit "use this order value
 *      for THIS campaign" statement. The only lever that raises break-even above
 *      unit price today (measured ad-attributed AOV joins it in Phase 2).
 *   2. product.price_cents — the ADVERTISED UNIT PRICE. This is the DEFAULT.
 *   3. product.aov_cents (any source) when there's no price — last resort so a
 *      priced-less product still has economics; flagged honestly.
 *   4. null → gap classifier fires; user fills via product_pricing card
 *
 * WHY UNIT PRICE IS THE DEFAULT (not the product AOV, even user_manual):
 * break-even is the max CPA to acquire ONE cold conversion. A cold Meta
 * prospecting conversion is a first-time, single-intent order — worth the
 * advertised price of the product the ad sells, not the store's average basket.
 * The product-level `aov_cents` (shopify_basket OR user_manual) is a store/basket
 * average: dominated by returning + multi-item buyers, confounded (an order
 * "containing the pad" may be driven by OTHER items), and not ad-attributed. A
 * manually-entered AOV doesn't rescue it — it's still the overall average, the
 * wrong population for cold. So the product AOV is a CONTEXT signal ("buyers of
 * this typically spend $99/order → consider a bundle"), never the break-even
 * driver. Basket upside is EARNED by measured data (Phase 2: ad-attributed AOV
 * from a past campaign), or stated per-campaign via the override — not assumed.
 *
 * STILL NO BUSINESS_ECONOMICS FALLBACK — an account-wide catalog average would
 * inflate a low-priced item's revenue (a $10 gift card in a $1000-AOV catalog).
 *
 * AOV and margin stay SOURCE-COUPLED — you can't pair one product's revenue with
 * another product's (or the catalog's) margin and call it a break-even.
 *
 * @returns {EffectiveValue}
 */
export function effectiveAov(draft, contextSnapshot) {
  const u = draft?.user_inputs?.aov_override_cents;
  if (u != null) return { value: u, source: "user_override" };
  const product = chosenProduct(draft, contextSnapshot);

  // ⚠️ THE ADVERTISED PRICE IS GROSS OF TAX IN MOST OF THE WORLD, and this is
  // the one place every downstream break-even reads its revenue from. A €49
  // German shelf price carries €7.82 of VAT that belongs to the state, so
  // `price × margin` overstates what the business can pay per sale by roughly
  // the tax rate — enough for Blot to call a losing campaign profitable.
  //
  // A no-op until the owner CONFIRMS both that prices are inclusive and the
  // rate (see marketProfile.netOfTax). No guessing from country.
  const tax = contextSnapshot?.business?.campaign_defaults?.market?.tax || null;
  const net = (cents) => netOfTax(cents, tax);
  const taxed = Boolean(tax?.asked && tax?.inclusive);

  // Default: advertised unit price — the honest ad-attributable cold-conversion
  // value. The product AOV (even user_manual) is NOT used for break-even.
  if (product?.price_cents > 0) {
    return { value: net(product.price_cents), source: taxed ? "product_price_net_of_tax" : "product_price", asOf: undefined };
  }
  // No price at all — fall back to whatever AOV exists rather than null out.
  if (product?.aov_cents > 0) {
    return { value: net(product.aov_cents), source: taxed ? "product_aov_basket_net_of_tax" : "product_aov_basket", asOf: undefined };
  }
  return NULL_RESULT;
}

/**
 * Cascade for single-product campaign margin:
 *   1. User override
 *   2. product.margin_pct
 *   3. null → gap classifier fires; user fills via product_pricing card
 *
 * INTENTIONALLY NO BUSINESS_ECONOMICS FALLBACK. Same rationale as effectiveAov:
 * account-level margin is a weighted catalog average, not the margin on the
 * single product this campaign promotes. A $10 gift card might have 100%
 * margin while the business average is 40% (because it's weighted by the
 * snowboards). Pairing the gift card's AOV with the business margin (or vice
 * versa) produces a fictional break-even number.
 *
 * Source-coupling rule: when one of {AOV, margin} is missing on the product,
 * gap classifier surfaces the product_pricing card so the user fills BOTH.
 * They go in together, they come out together.
 *
 * @returns {EffectiveValue}
 */
export function effectiveMargin(draft, contextSnapshot) {
  const u = draft?.user_inputs?.margin_override_pct;
  if (u != null) return { value: u, source: "user_override" };
  const product = chosenProduct(draft, contextSnapshot);
  if (product?.margin_pct != null && product.margin_pct > 0) {
    return { value: product.margin_pct, source: "product", asOf: undefined };
  }
  return NULL_RESULT;
}

/** No default — user must provide. @returns {EffectiveValue} */
export function effectiveBudget(draft) {
  const u = draft?.user_inputs?.budget_intent;
  if (u && u.amount_cents != null && u.period) return { value: u, source: "user_override" };
  return NULL_RESULT;
}

/**
 * User opt-in to use past Meta data even when the stat-power gate would
 * normally exclude it. Read by relevanceMatcher to bypass the
 * learning-phase-exited filter and by computeBudgetRecommendation to widen
 * the projection range to the worst-performing matched ad set's CPA.
 *
 * Lives on `user_inputs.budget_intent.force_use_past_data` because it's a
 * per-plan choice (different products / different campaigns may have
 * different past-data-quality stories). Defaults to false.
 *
 * @param {Object} draft
 * @returns {boolean}
 */
export function forceUsePastData(draft) {
  return draft?.user_inputs?.budget_intent?.force_use_past_data === true;
}
