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

/**
 * The pixel PINNED to this plan — the one the user approved (or Blot
 * auto-resolved) at plan/review time. Push launches on exactly this pixel;
 * it never re-decides. Covers both persisted shapes: the buildSalesPlan
 * shape (campaign.promoted_object) and the v5 campaigns[] shape (plan-level
 * pixel_id stamped by llmPlanToPlanData).
 *
 * @param {Object} planData
 * @returns {string | null}
 */
export function getPlanPixelId(planData) {
  return (
    planData?.campaign?.promoted_object?.pixel_id ||
    planData?.pixel_id ||
    planData?.campaigns?.[0]?.promoted_object?.pixel_id ||
    null
  );
}

/**
 * Pin a pixel onto a plan (returns a new plan_data, does not mutate).
 * Writes the plan-level pixel_id and, when the buildSalesPlan shape is
 * present, keeps campaign.promoted_object.pixel_id in sync so
 * planNeedsPixel and the brief read one truth.
 *
 * @param {Object} planData
 * @param {string} pixelId
 * @returns {Object} updated plan_data
 */
export function pinPlanPixel(planData, pixelId) {
  const next = { ...(planData || {}), pixel_id: pixelId };
  if (next.campaign?.promoted_object) {
    next.campaign = {
      ...next.campaign,
      promoted_object: { ...next.campaign.promoted_object, pixel_id: pixelId },
    };
  }
  return next;
}

/**
 * The ad account PINNED to this plan — the one the user chose (or Blot
 * resolved) at review time. Push launches on exactly this account when
 * present; it never re-picks. A user with several connected accounts has
 * one user_integrations row per account, so the plan needs to record which
 * one this campaign runs on. Null when unpinned (push falls back to the
 * user's first connected account).
 *
 * @param {Object} planData
 * @returns {string | null}
 */
export function getPlanAdAccountId(planData) {
  return planData?.ad_account_id || null;
}

/**
 * Pin an ad account onto a plan (returns a new plan_data, does not mutate).
 *
 * @param {Object} planData
 * @param {string} adAccountId
 * @returns {Object} updated plan_data
 */
export function pinPlanAdAccount(planData, adAccountId) {
  return { ...(planData || {}), ad_account_id: adAccountId };
}
