/**
 * Per-ad-set accessors.
 *
 * plan_data persists ad sets in one of three shapes — flat `ad_sets[]`, v5
 * `campaigns[0].ad_sets[]`, or `audience.ad_sets[]`. These accessors are the ONE
 * place that normalizes that, so every surface (Ad sets page, push, launch
 * checks, creative binding) reads and writes ad sets one way and the shapes
 * can't drift.
 *
 * Destination is PER-AD-SET now: an ad set's own `conversion_location` wins; an
 * ad set that hasn't set one falls back to the plan-level value. That fallback
 * is lazy migration — existing plans keep working with zero backfill, and a
 * single consolidated ad set behaves exactly as before.
 *
 * See BLOT-AD-SETS-PAGE-PLAN.md.
 */

import { getPlanLeadDestination } from "./planAccessors";

/** The object in plan_data that actually holds `.ad_sets`, or null. */
function adSetContainer(planData) {
  if (Array.isArray(planData?.ad_sets)) return planData;
  if (Array.isArray(planData?.campaigns?.[0]?.ad_sets)) return planData.campaigns[0];
  if (Array.isArray(planData?.audience?.ad_sets)) return planData.audience;
  return null;
}

/** All ad sets for a plan (normalized to a flat list), or []. */
export function getAdSets(planData) {
  return adSetContainer(planData)?.ad_sets ?? [];
}

/** A stable ref for an ad set at a given index — its own id, else the index. */
export function adSetRef(adSet, index) {
  return adSet?.id ?? index;
}

/** Replace the ad-set list, writing back into whichever shape the plan uses. */
export function replaceAdSets(planData, nextAdSets) {
  if (Array.isArray(planData?.ad_sets)) {
    return { ...planData, ad_sets: nextAdSets };
  }
  if (Array.isArray(planData?.campaigns?.[0]?.ad_sets)) {
    const campaigns = planData.campaigns.map((c, i) =>
      i === 0 ? { ...c, ad_sets: nextAdSets } : c
    );
    return { ...planData, campaigns };
  }
  if (Array.isArray(planData?.audience?.ad_sets)) {
    return { ...planData, audience: { ...planData.audience, ad_sets: nextAdSets } };
  }
  return planData;
}

/** Patch one ad set by index (immutable) — returns new plan_data. */
export function updateAdSetAt(planData, index, patch) {
  const adSets = getAdSets(planData);
  if (index < 0 || index >= adSets.length) return planData;
  const next = adSets.map((a, i) => (i === index ? { ...a, ...patch } : a));
  return replaceAdSets(planData, next);
}

/**
 * The conversion location for a single ad set: its own `conversion_location`,
 * else inferred from its optimization fields, else the plan-level default.
 * INSTANT_FORM (Meta in-ad form) | WEBSITE (lead event on a landing page).
 */
export function getAdSetDestination(planData, adSet) {
  if (adSet?.conversion_location === "WEBSITE") return "WEBSITE";
  if (adSet?.conversion_location === "INSTANT_FORM") return "INSTANT_FORM";
  const goal = adSet?.optimization_goal;
  if (goal === "LEAD_GENERATION" || goal === "QUALITY_LEAD") return "INSTANT_FORM";
  if (goal === "OFFSITE_CONVERSIONS") return "WEBSITE";
  const promoted = adSet?.promoted_object || {};
  if (promoted.pixel_id) return "WEBSITE";
  if (promoted.page_id) return "INSTANT_FORM";
  return getPlanLeadDestination(planData);
}

/** The Instant Form id for an ad set (its own, else the plan-level pin). */
export function getAdSetLeadFormId(planData, adSet) {
  return adSet?.lead_form_id ?? planData?.lead_form_id ?? null;
}

/** The website landing URL for an ad set (its own override, else null → caller falls back to the plan/product URL). */
export function getAdSetLandingUrl(adSet) {
  return adSet?.landing_url || null;
}

/** True when the plan runs more than one ad set (mixed destinations possible). */
export function hasMultipleAdSets(planData) {
  return getAdSets(planData).length > 1;
}

/**
 * True when an ad set reuses the shared creative pool instead of carrying its
 * own ads. A retention / retargeting set re-runs the prospecting creatives
 * against a warm audience, so it needs no dedicated cohort ads — at push it
 * inherits the pool, and it never blocks launch on "this set has no ads".
 */
export function adSetInheritsCreativePool(adSet) {
  return /retarget|retention|warm/.test(String(adSet?.role || "").toLowerCase());
}

/**
 * Which ad set a creative belongs to — its ordinal index into the plan's
 * ad_sets[]. Prefers the creative's own `ad_set_index` (clamped to a real
 * ad set). Older drafts predate that field, so it falls back by mapping the
 * creative's semantic `ad_set_role` ("cold" / "retargeting") onto the plan's
 * ad set roles ("prospecting" / "retention"): a retargeting-flavored creative
 * lands on a retention ad set when one exists, everything else on the first
 * (prospecting / consolidated) set. Lazy migration — no backfill.
 */
export function getCreativeAdSetIndex(creative, planData) {
  const adSets = getAdSets(planData);
  const count = adSets.length;
  if (Number.isInteger(creative?.ad_set_index)) {
    if (count === 0) return 0;
    return Math.min(Math.max(creative.ad_set_index, 0), count - 1);
  }
  if (count <= 1) return 0;
  const role = String(creative?.ad_set_role || "").toLowerCase();
  if (/retarget|retention|warm/.test(role)) {
    const i = adSets.findIndex((a) =>
      /retarget|retention|warm/.test(String(a?.role || "").toLowerCase()),
    );
    if (i !== -1) return i;
  }
  return 0;
}

/** Build the minimal update partial that replaces the ad-set list in-shape. */
export function adSetContainerPartial(planData, nextAdSets) {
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

