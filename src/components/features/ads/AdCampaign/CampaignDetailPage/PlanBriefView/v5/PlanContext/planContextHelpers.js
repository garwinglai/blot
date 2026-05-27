// Pure helpers shared by the Summary context block's editors. v5 plan_data
// carries up to three parallel ad-set structures (v4 flat, first-wave v5,
// strategist-v5 nested); region edits have to fan across all of them so the
// downstream consumers stay consistent. Customer-list extraction is moved
// here so the row can render before the swap endpoint exists.

import { toDailyCents } from "@/lib/utils/budget";

/**
 * Return the country code rendered by the Summary's Region row. Falls back
 * to "US" — matches normalizeGeo's default so the brief never reads blank.
 */
export function pickCurrentCountry(planData) {
  const adSets = collectAllAdSets(planData);
  for (const adSet of adSets) {
    const country = adSet?.targeting?.geo_locations?.countries?.[0]
      || adSet?.targeting?.countries?.[0];
    if (country) return country;
  }
  return "US";
}

/**
 * Build a partial plan_data update that sets every ad-set's geo_locations
 * to the new country (single-country, no regions, no custom locations).
 * The deep-merge in PATCH overwrites arrays wholesale, so we have to send
 * complete arrays — return the full ad_sets / audience.ad_sets /
 * campaigns trees that exist on the current plan_data.
 */
export function buildRegionUpdate(planData, countryCode) {
  const geo = { countries: [countryCode], regions: [], custom_locations: [] };
  const update = {};

  if (Array.isArray(planData.ad_sets)) {
    update.ad_sets = planData.ad_sets.map((a) => applyGeo(a, geo));
  }
  if (Array.isArray(planData.audience?.ad_sets)) {
    update.audience = {
      ...(planData.audience || {}),
      ad_sets: planData.audience.ad_sets.map((a) => applyGeo(a, geo)),
    };
  }
  if (Array.isArray(planData.campaigns)) {
    update.campaigns = planData.campaigns.map((c) => ({
      ...c,
      ad_sets: Array.isArray(c.ad_sets) ? c.ad_sets.map((a) => applyGeo(a, geo)) : c.ad_sets,
    }));
  }
  return update;
}

function applyGeo(adSet, geo) {
  return {
    ...adSet,
    targeting: { ...(adSet?.targeting || {}), geo_locations: geo },
  };
}

/**
 * Resolve the product context the Summary's Product row renders. Two
 * complications on v5 plans:
 *   1. `pd.product_focus` is a STRING (the product name) on strategist-v5
 *      plans — NOT the v4 ProductFocus object. So price/margin can't come
 *      from there. Only useful for name fallback.
 *   2. `pd.product` may be {} or null on fresh drafts; the cascaded values
 *      the rest of the brief uses live on dashboard / source_inputs_snapshot
 *      / brandKit.
 * Walks them in priority order so the row never reads blank when a sibling
 * surface (e.g. ExpectedOutcomes) has a value.
 */
export function pickProductContext({ planData, vm, brandKit, products }) {
  const pd = planData || {};
  const v4Product = vm?.product || {};
  // product_focus is a string on strategist-v5, an object on v4/first-wave v5.
  const focusObj = (pd.product_focus && typeof pd.product_focus === "object") ? pd.product_focus : {};
  const focusName = typeof pd.product_focus === "string" ? pd.product_focus : null;
  const business = brandKit?.business || {};

  // Look up the user's product row when the plan only references it by id
  // or name. The products row carries the authoritative price/AOV/margin
  // and is what surfaces like the Overview tab read from.
  const productId = v4Product.productId || pd.product?.product_id || pd.product?.id || null;
  const candidateName = v4Product.name || pd.product?.name || focusObj.name || focusName || null;
  const productRow = findProductRow(products, productId, candidateName);

  const name = v4Product.name
    ?? pd.product?.name
    ?? focusObj.name
    ?? focusName
    ?? productRow?.title
    ?? pd.campaign_name
    ?? null;

  const priceCents = pd.price_cents
    ?? v4Product.priceCents
    ?? pd.product?.price_cents
    ?? focusObj.price_cents
    ?? pd.source_inputs_snapshot?.price_cents
    ?? productRow?.price_cents
    ?? null;

  const aovCents = vm?.economics?.aovCents
    ?? pd.economics?.aov_cents
    ?? pd.aov_cents
    ?? pd.source_inputs_snapshot?.aov_cents
    ?? productRow?.aov_cents
    ?? brandKit?.aov_cents
    ?? business?.aov_cents_override
    ?? business?.aov_cents_computed
    ?? null;

  const marginPercent = vm?.economics?.marginPercent
    ?? pd.economics?.margin_percent
    ?? pd.margin_percent
    ?? pd.source_inputs_snapshot?.margin_percent
    ?? productRow?.margin_percent
    ?? brandKit?.profit_margin_percent
    ?? business?.profit_margin_percent
    ?? null;

  return { name, priceCents, aovCents, marginPercent };
}

function findProductRow(products, productId, name) {
  if (!Array.isArray(products) || products.length === 0) return null;
  if (productId) {
    const byId = products.find((p) => p.dbId === productId || p.id === productId);
    if (byId) return byId;
  }
  if (name) {
    const lowered = name.trim().toLowerCase();
    const byName = products.find((p) => p?.title && p.title.trim().toLowerCase() === lowered);
    if (byName) return byName;
  }
  return null;
}

/**
 * Resolve daily budget + duration for the Summary's Budget + Schedule rows.
 *
 * v5 plans store `daily_budget_cents` at the top level of plan_data, while
 * the v4 view-model reads it from `pd.campaign.daily_budget_cents`. On v5
 * plans `pd.campaign` is empty so vm.dailyCents falls to null — even though
 * the value exists. This walks both paths and falls back to recomputing
 * from a lifetime budget when neither daily field is set.
 */
export function pickBudgetContext({ planData, vm }) {
  const pd = planData || {};
  const durationDays = vm?.durationDays
    ?? pd.schedule?.duration_days
    ?? null;

  const dailyCents = (vm?.dailyCents != null && vm.dailyCents > 0 ? vm.dailyCents : null)
    ?? (pd.daily_budget_cents != null && pd.daily_budget_cents > 0 ? pd.daily_budget_cents : null)
    ?? (pd.budget_cents && pd.budget_period
        ? toDailyCents(pd.budget_cents, pd.budget_period, durationDays || 14)
        : null);

  return { dailyCents: dailyCents || null, durationDays };
}

/**
 * Walk every ad-set structure on plan_data and return them flat. Used by
 * pickCurrentCountry and by the customer-list resolver to know which ad-sets
 * carry audience refs.
 */
function collectAllAdSets(planData) {
  if (!planData) return [];
  const out = [];
  if (Array.isArray(planData.ad_sets)) out.push(...planData.ad_sets);
  if (Array.isArray(planData.audience?.ad_sets)) out.push(...planData.audience.ad_sets);
  if (Array.isArray(planData.campaigns)) {
    for (const c of planData.campaigns) {
      if (Array.isArray(c.ad_sets)) out.push(...c.ad_sets);
    }
  }
  return out;
}
