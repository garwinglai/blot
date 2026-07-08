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
 * This mirrors push.js resolveOptimization, the authority on what Meta actually
 * requires at launch:
 *
 *   Sales              → OFFSITE_CONVERSIONS + pixel (push throws without one)
 *   Leads              → OFFSITE_CONVERSIONS + pixel (push throws without one)
 *   Traffic / Awareness / Engagement → no conversion event → no pixel
 *   App promotion      → application_id (app dataset, not a web pixel) → no pixel
 *
 * When instant-form leads ship (LEAD_GENERATION, on-Meta form, no pixel), push
 * and this rule update together from a shared objective→optimization mapping.
 *
 * promoted_object.pixel_id is kept as an extra positive signal: if a pixel is
 * already wired into the plan, a pixel is required regardless of objective.
 */

import { toMetaObjective } from "./objectiveMapping";
import { getPlanPixelId } from "@/lib/ads/plan/planAccessors";

// Objectives that optimize for an on-site conversion event. Mirrors the
// SALES/LEADS branches of push.js resolveOptimization, which require a pixel.
const CONVERSION_OBJECTIVES = new Set([
  "OUTCOME_SALES",
  "OUTCOME_LEADS",
]);

/**
 * @param {Object|null} planData - plan_data from campaign_plans
 * @returns {{ required: boolean, objective: string, reason: string }}
 */
export function planNeedsPixel(planData) {
  const objective = toMetaObjective(planData?.objective || planData?.campaign?.objective);

  const pinnedPixelId = getPlanPixelId(planData);

  const required = !!pinnedPixelId || CONVERSION_OBJECTIVES.has(objective);

  return {
    required,
    objective,
    reason: required
      ? "This campaign optimizes for a conversion event, so Meta needs a working pixel to track and learn from it."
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
