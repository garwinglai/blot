/**
 * What an offer does to the money, stated as a before and an after.
 *
 * The same arithmetic the budget cascade and the plan brief apply at build time, through
 * the same shared helper, run when a strategy is priced so the owner hears how the offer
 * moves break-even before they agree to it.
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
