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
 * The plan's product in the shape the creative layer reads — the same field
 * names a `products` row uses ({ id, title, price_cents, product_url }) rather
 * than product_focus's own ({ product_id, name, landing_url }).
 *
 * Generation used to read `plan_data.product`, a key nothing has ever written.
 * It resolved to null on every plan, so the whole creative pipeline ran with no
 * product: the ad-copy prompt lost the product name and description, the cohort
 * brief writer never knew what it was selling, and the price never reached the
 * image. Everything downstream reads `.title` / `.price_cents`, so the mapping
 * has to happen here rather than at each consumer.
 *
 * `description` is deliberately absent — buildCreativePhaseContext pulls the
 * live one from the products table, which is fresher than any plan snapshot.
 *
 * @param {Object} planData
 * @returns {{ id, title, price_cents, aov_cents, margin_percent, product_url, image_url } | null}
 */
export function getPlanProductForCreative(planData) {
  const focus = getPlanProduct(planData);
  if (!focus) return null;
  const num = (v) => (Number.isFinite(v) ? v : null);
  return {
    id: focus.product_id || null,
    title: focus.name || null,
    price_cents: num(focus.price_cents),
    aov_cents: num(focus.aov_cents),
    margin_percent: num(focus.margin_percent),
    product_url: focus.landing_url || focus.landing_page_url || null,
    image_url: focus.image_url || null,
  };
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
  // ⚠️ MATCHES EITHER ID ON PURPOSE, AND THAT IS NOT THE SAME AS THE FALLBACKS WE REMOVED.
  // Writing an id leniently mints a wrong one; READING leniently just accepts more history. This
  // walks `product_focus.product_id` values written over a long period, and older ones may hold the
  // Shopify id from back when the callers fell through to it. Keep both until those rows are gone.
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

/**
 * The lead destination for a LEADS plan — INSTANT_FORM (Meta-native in-ad form)
 * or WEBSITE (lead event fires on the landing page).
 *
 * Meta keeps the conversion location on the AD SET, so the ad set is the source
 * of truth: read the (first) ad set's own destination first — its explicit
 * `conversion_location`, else the optimization / promoted_object markers the
 * builder produced (LEAD_GENERATION / page-only promoted_object → Instant Form;
 * OFFSITE_CONVERSIONS / pixel promoted_object → Website). Only fall back to the
 * plan-level `lead_conversion_location` before any ad set exists (early intake),
 * then to INSTANT_FORM (the no-site, no-pixel path that always launches).
 *
 * The plan field is written in lockstep with the ad sets at build / chat time,
 * so this reads identically in the normal case — it only diverges after a
 * per-ad-set destination edit, where the ad set correctly wins (the plan field
 * is a default, not an override). Destination is edited per ad set, not campaign-wide.
 *
 * @param {Object} planData
 * @returns {"INSTANT_FORM" | "WEBSITE"}
 */
export function getPlanLeadDestination(planData) {
  const adSet = firstAdSet(planData);
  if (adSet?.conversion_location === "WEBSITE") return "WEBSITE";
  if (adSet?.conversion_location === "INSTANT_FORM") return "INSTANT_FORM";
  const goal = adSet?.optimization_goal;
  if (goal === "LEAD_GENERATION" || goal === "QUALITY_LEAD") return "INSTANT_FORM";
  if (goal === "OFFSITE_CONVERSIONS") return "WEBSITE";
  const promoted = adSet?.promoted_object || {};
  if (promoted.pixel_id) return "WEBSITE";
  if (promoted.page_id) return "INSTANT_FORM";
  if (planData?.lead_conversion_location === "WEBSITE") return "WEBSITE";
  if (planData?.lead_conversion_location === "INSTANT_FORM") return "INSTANT_FORM";
  return "INSTANT_FORM";
}

/** First ad set across the shapes plan_data persists (v5 campaigns[], flat). */
function firstAdSet(planData) {
  return (
    planData?.ad_sets?.[0] ||
    planData?.campaigns?.[0]?.ad_sets?.[0] ||
    planData?.audience?.ad_sets?.[0] ||
    null
  );
}

/**
 * The Meta Instant Form (leadgen_forms) id pinned to this plan — the form push
 * attaches to the creative CTA (lead_gen_form_id) for the INSTANT_FORM path.
 * Null until Blot creates one. Lives on plan_data (JSONB) like the pixel pin —
 * no schema change.
 *
 * @param {Object} planData
 * @returns {string | null}
 */
export function getPlanLeadFormId(planData) {
  return planData?.lead_form_id || null;
}

/**
 * Pin a lead form onto a plan (returns a new plan_data, does not mutate).
 * Stores the id push attaches plus the human name for the review row.
 *
 * @param {Object} planData
 * @param {{ id: string, name?: string }} form
 * @returns {Object} updated plan_data
 */
export function pinPlanLeadForm(planData, { id, name = null }) {
  return { ...(planData || {}), lead_form_id: id, lead_form_name: name };
}

/**
 * The form spec the user configured in the creative-tab editor — the source of
 * truth the editor repopulates from. Persisted alongside the created form id so
 * an edit round-trips. Privacy policy may be absent on a draft (the launch
 * review flags it). Null before the user has touched the form.
 *
 * @param {Object} planData
 * @returns {Object | null}
 */
export function getPlanLeadFormSpec(planData) {
  return planData?.lead_form_spec || null;
}

/**
 * Store the editor's form spec on the plan (returns new plan_data, no mutate).
 * @param {Object} planData
 * @param {Object} spec
 * @returns {Object} updated plan_data
 */
export function setPlanLeadFormSpec(planData, spec) {
  return { ...(planData || {}), lead_form_spec: spec || null };
}

/** Clear the created form (keeps the spec) — used when a draft loses its privacy URL. */
export function clearPlanLeadForm(planData) {
  return { ...(planData || {}), lead_form_id: null, lead_form_name: null };
}

/**
 * The business homepage — where every ad lands when the plan has no product page of its own.
 *
 * ⚠️ THIS EXISTS BECAUSE THE SAME EXPRESSION WAS WRITTEN TWICE FROM MEMORY AND ONE COPY WAS WRONG
 * IN A WAY NOTHING COULD SEE. `push` read `businessProfile.source_url` off a fresh `business_profiles`
 * row and got the real URL. `proposePlanDocument` read `businessProfile?.source_url ||
 * businessProfile?.url || brandKit?.url` — and NOT ONE of those three keys exists on the objects it
 * is handed: `buildBusinessProfile` returns budget/pixel/niche fields and no URL at all, and
 * `buildBrandKit` calls it `website_url`. So plan-time got `null` on every campaign ever built,
 * while push-time got the homepage, and the two disagreed about where the ads were going.
 *
 * What that cost, live on nomohaus.com 2026-08-29: a plan whose `product_focus` came out null fell
 * through to this fallback, got nothing, and so `checkPlanDestination` SKIPPED — no page read, no
 * analysis stored, no pill — while push would still have sent every click to nomohaus.com. The
 * homepage-fallback warning in `deriveClampNotes` is gated on this same value and had therefore
 * never fired once, on any plan, since it was written.
 *
 * ⚠️ IT TAKES BOTH SHAPES DELIBERATELY. There are two `businessProfile` objects in this codebase —
 * the raw `business_profiles` ROW (push queries it directly) and the derived profile
 * `buildBusinessProfile` returns — and callers do not always know which one they are holding. Read
 * every key that has ever meant "their website" rather than making each caller guess right.
 *
 * @param {Object|null} businessProfile  the raw business_profiles row, or the derived profile
 * @param {Object|null} brandKit         buildBrandKit's output (`website_url`)
 * @returns {string|null}
 */
export function resolveBusinessHomepage(businessProfile = null, brandKit = null) {
  return (
    businessProfile?.source_url
    || businessProfile?.website_url
    || brandKit?.website_url
    || brandKit?.source_url
    || null
  );
}
