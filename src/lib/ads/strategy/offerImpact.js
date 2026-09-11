/**
 * What an offer does to the money, stated as a before and an after.
 *
 * ## Why this is its own function
 *
 * The offer's economic impact is already applied in two places — the budget cascade and
 * the plan brief — through one shared helper, so the budget card and the brief cannot
 * split-brain. But both of those run at BUILD time, long after the owner agreed to a
 * budget that was priced without the offer. Nothing has ever told them the number moved.
 *
 * This is the same arithmetic, run at the moment the offer is decided, so Blot can say
 * "that takes your break-even from $31 to $25" in the turn where it is still free to
 * change their mind. It deliberately reuses applyOfferToEconomics rather than
 * recomputing the impact, because a third opinion on what a discount costs is exactly
 * the split-brain the shared helper exists to prevent.
 *
 * ## ⚠️ REVENUE PER ORDER, NOT THE BASKET AOV
 *
 * Break-even is unit price × margin by default, never the Shopify basket average — a
 * cold first purchase is smaller and the basket is confounded by other items driving
 * it. resolveRevenuePerOrder owns that precedence (measured override → stated LTV for
 * subscriptions → unit price) and this calls it rather than reaching for a price field
 * directly. The parameter it feeds is named `aovCents` and holds revenue per order;
 * that naming lag is documented and deliberate upstream, not a bug to fix here.
 */

import { applyOfferToEconomics } from "@/lib/ads/business/applyOfferEconomics";
import { resolveRevenuePerOrder } from "@/lib/ads/business/resolveRevenuePerOrder";

/** Break-even for one sale: what you can pay to acquire it and still be level. */
function breakEven(revenueCents, marginPct) {
  if (!Number.isFinite(revenueCents) || revenueCents <= 0) return null;
  if (!Number.isFinite(marginPct) || marginPct <= 0) return null;
  const cents = Math.round(revenueCents * (marginPct / 100));
  return cents > 0 ? cents : null;
}

/**
 * @param {Object} args
 * @param {Object|null} args.product   the products row (price_cents, margin_percent, product_type)
 * @param {Object|null} args.offer     the structured offer, or null for full price
 * @param {Object|null} [args.override] a measured/per-plan revenue override
 * @param {number|null} [args.statedLtvCents] subscriptions only
 * @returns {{
 *   applied: boolean,
 *   revenue_source: string|null,
 *   before: {revenue_cents:number|null, margin_pct:number|null, break_even_cents:number|null},
 *   after:  {revenue_cents:number|null, margin_pct:number|null, break_even_cents:number|null},
 *   break_even_delta_cents: number|null,
 *   unknowable: string|null,
 * }}
 */
export function computeOfferImpact({
  product = null, offer = null, override = null, statedLtvCents = null,
} = {}) {
  const revenue = resolveRevenuePerOrder({ override, product, statedLtvCents });
  const baseRevenue = Number.isFinite(revenue?.cents) ? revenue.cents : null;
  const baseMargin = Number.isFinite(product?.margin_percent) ? product.margin_percent : null;

  const before = {
    revenue_cents: baseRevenue,
    margin_pct: baseMargin,
    break_even_cents: breakEven(baseRevenue, baseMargin),
  };

  /**
   * ⚠️ SAY WHAT IS MISSING, DO NOT GUESS AT IT. A break-even computed from an absent
   * price or an absent margin is a confident number resting on nothing, and it would
   * flow into the owner's decision about whether a discount is affordable. Naming the
   * gap lets the caller ask for the one field it needs.
   */
  if (before.break_even_cents == null) {
    return {
      applied: false,
      revenue_source: revenue?.source || null,
      before,
      after: before,
      break_even_delta_cents: null,
      unknowable: baseRevenue == null ? "no_price" : "no_margin",
    };
  }

  const adjusted = applyOfferToEconomics({
    aovCents: baseRevenue,
    marginPct: baseMargin,
    offer,
  });

  const after = {
    revenue_cents: adjusted.aov_cents,
    margin_pct: adjusted.margin_pct,
    break_even_cents: breakEven(adjusted.aov_cents, adjusted.margin_pct),
  };

  return {
    applied: Boolean(adjusted.applied),
    revenue_source: revenue?.source || null,
    before,
    after,
    break_even_delta_cents: after.break_even_cents == null
      ? null
      : after.break_even_cents - before.break_even_cents,
    unknowable: null,
  };
}

/**
 * Is the projected cost per sale now above what a sale can pay for?
 *
 * ⚠️ THE ONE QUESTION AN OFFER CAN CHANGE THE ANSWER TO. A campaign that was
 * comfortably profitable at full price can go underwater on a discount, and that flip
 * is the entire reason to show the owner a number instead of a reassuring sentence.
 * Returns null when either side is unknown rather than a cheerful false.
 */
export function goesUnderwater(impact, projectedCpaCents) {
  const after = impact?.after?.break_even_cents;
  if (!Number.isFinite(after) || !Number.isFinite(projectedCpaCents)) return null;
  const wasFine = Number.isFinite(impact?.before?.break_even_cents)
    ? projectedCpaCents <= impact.before.break_even_cents
    : null;
  const nowFine = projectedCpaCents <= after;
  return { now_underwater: !nowFine, flipped: wasFine === true && !nowFine };
}
