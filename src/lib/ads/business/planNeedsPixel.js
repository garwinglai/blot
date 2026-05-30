/**
 * planNeedsPixel — does this plan require a web pixel to launch?
 *
 * Single source of truth, shared by the push gate (preLaunchChecks) and the
 * upfront launch-checks panel. We don't hardcode an objective list — the
 * plan's own structure already encodes the answer:
 *
 *   - campaign.promoted_object.pixel_id is set  → a pixel event is being optimized
 *   - any ad_set.optimization_goal is a conversion goal → same
 *
 * This covers every case correctly:
 *   Sales              → promoted_object.pixel_id + PURCHASE → needs pixel
 *   Leads (website)    → optimization_goal OFFSITE_CONVERSIONS, pixel_id + LEAD → needs pixel
 *   Leads (instant form) → page_id only, LEAD_GENERATION → no pixel
 *   Traffic / Awareness / Engagement → no conversion event → no pixel
 *   App promotion      → application_id (app dataset, not a web pixel) → no pixel
 *
 * Legacy fallback: very old Sales plans generated before promoted_object was
 * persisted still need a pixel — so OUTCOME_SALES forces required:true even
 * when the structural signals are absent.
 */

import { toMetaObjective } from "./objectiveMapping";

const CONVERSION_OPTIMIZATION_GOALS = new Set([
  "OFFSITE_CONVERSIONS",
  "QUALITY_LEAD",
]);

/**
 * @param {Object|null} planData - plan_data from campaign_plans
 * @returns {{ required: boolean, objective: string, reason: string }}
 */
export function planNeedsPixel(planData) {
  const objective = toMetaObjective(planData?.objective || planData?.campaign?.objective);

  const promotedPixelId = planData?.campaign?.promoted_object?.pixel_id || null;
  const adSets = Array.isArray(planData?.ad_sets) ? planData.ad_sets : [];
  const hasConversionGoal = adSets.some((s) =>
    CONVERSION_OPTIMIZATION_GOALS.has(s?.optimization_goal),
  );

  // Sales always optimizes a conversion event, even on legacy plans that
  // predate promoted_object persistence.
  const isSales = objective === "OUTCOME_SALES";

  const required = !!promotedPixelId || hasConversionGoal || isSales;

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
