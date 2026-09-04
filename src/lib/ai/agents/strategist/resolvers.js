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
 * Read the unified `business` slot from the explicit contextSnapshot first,
 * then fall back to draft.context_snapshot for legacy callers / tests. Live
 * runtime calls always pass contextSnapshot explicitly. Returns the
 * business object — economics + identity + brand_kit + products live here.
 */
function business(draft, contextSnapshot) {
  return contextSnapshot?.business || draft?.context_snapshot?.business || null;
}
function metaCtx(draft, contextSnapshot) {
  return contextSnapshot?.meta || draft?.context_snapshot?.meta || null;
}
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

export const VALID_PRODUCT_TYPES = new Set([
  "physical_product",
  "digital_product",
  "service",
  "subscription",
]);

/**
 * Single source of truth for "does the product_pricing card need to surface?"
 *
 * Five fields are checked, mirroring what the pricing card collects:
 *   - aov_cents       (required — null AOV must surface the card so the user
 *                      sees whether their basket math beats the listed price.
 *                      Blank submit is still allowed; the card writes
 *                      aov_acked_for_product on submit, which closes the gate.)
 *   - price_cents     (required)
 *   - margin_pct      (required)
 *   - landing_page_url (required — Meta needs an ad destination)
 *   - product_type    (required — gates v5 path eligibility)
 *
 * Returns true when ANY of the five needs filling. Returns false when the
 * product economics are complete OR when no product is picked yet (the
 * product_pick gap is upstream of this check).
 *
 * Two callers, one predicate:
 *   - gapClassifier (LLM path): expands the boolean into per-field HARD gaps
 *     so the LLM sees exactly which fields are missing in its [GAPS] block.
 *   - nextIntakeCard (deterministic path): treats the boolean as a virtual
 *     gate that surfaces the pricing card before the regular REQUIRED_FIELDS
 *     walk continues.
 *
 * Without this shared helper the two paths drifted: the LLM saw missing AOV
 * via [GAPS] but the deterministic intake runtime had no way to express
 * "product_pricing comes next" because product_pricing isn't an INTAKE_FIELDS
 * key.
 *
 * @param {Object} draft — working_draft
 * @param {Object} contextSnapshot — required; without it the function can't
 *   read the product row and returns false (the caller's existing flow handles
 *   the missing-context case).
 * @returns {boolean}
 */
export function productEconomicsIncomplete(draft, contextSnapshot) {
  if (!contextSnapshot) return false;
  const productId = effectiveProductId(draft).value;
  if (productId == null) return false;
  const product = chosenProduct(draft, contextSnapshot);
  if (!product) return false;

  // AOV: counts as filled when a real value lives on the product row OR the
  // user explicitly acked the pricing card in this conversation. A null
  // product.aov_cents must surface the card — the user needs to see whether
  // their actual basket beats the listed price (bundles, cross-sell), and
  // confirming "no, basket equals price" is a meaningful signal we record via
  // the ack. Per-plan override also counts as filled (user explicitly set it).
  // The ack map is stamped by handleProductPricing on every submit, so a
  // blank-AOV submit closes the gate (server resolver falls back to price).
  const aovAckMap = draft?.user_inputs?.aov_acked_for_product;
  const aovAcked = aovAckMap != null && aovAckMap[String(productId)] != null;
  const aovFilled =
    draft?.user_inputs?.aov_override_cents != null ||
    (product.aov_cents != null && product.aov_cents > 0) ||
    aovAcked;
  if (!aovFilled) return true;

  // Price: hard-required.
  if (!(product.price_cents != null && product.price_cents > 0)) return true;

  // Margin: hard-required (user override OR product row).
  const marginFilled =
    draft?.user_inputs?.margin_override_pct != null ||
    (product.margin_pct != null && product.margin_pct > 0);
  if (!marginFilled) return true;

  // Landing page URL: hard-required (Meta needs an ad destination).
  const urlFilled =
    typeof product.landing_page_url === "string" && product.landing_page_url.trim().length > 0;
  if (!urlFilled) return true;

  // Product type is NOT an economics field and NOT a gate. It's derived from the
  // business's industry (deriveProductType, default physical_product) wherever the
  // plan needs it — see computeBudgetRecommendation.buildCampaignIntent. A Shopify
  // import with a null type must NOT read as "economically incomplete"; that was
  // the missing_economics bug on fully-priced products. Matches the PRODUCT_TYPE
  // contract in buildSimplePrompt ("never ask; the system derives it").
  return false;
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
 * Schedule lives on `budget_intent` now (merged card writes daily, days,
 * start_date, and risk rules in one shot). Legacy in-flight conversations
 * still have data on the standalone `schedule_intent` field — read that as
 * fallback so they don't lose state mid-conversation.
 *
 * Two ways for the user to satisfy the schedule gap:
 *   1. Fixed window — pick "N days" → budget_intent.duration_days = N
 *   2. Ongoing      — check the Ongoing box → budget_intent.is_ongoing = true,
 *                     duration_days = null. The intake-submit handler stores
 *                     both fields; we honor either here so the HARD gap closes.
 *
 * Earlier this resolver only checked duration_days, which meant submitting
 * "Ongoing" left the schedule gap open and the strategist re-surfaced the
 * budget_schedule card in a loop until the user typed a fixed number of days.
 *
 * @returns {EffectiveValue}
 */
export function effectiveSchedule(draft) {
  const b = draft?.user_inputs?.budget_intent;
  if (b && b.duration_days != null) {
    return {
      value: {
        duration_days: b.duration_days,
        start_date: b.start_date || null,
        is_ongoing: false,
      },
      source: "user_override",
    };
  }
  if (b && b.is_ongoing === true) {
    return {
      value: {
        duration_days: null,
        start_date: b.start_date || null,
        is_ongoing: true,
      },
      source: "user_override",
    };
  }
  // Legacy fallback: pre-merge drafts wrote schedule into its own field.
  const s = draft?.user_inputs?.schedule_intent;
  if (s && s.duration_days != null) {
    return {
      value: {
        duration_days: s.duration_days,
        start_date: s.start_date || null,
        is_ongoing: false,
      },
      source: "user_override",
    };
  }
  return NULL_RESULT;
}

/** Defaults to US national. @returns {EffectiveValue} */
export function effectiveGeo(draft) {
  const u = draft?.user_inputs?.geo_intent;
  if (u && Array.isArray(u.countries) && u.countries.length > 0) {
    return { value: u, source: "user_override" };
  }
  return { value: { countries: ["US"], regions: [] }, source: "default" };
}

/** @returns {EffectiveValue} */
export function effectivePixelId(draft, contextSnapshot) {
  const u = draft?.user_inputs?.pixel_id_choice;
  if (u) return { value: u, source: "user_override" };
  const m = metaCtx(draft, contextSnapshot);
  if (m?.pixel_id) {
    return { value: m.pixel_id, source: "context", asOf: m.as_of || undefined };
  }
  return NULL_RESULT;
}

/** No default — user must pick. @returns {EffectiveValue} */
export function effectiveProductId(draft) {
  const u = draft?.user_inputs?.product_id_choice;
  if (u) return { value: u, source: "user_override" };
  return NULL_RESULT;
}

/** Industry-driven; classifier decides if HARD. @returns {EffectiveValue} */
export function effectiveSubNiche(draft) {
  const u = draft?.user_inputs?.sub_niche_choice;
  if (u) return { value: u, source: "user_override" };
  return NULL_RESULT;
}

/** First available context audience as default. @returns {EffectiveValue}
 *
 * Note on the "cold_prospecting" sentinel: when the user explicitly picks
 * cold prospecting at the customer-list step, customer_list_choice is set to
 * the string "cold_prospecting" (not a real audience ID, not null). For
 * downstream consumers asking "did the user pick a custom audience?" the
 * sentinel resolves to NULL_RESULT (treated like skipped) so UI / autopick
 * logic doesn't try to look up an audience with that ID.
 *
 * The gap classifier and computeBudgetRecommendation explicitly check for
 * `!= null` (which the sentinel satisfies) so they can distinguish "user
 * confirmed cold" from "user hasn't picked yet".
 */
export function effectiveCustomerList(draft, contextSnapshot) {
  const u = draft?.user_inputs?.customer_list_choice;
  if (u && u !== "cold_prospecting") return { value: u, source: "user_override" };
  const m = metaCtx(draft, contextSnapshot);
  const audiences = m?.audiences;
  if (Array.isArray(audiences) && audiences.length > 0) {
    return { value: audiences[0].id, source: "context", asOf: m.as_of || undefined };
  }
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
