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
