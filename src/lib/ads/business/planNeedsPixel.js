/**
 * planNeedsPixel — does this plan require a web pixel to launch?
 *
 * Single source of truth, shared by the push gate (preLaunchChecks) and the
 * upfront launch-checks panel. The answer is driven by the campaign OBJECTIVE,
 * not a per-ad-set field — because the per-ad-set optimization_goal only exists
 * on one of the two ad-set shapes a plan can hold (the buildSalesPlan shape
 * carries it; the canonical campaigns[] / AdSetSchema shape does not), so
 * scanning it silently under-reports for campaigns[]-shaped plans.
 *
 * This mirrors resolveOptimization (lib/ads/plan/resolveOptimization.js), the
 * authority on what Meta actually requires at launch:
 *
 *   Sales                → OFFSITE_CONVERSIONS + pixel (push throws without one)
 *   Leads → Website      → OFFSITE_CONVERSIONS + pixel (push throws without one)
 *   Leads → Instant Form → LEAD_GENERATION, on-Meta form, NO pixel
 *   Traffic / Awareness / Engagement → no conversion event → no pixel
 *   App promotion        → application_id (app dataset, not a web pixel) → no pixel
 *
 * promoted_object.pixel_id is kept as an extra positive signal: if a pixel is
 * already wired into the plan, a pixel is required regardless of objective.
 */

import { toMetaObjective } from "./objectiveMapping";
import { getPlanPixelId, getPlanLeadDestination } from "@/lib/ads/plan/planAccessors";
import { getAdSets, getAdSetDestination } from "@/lib/ads/plan/adSetAccessors";

/**
 * @param {Object|null} planData - plan_data from campaign_plans
 * @returns {{ required: boolean, objective: string, reason: string }}
 */
export function planNeedsPixel(planData) {
  const objective = toMetaObjective(planData?.objective || planData?.campaign?.objective);

  const pinnedPixelId = getPlanPixelId(planData);

  // Sales always optimizes for an on-site conversion. Leads needs a pixel only
  // on the WEBSITE path. Destination is per-ad-set, so a pixel is required
  // when the plan default is WEBSITE OR any single ad set runs website leads (a
  // mixed campaign — one form ad set, one website ad set). Instant-form ad sets
  // capture the lead inside Meta (LEAD_GENERATION), so they need no pixel.
  // Mirrors resolveAdSetOptimization, the launch-time authority.
  const isWebsiteLeads =
    objective === "OUTCOME_LEADS" &&
    (getPlanLeadDestination(planData) === "WEBSITE" ||
      getAdSets(planData).some((a) => getAdSetDestination(planData, a) === "WEBSITE"));
  const required = !!pinnedPixelId || objective === "OUTCOME_SALES" || isWebsiteLeads;

  return {
    required,
    objective,
    reason: required
      ? "This campaign optimizes for a conversion event, so Meta needs a working pixel to track and learn from it."
      : objective === "OUTCOME_LEADS"
        ? "This campaign captures leads with a Meta Instant Form, so no website pixel is required."
        : `${objectiveLabel(objective)} campaigns don't track on-site conversions, so no pixel is required.`,
  };
}

function objectiveLabel(metaObjective) {
  switch (metaObjective) {
    case "OUTCOME_SALES": return "Sales";
    case "OUTCOME_LEADS": return "Lead";
    case "OUTCOME_TRAFFIC": return "Traffic";
    case "OUTCOME_AWARENESS": return "Awareness";
    case "OUTCOME_ENGAGEMENT": return "Engagement";
    case "OUTCOME_APP_PROMOTION": return "App promotion";
    default: return "These";
  }
}
