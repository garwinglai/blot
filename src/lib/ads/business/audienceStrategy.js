/**
 * audienceStrategy — Advantage+ audience architecture.
 *
 * Produces the raw targeting shape for a given ad set role (prospecting or
 * retention). Prospecting is a single ad set with Advantage+ Audience, signals,
 * and exclusions. The plan layer owns structural decisions, and
 * computeAdSetCount decides how many ad sets exist.
 *
 * buildAudienceArchitecture() delegates to the shared helpers in
 * src/lib/ads/plan/helpers/buildTargeting.js.
 */

import {
  buildProspectingTargeting,
  buildRetentionTargeting,
} from "@/lib/ads/plan/helpers/buildTargeting";

/**
 * Build audience targeting for a single ad set based on its role.
 * Pure function — does not decide ad set COUNT (that's computeAdSetCount);
 * it only produces targeting GIVEN the role.
 *
 * @param {Object} params
 * @param {"prospecting"|"retention"} params.adSetRole
 * @param {Object|null} params.customerListAudiences — audience IDs + metadata
 * @param {Object} params.geo — Intake geo
 * @returns {Object} targeting fragment (geo + custom_audiences + excluded)
 */
export function buildAudienceArchitecture({ adSetRole, customerListAudiences, geo, pixelId = null }) {
  if (adSetRole === "retention") {
    // pixelId is the fallback audience: the people who visited, when nobody uploaded a
    // customer list. See buildRetentionTargeting.
    return buildRetentionTargeting({ geo, audiences: customerListAudiences, pixelId });
  }
  return buildProspectingTargeting({ geo, audiences: customerListAudiences });
}
