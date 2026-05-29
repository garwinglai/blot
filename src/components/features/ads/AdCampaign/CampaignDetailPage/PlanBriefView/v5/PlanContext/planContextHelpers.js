// Pure helpers shared by the Summary context block's editors. v5 plan_data
// carries up to three parallel ad-set structures (v4 flat, first-wave v5,
// strategist-v5 nested); region edits have to fan across all of them so the
// downstream consumers stay consistent. Customer-list extraction is moved
// here so the row can render before the swap endpoint exists.

import { toDailyCents } from "@/lib/utils/budget";
import { getPlanProduct, getPlanProductName } from "@/lib/ads/plan/planAccessors";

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
 * Apply a per-ad-set transform across every ad-set structure on plan_data.
 * v5 carries up to three parallel trees (v4 flat `ad_sets`, first-wave
 * `audience.ad_sets`, strategist `campaigns[].ad_sets`); the PATCH
 * deep-merge overwrites arrays wholesale, so an edit has to return every
 * tree that exists, fully rebuilt. Shared by the geo / audience /
 * optimization-event update builders below.
 */
export function fanOutAdSets(planData, transform) {
  const update = {};
  if (Array.isArray(planData.ad_sets)) {
    update.ad_sets = planData.ad_sets.map(transform);
  }
  if (Array.isArray(planData.audience?.ad_sets)) {
    update.audience = {
      ...(planData.audience || {}),
      ad_sets: planData.audience.ad_sets.map(transform),
    };
  }
  if (Array.isArray(planData.campaigns)) {
    update.campaigns = planData.campaigns.map((c) => ({
      ...c,
      ad_sets: Array.isArray(c.ad_sets) ? c.ad_sets.map(transform) : c.ad_sets,
    }));
  }
  return update;
}

/**
 * Build a partial plan_data update that sets every ad-set's geo_locations.
 * countryCode is required; regions is an optional array of Meta region
 * keys (e.g. US state keys) targeted within that country.
 */
export function buildRegionUpdate(planData, countryCode, regions = []) {
  const geo = { countries: [countryCode], regions, custom_locations: [] };
  return fanOutAdSets(planData, (a) => applyGeo(a, geo));
}

function applyGeo(adSet, geo) {
  return {
    ...adSet,
    targeting: { ...(adSet?.targeting || {}), geo_locations: geo },
  };
}

/**
 * Toggle Advantage+ audience across every ad set. Writes the v5 flat
 * boolean `targeting.advantage_audience` (what the brief reads) so the
 * Audience row re-derives immediately after save.
 */
export function buildAdvantageAudienceUpdate(planData, enabled) {
  return fanOutAdSets(planData, (a) => ({
    ...a,
    targeting: { ...(a?.targeting || {}), advantage_audience: enabled },
  }));
}

/**
 * Set the optimization (conversion) event. Writes both the plan-level
 * `optimization_event` (what Meta push + analyzer read) and every ad-set's
 * copy so the Campaign-setup row and downstream stay consistent.
 */
export function buildOptimizationEventUpdate(planData, event) {
  return {
    optimization_event: event,
    ...fanOutAdSets(planData, (a) => ({ ...a, optimization_event: event })),
  };
}

/**
 * Set the campaign objective. Writes top-level `objective` plus every
 * campaign's copy. Callers should pair this with the PATCH `regenerate`
 * flag so the optimization-event cascade re-runs for the new objective.
 */
export function buildObjectiveUpdate(planData, objective) {
  const update = { objective };
  if (Array.isArray(planData.campaigns)) {
    update.campaigns = planData.campaigns.map((c) => ({ ...c, objective }));
  }
  return update;
}

/**
 * Resolve the product context the Summary's Product row renders.
 *
 * Identity (name, price, margin, landing) comes from the canonical
 * `product_focus` object (planAccessors). AOV is a plan-level economics
 * concept (basket value), distinct from the product's unit price, so it walks
 * economics → snapshot → product row → brand kit. The product row is the
 * authoritative price/AOV/margin source when the plan references it by id/name.
 */
export function pickProductContext({ planData, vm, brandKit, products }) {
  const pd = planData || {};
  const focus = getPlanProduct(pd) || {};
  const focusName = getPlanProductName(pd);
  const business = brandKit?.business || {};

  const productRow = findProductRow(products, focus.product_id || null, focus.name || focusName || null);

  const name = focus.name
    ?? focusName
    ?? productRow?.title
    ?? pd.campaign_name
    ?? null;

  const priceCents = focus.price_cents
    ?? pd.price_cents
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

  const marginPercent = focus.margin_percent
    ?? vm?.economics?.marginPercent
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
