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
import { deriveGeoSummary } from "./helpers/geoSummary";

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
  // Refresh the brief's display label so it tracks the edit (formatGeoSummary
  // prefers geo_summary over deriving from targeting).
  return { ...fanOutAdSets(planData, (a) => applyGeo(a, geo)), geo_summary: deriveGeoSummary(geo) };
}

/**
 * Convert a region intent (the campaign_defaults.geo.intent shape the
 * RegionPicker produces) into the normalized plan geo { countries, regions,
 * custom_locations }. Mirrors translateSavedGeoIntent (server, proposeCampaignPlan)
 * so chat-built and brief-edited plans land the same geo shape.
 */
export function intentToPlanGeo(intent) {
  const US = { countries: ["US"], regions: [], custom_locations: [] };
  if (!intent || typeof intent !== "object") return US;
  switch (intent.type) {
    case "local": {
      const a = intent.address || {};
      if (!(Number.isFinite(a.lat) && Number.isFinite(a.lng))) return US;
      const radius = Math.min(50, Math.max(1, Math.round(intent.radius || 25)));
      return {
        countries: [], regions: [],
        custom_locations: [{
          latitude: a.lat, longitude: a.lng, radius,
          distance_unit: intent.unit === "kilometer" ? "kilometer" : "mile",
        }],
      };
    }
    case "states":
      return { countries: [], regions: Array.isArray(intent.states) ? intent.states : [], custom_locations: [] };
    case "countries":
      return {
        countries: Array.isArray(intent.countries) && intent.countries.length ? intent.countries : ["US"],
        regions: [], custom_locations: [],
      };
    case "nationwide":
    default:
      return { countries: [intent.country || "US"], regions: [], custom_locations: [] };
  }
}

// Write geo onto an ad set in BOTH the flat shape push.js + translateAdSet read
// AND the nested geo_locations shape display readers use, so they never disagree.
function applyGeoFull(adSet, geo) {
  const flat = {
    countries: geo.countries || [],
    regions: geo.regions || [],
    custom_locations: geo.custom_locations || [],
  };
  return {
    ...adSet,
    targeting: { ...(adSet?.targeting || {}), ...flat, geo_locations: { ...flat } },
  };
}

/**
 * Build a plan_data update from a full region intent (all four targeting types).
 * Fans the geo across every ad set and refreshes the brief's geo_summary label.
 * Used by the brief Region editor (chat country-only edits still use
 * buildRegionUpdate).
 */
export function buildGeoUpdate(planData, intent) {
  const geo = intentToPlanGeo(intent);
  return {
    ...fanOutAdSets(planData, (a) => applyGeoFull(a, geo)),
    geo_summary: intent?.label || deriveGeoSummary(geo),
  };
}

/**
 * Derive a RegionPicker initial intent from a plan's current geo, so opening the
 * editor reflects what the plan targets today. The local address isn't stored on
 * the plan (only lat/lng/radius), so callers pass the brand-kit address to
 * prefill the "Near my business" field.
 */
export function planToRegionIntent(planData, storedAddress = null) {
  const geo = firstGeoTargeting(planData);
  if (geo.custom_locations.length) {
    const cl = geo.custom_locations[0];
    return {
      type: "local",
      address: storedAddress || null,
      radius: cl.radius || 25,
      unit: cl.distance_unit === "kilometer" ? "kilometer" : "mile",
    };
  }
  if (geo.regions.length) {
    return {
      type: "states",
      states: geo.regions.map((r) => (typeof r === "string" ? r : r?.code || r?.key)).filter(Boolean),
    };
  }
  const countries = geo.countries.length ? geo.countries : ["US"];
  if (countries.length === 1 && countries[0] === "US") return { type: "nationwide", country: "US" };
  return { type: "countries", countries };
}

function firstGeoTargeting(planData) {
  for (const a of collectAllAdSets(planData)) {
    const t = a?.targeting || {};
    const geo = t.geo_locations || { countries: t.countries, regions: t.regions, custom_locations: t.custom_locations };
    const countries = Array.isArray(geo.countries) ? geo.countries : [];
    const regions = Array.isArray(geo.regions) ? geo.regions : [];
    const custom = Array.isArray(geo.custom_locations) ? geo.custom_locations : [];
    if (countries.length || regions.length || custom.length) {
      return { countries, regions, custom_locations: custom };
    }
  }
  return { countries: ["US"], regions: [], custom_locations: [] };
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

// Swap only the CBO/ABO token of a delivery_type, preserving the audience
// suffix (ADVANTAGE_AUDIENCE vs PLAIN). Advantage+ Shopping (ASC) is inherently
// campaign-budget, so it never converts to ABO.
function swapBudgetLevel(deliveryType, level) {
  if (deliveryType === "ADVANTAGE_PLUS_SHOPPING") return deliveryType;
  const plain = typeof deliveryType === "string" && deliveryType.includes("PLAIN");
  const token = level === "adset" ? "ABO" : "CBO";
  return `MANUAL_${token}_${plain ? "PLAIN" : "ADVANTAGE_AUDIENCE"}`;
}

/**
 * Set budget control: CBO (campaign budget, Meta allocates) vs ABO (fixed
 * per-ad-set budgets). Writes budget_level + a delivery_type whose CBO/ABO
 * token matches, keeping the Advantage+/plain audience suffix intact.
 */
export function buildBudgetLevelUpdate(planData, level) {
  const lvl = level === "adset" ? "adset" : "campaign";
  const update = { budget_level: lvl };
  if (Array.isArray(planData.campaigns)) {
    update.campaigns = planData.campaigns.map((c) => ({
      ...c,
      budget_level: lvl,
      delivery_type: swapBudgetLevel(c.delivery_type, lvl),
    }));
  }
  if (planData.delivery_type) update.delivery_type = swapBudgetLevel(planData.delivery_type, lvl);
  return update;
}

/**
 * Set the audience approach across every ad set. Advantage+ hands targeting to
 * Meta (age/gender become soft hints Meta can exceed, so we only set the flag).
 * Detailed targeting is manual: advantage_audience off + a hard age range and
 * gender. Written flat (age_min/age_max/genders) to match the push + display
 * read. genders: [] = all, [1] = men, [2] = women.
 */
export function buildAudienceUpdate(planData, { advantage, ageMin, ageMax, genders } = {}) {
  if (advantage !== false) {
    return fanOutAdSets(planData, (a) => ({
      ...a,
      targeting: { ...(a?.targeting || {}), advantage_audience: true },
    }));
  }
  const lo = Math.min(65, Math.max(13, Math.round(Number(ageMin) || 18)));
  const hi = Math.min(65, Math.max(lo, Math.round(Number(ageMax) || 65)));
  const g = Array.isArray(genders) ? genders.filter((x) => x === 1 || x === 2) : [];
  return fanOutAdSets(planData, (a) => ({
    ...a,
    targeting: { ...(a?.targeting || {}), advantage_audience: false, age_min: lo, age_max: hi, genders: g },
  }));
}

/**
 * Set the bid strategy across every ad set. COST_CAP carries a cost-cap amount
 * (the most you'll pay per result, cents); the automatic strategy clears it.
 */
export function buildBidStrategyUpdate(planData, strategy, bidAmountCents = null) {
  const strat = strategy === "COST_CAP" ? "COST_CAP" : "LOWEST_COST_WITHOUT_CAP";
  const amount = strat === "COST_CAP" && Number(bidAmountCents) > 0 ? Math.round(Number(bidAmountCents)) : null;
  return fanOutAdSets(planData, (a) => ({ ...a, bid_strategy: strat, bid_amount_cents: amount }));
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
