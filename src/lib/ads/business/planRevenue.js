/**
 * planRevenue — one accessor for "what per-order revenue does the break-even /
 * value math use on a persisted plan?"
 *
 * The economics carry THREE distinct numbers, each in its own honest field:
 *   - price_cents             — the advertised UNIT PRICE (product truth).
 *                               The ACQUISITION side (funnel CVR, events) keys
 *                               on this — a customer converts against the price
 *                               they see.
 *   - aov_cents               — the TRUE basket AOV (store/order average, from
 *                               order history or the owner). DISPLAY/CONTEXT
 *                               only — inflated for a cold first purchase, so
 *                               never the break-even base. May be null.
 *   - revenue_per_order_cents — the VALUE the break-even / target-CPA / ROAS /
 *                               projected-revenue math multiplies. Defaults to
 *                               the unit price; a measured, ad-attributed order
 *                               value (Phase 2) or an explicit per-plan override
 *                               can raise it above unit price. THE SoT.
 *
 * Before this split, the break-even value was stuffed into `aov_cents` (a field
 * named for the basket average it did NOT hold). Old persisted plans still look
 * that way, so this reader falls back to `aov_cents` for back-compat — but new
 * plans write `revenue_per_order_cents` and reserve `aov_cents` for the real AOV.
 *
 * @param {Object|null} src — a plan_data object OR its `economics` sub-object.
 * @returns {number|null} per-order revenue in cents for value-side math.
 */
export function planRevenuePerOrderCents(src) {
  if (!src || typeof src !== "object") return null;
  const candidates = [
    src.revenue_per_order_cents,
    src.economics?.revenue_per_order_cents,
    // Legacy: pre-split plans persisted the resolved break-even value here.
    src.aov_cents,
    src.economics?.aov_cents,
  ];
  for (const c of candidates) {
    if (Number.isFinite(c) && c > 0) return c;
  }
  return null;
}
