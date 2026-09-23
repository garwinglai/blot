/**
 * One vocabulary for two targeting switches that exist in three spellings each.
 *
 * ⚠️ THIS FILE IS THE WHOLE RISK OF TARGETING DRIFT DETECTION. The plan and Meta
 * describe the same fact differently, and they disagree with each other more than once:
 *
 *   Advantage+ audience   plan v5   `advantage_audience: true`      (boolean, on the ad set)
 *                         plan v5b  `targeting.advantage_audience`  (boolean, nested)
 *                         plan v4   `targeting.targeting_automation.advantage_audience: 1`
 *                         Meta      `{ mode: "advantage_plus" }`
 *
 *   Placements            plan      `targeting.publisher_platforms` absent = automatic
 *                         Meta      `{ mode: "advantage_plus_automatic" }`
 *
 * Compare any two of those naively and Blot reports a change on every single run, on
 * the one surface whose entire worth is that it only speaks when something happened.
 * So everything is normalised to "advantage_plus" | "manual" | null before it is
 * compared, and null means the plan recorded nothing rather than meaning "manual".
 *
 * ⚠️ ONLY THE MODE, NOT THE LISTS. Which platforms and positions are selected is a
 * second, far noisier comparison (ordering, Meta adding positions of its own), and it
 * is not worth risking the credibility of the first.
 */

import { findPlanAdSet } from "./planBidStrategy";

export const ADVANTAGE = "advantage_plus";
export const MANUAL = "manual";

export function labelPlacementMode(mode) {
  if (mode === ADVANTAGE) return "Advantage+ (all placements)";
  if (mode === MANUAL) return "manually chosen placements";
  return "not set";
}

/**
 * Placements the plan asked for.
 *
 * ⚠️ AN AD SET WITH NO `publisher_platforms` IS ADVANTAGE+, NOT UNKNOWN. That is
 * exactly what push.js sends to mean automatic, so for a Blot-built ad set the absence
 * IS the recorded intent. Only a missing ad set gives null.
 */
export function planPlacementMode(planData, metaAdSetId) {
  const adSet = findPlanAdSet(planData, metaAdSetId);
  if (!adSet) return null;
  const platforms = adSet.targeting?.publisher_platforms;
  return Array.isArray(platforms) && platforms.length ? MANUAL : ADVANTAGE;
}

/**
 * Advantage+ audience the plan asked for, across all three spellings.
 *
 * ⚠️ NO DEFAULT WHEN IT IS ABSENT. Unlike placements there is no single value Blot
 * always pushes — the schema sets it on prospecting and clears it on retention — so a
 * plan that records nothing yields null and is never reported.
 */
export function planAudienceMode(planData, metaAdSetId) {
  const adSet = findPlanAdSet(planData, metaAdSetId);
  if (!adSet) return null;

  const candidates = [
    adSet.advantage_audience,
    adSet.targeting?.advantage_audience,
    adSet.targeting?.targeting_automation?.advantage_audience,
  ];
  for (const raw of candidates) {
    if (raw === true || raw === 1) return ADVANTAGE;
    if (raw === false || raw === 0) return MANUAL;
  }
  return null;
}

/** What Meta is running, from fetchFreshData's `placements` summary. */
export function livePlacementMode(placements) {
  const mode = placements?.mode;
  if (mode === "advantage_plus_automatic") return ADVANTAGE;
  if (mode === MANUAL) return MANUAL;
  return null;
}

/** What Meta is running, from fetchFreshData's `audience` summary. */
export function liveAudienceMode(audience) {
  const mode = audience?.mode;
  return mode === ADVANTAGE || mode === MANUAL ? mode : null;
}

/**
 * The age band, as one comparable string on both sides.
 *
 * ⚠️ ONE FORMATTER, TWO NORMALIZERS, AND THAT SHAPE IS THE WHOLE POINT. The plan stores
 * `age_min`/`age_max` while Meta reports `ageMin`/`ageMax`, and the drift ledger compares
 * strings. Two formatters that had to agree would eventually disagree by a space or a dash, and
 * the result of THAT is a change reported on every campaign, every morning, forever. Both sides
 * go through `formatAgeBand`.
 *
 * ⚠️ 18 TO 65 IS WHAT META MEANS BY "UNSET", so both sides default to it. Otherwise a plan that
 * simply never narrowed the age would read as having drifted the moment Meta answered with its
 * own defaults.
 */
const AGE_FLOOR = 18;
const AGE_CEILING = 65;

function formatAgeBand(min, max) {
  const lo = Number.isFinite(min) ? min : AGE_FLOOR;
  const hi = Number.isFinite(max) ? max : AGE_CEILING;
  return `${lo}-${hi}`;
}

/** The age band this plan asked for on one ad set, or null when the ad set is not in the plan. */
export function planAgeBand(planData, metaAdSetId) {
  const adSet = findPlanAdSet(planData, metaAdSetId);
  if (!adSet) return null;
  const t = adSet.targeting;
  if (!t) return null;
  return formatAgeBand(t.age_min, t.age_max);
}

/** What Meta is running, from fetchFreshData's `ageRange`. */
export function liveAgeBand(ageRange) {
  if (!ageRange) return null;
  return formatAgeBand(ageRange.min, ageRange.max);
}
