/**
 * Canonical readers for the plan's product + landing URL.
 *
 * `plan_data.product_focus` is the single product object every surface reads:
 *   { product_id, name, price_cents, margin_percent, image_url, landing_url }
 *
 * These accessors are the ONE place that knows those field names. Readers
 * (creative tab, Meta push, pre-launch checks, dashboard, creative generation)
 * call them instead of reaching into plan_data directly, so the shape can't
 * drift across surfaces again.
 */

/**
 * The canonical product object for a plan, or null.
 * Tolerates legacy rows where product_focus was a bare name string.
 *
 * @param {Object} planData
 * @returns {{ product_id, name, price_cents, margin_percent, image_url, landing_url } | null}
 */
export function getPlanProduct(planData) {
  const focus = planData?.product_focus;
  return focus && typeof focus === "object" ? focus : null;
}

/**
 * The plan's product name, whether product_focus is the canonical object or a
 * legacy bare string.
 *
 * @param {Object} planData
 * @returns {string | null}
 */
export function getPlanProductName(planData) {
  const focus = planData?.product_focus;
  if (typeof focus === "string") return focus || null;
  return focus?.name || null;
}

/**
 * Resolve the plan's landing URL. Prefers the canonical
 * `product_focus.landing_url`; falls back to matching the plan's product
 * against the user's product rows (authoritative `products.product_url`) for
 * rows written before the canonical object existed.
 *
 * @param {Object} planData
 * @param {Array} [products] - rows from useProducts() / the products table
 * @returns {string | null}
 */
export function getPlanLandingUrl(planData, products = []) {
  const focus = getPlanProduct(planData);
  if (focus?.landing_url) return focus.landing_url;

  const refId = focus?.product_id || null;
  const refName = getPlanProductName(planData);
  const row = (products || []).find(
    (p) =>
      (refId && (p.dbId === refId || p.id === refId)) ||
      (refName && p.title?.trim().toLowerCase() === refName.trim().toLowerCase())
  );
  return row?.product_url || null;
}
