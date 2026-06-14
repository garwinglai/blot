/**
 * Pure plan_data edit transforms — the single source of truth for turning a
 * single intent (set region, set objective, set optimization event, set AOV,
 * resize the test) into the exact plan_data partial the PATCH route merges.
 *
 * Shared by BOTH edit surfaces so chat edits and the manual brief editors
 * produce byte-identical writes:
 *   - The brief editors import these via planContextHelpers (re-export).
 *   - The chat apply bridge (applyPlanEdit) imports them directly.
 *
 * v5 plan_data carries up to three parallel ad-set trees (v4 flat `ad_sets`,
 * first-wave `audience.ad_sets`, strategist `campaigns[].ad_sets`). The PATCH
 * deep-merge overwrites arrays wholesale, so any per-ad-set edit must return
 * every tree that exists, fully rebuilt. fanOutAdSets handles that.
 */

import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";

/**
 * Apply a per-ad-set transform across every ad-set structure on plan_data.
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

function applyGeo(adSet, geo) {
  return {
    ...adSet,
    targeting: { ...(adSet?.targeting || {}), geo_locations: geo },
  };
}

/**
 * Build a partial plan_data update that sets every ad-set's geo_locations.
 */
export function buildRegionUpdate(planData, countryCode, regions = []) {
  const geo = { countries: [countryCode], regions, custom_locations: [] };
  return fanOutAdSets(planData, (a) => applyGeo(a, geo));
}

/**
 * Toggle Advantage+ audience across every ad set (v5 flat boolean).
 */
export function buildAdvantageAudienceUpdate(planData, enabled) {
  return fanOutAdSets(planData, (a) => ({
    ...a,
    targeting: { ...(a?.targeting || {}), advantage_audience: enabled },
  }));
}

/**
 * Set the optimization (conversion) event. Writes the plan-level field Meta
 * push + analyzer read, plus every ad-set's copy.
 */
export function buildOptimizationEventUpdate(planData, event) {
  return {
    optimization_event: event,
    ...fanOutAdSets(planData, (a) => ({ ...a, optimization_event: event })),
  };
}

/**
 * Set the campaign objective. Writes top-level `objective` plus every
 * campaign's copy. Pair with the PATCH `goal` regenerate flag.
 */
export function buildObjectiveUpdate(planData, objective) {
  const update = { objective };
  if (Array.isArray(planData.campaigns)) {
    update.campaigns = planData.campaigns.map((c) => ({ ...c, objective }));
  }
  return update;
}

/**
 * Set product AOV (basket value, cents). Mirrors ProductEditor — writes every
 * persistence path the regenerate cascade + view model read so all surfaces
 * re-derive consistently.
 */
export function buildAovUpdate(aovCents) {
  return {
    aov_cents: aovCents,
    economics: { aov_cents: aovCents },
    source_inputs_snapshot: { aov_cents: aovCents },
  };
}

/**
 * Resize the creative test. Either `angles` or `ads` (or both) may be set;
 * the other holds at its current value, and ads_per_angle is recomputed —
 * matching TestingEditor. test_structure deep-merges, preserving siblings.
 */
export function buildTestStructureUpdate(planData, { angles, ads } = {}) {
  const pd = planData || {};
  const current = getAdAndAngleCounts(pd);
  const nextAngles = angles != null ? angles : pd.test_structure?.angles_planned ?? current.angleCount;
  const nextAds = ads != null ? ads : pd.test_structure?.ad_count ?? current.adCount;
  const a = Math.max(1, Number(nextAngles) || 1);
  const d = Math.max(1, Number(nextAds) || 1);
  return { test_structure: { angles_planned: a, ad_count: d, ads_per_angle: Math.ceil(d / a) } };
}

/**
 * The country code the plan currently targets. Falls back to "US" so the
 * brief never renders blank (matches normalizeGeo's default).
 */
export function pickCurrentCountry(planData) {
  for (const adSet of collectAllAdSets(planData)) {
    const country = adSet?.targeting?.geo_locations?.countries?.[0]
      || adSet?.targeting?.countries?.[0];
    if (country) return country;
  }
  return "US";
}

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

/**
 * Recursively merge `updates` into `base`, preserving sibling fields inside
 * nested objects. Arrays and primitives in `updates` overwrite. Mirrors the
 * server-side deepMergePlanData in /api/plans/[id] so the compose loop in
 * applyPlanEdit lands fan-out edits the same way the PATCH route will.
 */
export function deepMergePlanData(base, updates) {
  if (base == null || typeof base !== "object" || Array.isArray(base)) return updates;
  if (updates == null || typeof updates !== "object" || Array.isArray(updates)) return updates;
  const result = { ...base };
  for (const [key, value] of Object.entries(updates)) {
    if (
      value && typeof value === "object" && !Array.isArray(value) &&
      result[key] && typeof result[key] === "object" && !Array.isArray(result[key])
    ) {
      result[key] = deepMergePlanData(result[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}
