/**
 * Compute AOV from a Shopify orders array.
 *
 * Caller is responsible for paid-filtering before calling. An optional
 * predicate lets us re-use the same fetch for both shopify_all and
 * shopify_meta cascade entries (avoids a second Shopify API call).
 *
 * @param {Array} paidOrders - Shopify orders, already filtered to paid statuses
 * @param {Function|null} [filterFn] - optional predicate (order) => boolean
 * @param {number} windowDays - the window the orders were pulled over
 * @returns {{ cents: number, sample: number, window_days: number, synced_at: string } | null}
 */
export function aovFromOrders(paidOrders, filterFn, windowDays) {
  if (!Array.isArray(paidOrders) || paidOrders.length === 0) return null;

  const filtered = filterFn ? paidOrders.filter((o) => filterFn(o)) : paidOrders;
  if (filtered.length === 0) return null;

  const totalDollars = filtered.reduce(
    (sum, o) => sum + parseFloat(o.total_price || 0),
    0
  );
  if (!(totalDollars > 0)) return null;

  const aovDollars = totalDollars / filtered.length;
  return {
    cents: Math.round(aovDollars * 100),
    sample: filtered.length,
    window_days: windowDays,
    synced_at: new Date().toISOString(),
  };
}
