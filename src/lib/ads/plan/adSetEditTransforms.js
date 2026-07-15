/**
 * Per-ad-set edit builders — produce the `plan_data` update partial that
 * `PATCH /api/plans/[id]` deep-merges (which overwrites arrays wholesale, so
 * each builder returns the FULL modified ad-set container).
 *
 * Unlike planEditTransforms' fanOutAdSets (which changes EVERY ad set), these
 * change ONE ad set by index — that's what lets a single campaign mix an Instant
 * Form ad set with a website ad set. The plan-level lead_conversion_location is
 * left alone (it's only the default; per-ad-set conversion_location wins).
 *
 * See BLOT-AD-SETS-PAGE-PLAN.md.
 */

import { getAdSets } from "./adSetAccessors";
import { intentToPlanGeo } from "./planEditTransforms";

/** Build the minimal update partial that replaces the ad-set list in-shape. */
function adSetContainerPartial(planData, nextAdSets) {
  if (Array.isArray(planData?.ad_sets)) return { ad_sets: nextAdSets };
  if (Array.isArray(planData?.campaigns?.[0]?.ad_sets)) {
    return {
      campaigns: planData.campaigns.map((c, i) => (i === 0 ? { ...c, ad_sets: nextAdSets } : c)),
    };
  }
  if (Array.isArray(planData?.audience?.ad_sets)) {
    return { audience: { ...planData.audience, ad_sets: nextAdSets } };
  }
  return {};
}

/** Even budget re-split across N ad sets (remainder to the first), as pct. */
function evenSplit(n) {
  if (n <= 0) return [];
  const base = Math.floor(100 / n);
  const out = Array(n).fill(base);
  out[0] += 100 - base * n;
  return out;
}

function withEvenSplit(adSets) {
  const pcts = evenSplit(adSets.length);
  return adSets.map((a, i) => ({ ...a, budget_split_pct: pcts[i] }));
}

/**
 * Set ONE ad set's conversion location. Mirrors buildDestinationUpdate's field
 * mapping (optimization_goal / destination_type / promoted_object) so an edit
 * produces the same shapes the builder + push resolver expect — but only for the
 * ad set at `index`. WEBSITE also stamps the ad set's landing_url.
 */
export function buildAdSetDestinationUpdate(planData, index, location, landingUrl = null) {
  const loc = location === "WEBSITE" ? "WEBSITE" : "INSTANT_FORM";
  const pixelId = planData?.pixel_id || null;
  const optimization_goal = loc === "WEBSITE" ? "OFFSITE_CONVERSIONS" : "LEAD_GENERATION";
  const destination_type = loc === "WEBSITE" ? "WEBSITE" : "ON_AD";

  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const prev = a.promoted_object || {};
    const promoted_object =
      loc === "WEBSITE"
        ? { pixel_id: pixelId, custom_event_type: "LEAD", page_id: null, application_id: null, object_store_url: null }
        : { pixel_id: null, custom_event_type: null, page_id: prev.page_id || null, application_id: null, object_store_url: null };
    return {
      ...a,
      conversion_location: loc,
      optimization_goal, optimization_event: "LEAD", destination_type, promoted_object,
      ...(loc === "WEBSITE" ? { landing_url: landingUrl || a.landing_url || null } : {}),
    };
  });
  return adSetContainerPartial(planData, next);
}

/** Set ONE website ad set's landing URL (no destination change). */
export function buildAdSetLandingUrlUpdate(planData, index, landingUrl) {
  const next = getAdSets(planData).map((a, i) => (i === index ? { ...a, landing_url: landingUrl || null } : a));
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's audience (per-ad-set twin of buildAudienceUpdate). Advantage+
 * hands targeting to Meta (flag only); detailed targeting is a hard age range +
 * gender. Written flat (age_min/age_max/genders) to match the push + display read.
 * genders: [] = all, [1] = men, [2] = women. Mirrors the plan-level normalization.
 */
export function buildAdSetAudienceUpdate(planData, index, { advantage, ageMin, ageMax, genders } = {}) {
  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const t = a?.targeting || {};
    if (advantage !== false) {
      return { ...a, targeting: { ...t, advantage_audience: true } };
    }
    const lo = Math.min(65, Math.max(13, Math.round(Number(ageMin) || 18)));
    const hi = Math.min(65, Math.max(lo, Math.round(Number(ageMax) || 65)));
    const g = Array.isArray(genders) ? genders.filter((x) => x === 1 || x === 2) : [];
    return { ...a, targeting: { ...t, advantage_audience: false, age_min: lo, age_max: hi, genders: g } };
  });
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's geographic region (per-ad-set twin of buildGeoUpdate). Writes
 * BOTH the flat keys and the nested geo_locations so the display readers + push
 * agree. `intent` is the RegionPicker selection ({ type, ... , address? }).
 */
export function buildAdSetGeoUpdate(planData, index, intent) {
  const geo = intentToPlanGeo(intent);
  const localAddress = intent?.type === "local" ? intent.address || null : null;
  const flat = {
    countries: geo.countries || [],
    regions: geo.regions || [],
    custom_locations: geo.custom_locations || [],
  };
  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const t = a?.targeting || {};
    return {
      ...a,
      targeting: {
        ...t,
        ...flat,
        geo_locations: { ...flat },
        local_address: flat.custom_locations.length ? localAddress : null,
      },
    };
  });
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's daily budget (cents). Only meaningful under ad-set budgets
 * (ABO) — with a campaign budget (CBO) Meta distributes automatically, so the UI
 * gates editing. budget_cents wins at push over budget_split_pct; we leave the
 * split in place so a lifetime campaign's per-ad-set share is untouched.
 */
export function buildAdSetBudgetUpdate(planData, index, dailyCents) {
  const cents = Math.max(0, Math.round(Number(dailyCents) || 0));
  const next = getAdSets(planData).map((a, i) => (i === index ? { ...a, budget_cents: cents } : a));
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's custom audiences — include (target) + exclude. Both are
 * stored as `[{ id }]` on the ad set's targeting, matching the shape push reads
 * (custom_audiences / excluded_custom_audiences). `include` and `exclude` are
 * arrays of Meta audience IDs; the caller keeps them disjoint (Meta rejects an
 * id in both). Empty arrays clear that side.
 */
export function buildAdSetCustomAudiencesUpdate(planData, index, { include = [], exclude = [] } = {}) {
  const toRefs = (ids) => [...new Set((Array.isArray(ids) ? ids : []).filter(Boolean).map(String))].map((id) => ({ id }));
  const inc = toRefs(include);
  const exc = toRefs(exclude);
  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const t = a?.targeting || {};
    return { ...a, targeting: { ...t, custom_audiences: inc, excluded_custom_audiences: exc } };
  });
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's detailed-targeting interests. Stored as [{ id, name }] on the
 * ad set's targeting (the shape push reads + Meta needs back). Deduped by id;
 * name is required so push can send it and the chip can render. Empty clears.
 */
export function buildAdSetInterestsUpdate(planData, index, interests) {
  const seen = new Set();
  const clean = (Array.isArray(interests) ? interests : [])
    .map((i) => ({ id: String(i?.id ?? ""), name: i?.name || "" }))
    .filter((i) => {
      if (!i.id || !i.name || seen.has(i.id)) return false;
      seen.add(i.id);
      return true;
    });
  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const t = a?.targeting || {};
    return { ...a, targeting: { ...t, interests: clean } };
  });
  return adSetContainerPartial(planData, next);
}

/** Valid Meta ad platforms for manual placement. Order = display order. */
export const PLACEMENT_PLATFORMS = ["facebook", "instagram", "audience_network", "messenger"];

/**
 * Set ONE ad set's placements. Advantage+ (automatic) = no publisher_platforms,
 * which is how push signals "let Meta deliver everywhere" — so automatic stores
 * an empty array (push guards on length). Manual stores the chosen platforms.
 * Invalid platform names are dropped. Positions are left to Meta (all valid ones
 * per platform) — position-level control is a later slice.
 */
export function buildAdSetPlacementsUpdate(planData, index, { automatic, platforms } = {}) {
  const picked = automatic
    ? []
    : [...new Set((Array.isArray(platforms) ? platforms : []).filter((p) => PLACEMENT_PLATFORMS.includes(p)))];
  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const t = a?.targeting || {};
    return { ...a, targeting: { ...t, publisher_platforms: picked } };
  });
  return adSetContainerPartial(planData, next);
}

/** Duplicate the last ad set as a new one (fresh name + local id), re-split budget evenly. */
export function buildAddAdSet(planData) {
  const adSets = getAdSets(planData);
  const base = adSets[adSets.length - 1] || {};
  const n = adSets.length + 1;
  const copy = {
    ...base,
    name: `Ad set ${n}`,
    role: base.role || "prospecting",
    ad_set_id_local: `local_adset_${n}`,
    lead_form_id: null, // a fresh ad set picks its own form / destination
    lead_form_name: null,
  };
  return adSetContainerPartial(planData, withEvenSplit([...adSets, copy]));
}

/** Remove the ad set at `index`, re-split budget across the rest. Never removes the last one. */
export function buildRemoveAdSet(planData, index) {
  const adSets = getAdSets(planData);
  if (adSets.length <= 1) return {}; // keep at least one ad set
  const next = adSets.filter((_, i) => i !== index);
  return adSetContainerPartial(planData, withEvenSplit(next));
}
