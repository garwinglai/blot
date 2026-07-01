/**
 * Single source of truth for "how many ads + angles is this plan testing?"
 *
 * Pure function. Works across v4 and v5 plan_data shapes — the test surface
 * has been creeping into 4+ summarisers that each rolled their own derivation
 * and got it wrong (ad_sets.length is the AUDIENCE-GROUP count, not the
 * total-ad-creative count — a 1 audience × 5 creatives plan is "1 ad" if
 * you read ad_sets.length).
 *
 * v4 plans are messy: the same number can live at `ad_set.ads_per_ad_set`,
 * `ad_set.creative_brief.ad_count`, or `creative_capacity.total_creatives`.
 * The cascade tries all of them in order so the helper returns a real number
 * across every plan shape we've shipped instead of falling through to 0 (which
 * caused downstream surfaces to fabricate phantom counts).
 *
 * Priority cascade for ad count:
 *   1. v5 native: plan_data.test_structure.ad_count
 *   2. v4 derived: sum of ad_set.ads_per_ad_set
 *   3. v4 alt: sum of ad_set.creative_brief.ad_count
 *   4. v4 fallback: plan_data.creative_capacity.total_creatives
 *   5. fallback: 0 (caller decides how to handle no-info case)
 *
 * Priority cascade for angle count:
 *   1. v5 native: plan_data.test_structure.angles_planned
 *   2. v4 derived: plan_data.creative_capacity.suggested_angles
 *   3. fallback: 0
 *
 * Priority cascade for ads-per-angle (recommended split):
 *   1. v5 native: plan_data.test_structure.ads_per_angle
 *   2. v4 derived: plan_data.creative_capacity.variants_per_angle
 *   3. derived: ceil(adCount / angleCount) when both known
 *   4. fallback: 0
 *
 * The PlanBriefV5's AudienceGroups component computes this correctly today
 * — this helper extracts the same derivation so chat surfaces stay in sync
 * with the editor without re-implementing.
 */

import { getAdSetsFromPlan } from "./getCampaignsFromPlan";

export function getAdAndAngleCounts(planData) {
  const data = planData || {};

  const v5AdCount = Number(data.test_structure?.ad_count) || 0;
  const adSets = getAdSetsFromPlan(data);
  const v4AdsPerSet = adSets.reduce((sum, s) => sum + (Number(s?.ads_per_ad_set) || 0), 0);
  const v4CreativeBrief = adSets.reduce((sum, s) => sum + (Number(s?.creative_brief?.ad_count) || 0), 0);
  const v4Capacity = Number(data.creative_capacity?.total_creatives) || 0;
  const adCount = v5AdCount || v4AdsPerSet || v4CreativeBrief || v4Capacity || 0;

  const v5Angles = data.test_structure?.angles_planned;
  const v4Angles = data.creative_capacity?.suggested_angles;
  const rawAngleCount = Number(v5Angles) || Number(v4Angles) || 0;

  // INVARIANT: you can't test more angles than you have ads — every angle needs
  // at least one ad. ad_count and angle_count are read from DIFFERENT stored
  // fields, fed upstream by two different calculators (computeAdsPerAdSet for
  // ads vs computeCreativeCapacity for angles) that can disagree. Without this
  // clamp the brief renders the impossible "4 angles, 3 ads". Clamp at this
  // single read SoT so no surface can show it, whatever the stored shape.
  const angleCount = adCount > 0 ? Math.min(rawAngleCount, adCount) : rawAngleCount;

  // Always DERIVE ads-per-angle from the totals we're showing, rather than
  // trusting a stored variants_per_angle that can disagree with ad_count /
  // angle_count (the "3 angles · 3 ads (~2 per angle)" contradiction — 3/3 = 1,
  // not 2). Falling back to the stored fields only when we can't derive (no
  // angle count) keeps a number for shapes that only carry the split.
  const v5AdsPerAngle = Number(data.test_structure?.ads_per_angle) || 0;
  const v4AdsPerAngle = Number(data.creative_capacity?.variants_per_angle) || 0;
  const derivedAdsPerAngle = adCount > 0 && angleCount > 0 ? Math.ceil(adCount / angleCount) : 0;
  const adsPerAngle = derivedAdsPerAngle || v5AdsPerAngle || v4AdsPerAngle || 0;

  return { adCount, angleCount, adsPerAngle };
}
