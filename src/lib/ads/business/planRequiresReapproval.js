/**
 * Detects whether a chat-driven plan_data edit changes a field the user has
 * already approved on screen. If yes, the wizard resets to draft and the user
 * must walk through Plan → Creatives → Launch again.
 *
 * Mirrors checkVersionBump in planAudit.js but with a stricter pre-launch bar:
 * any budget change invalidates, not just >20%, because the user hasn't seen
 * the new numbers yet.
 */

import { getPlanProduct, getPlanProductName } from "@/lib/ads/plan/planAccessors";
import { planRevenuePerOrderCents } from "@/lib/ads/business/planRevenue";
import { getAdSetsFromPlan, getAdSetAudienceRole } from "@/lib/ads/draft/getCampaignsFromPlan";

export function planRequiresReapproval(oldPlanData, newPlanData) {
  if (!oldPlanData || !newPlanData) return { requires: false, trigger: null };

  if (oldPlanData.objective !== newPlanData.objective) {
    return { requires: true, trigger: "objective_changed" };
  }

  if (oldPlanData.optimization_event !== newPlanData.optimization_event) {
    return { requires: true, trigger: "optimization_event_changed" };
  }

  if (oldPlanData.budget_cents !== newPlanData.budget_cents) {
    return { requires: true, trigger: "budget_changed" };
  }

  if (oldPlanData.budget_period !== newPlanData.budget_period) {
    return { requires: true, trigger: "budget_period_changed" };
  }

  const oldDuration = oldPlanData.schedule?.duration_days;
  const newDuration = newPlanData.schedule?.duration_days;
  if (oldDuration !== newDuration) {
    return { requires: true, trigger: "duration_changed" };
  }

  if (oldPlanData.audience?.type !== newPlanData.audience?.type) {
    return { requires: true, trigger: "audience_type_changed" };
  }

  if (oldPlanData.margin_percent !== newPlanData.margin_percent) {
    return { requires: true, trigger: "margin_changed" };
  }
  // The break-even base (per-order revenue) changing forces reapproval — a
  // cosmetic true-basket-AOV edit does not, since break-even doesn't read it.
  if (planRevenuePerOrderCents(oldPlanData) !== planRevenuePerOrderCents(newPlanData)) {
    return { requires: true, trigger: "revenue_per_order_changed" };
  }

  // Compare product identity by id (scalar), falling back to name — never by
  // object reference, since product_focus is a structured object.
  const oldProduct = getPlanProduct(oldPlanData)?.product_id ?? getPlanProductName(oldPlanData) ?? oldPlanData.product_id ?? null;
  const newProduct = getPlanProduct(newPlanData)?.product_id ?? getPlanProductName(newPlanData) ?? newPlanData.product_id ?? null;
  if (oldProduct !== newProduct) {
    return { requires: true, trigger: "product_changed" };
  }

  const adSetTrigger = compareAdSets(getAdSetsFromPlan(oldPlanData), getAdSetsFromPlan(newPlanData));
  if (adSetTrigger) return { requires: true, trigger: adSetTrigger };

  return { requires: false, trigger: null };
}

function compareAdSets(oldArr, newArr) {
  if (oldArr.length !== newArr.length) return "ad_set_count_changed";
  for (let i = 0; i < oldArr.length; i++) {
    // Compare audience through the canonical accessor — collapses the old
    // role / audience_role / audience_type triple-check into one comparison
    // that's stable across producer shapes.
    if (getAdSetAudienceRole(oldArr[i]) !== getAdSetAudienceRole(newArr[i])) {
      return "ad_set_audience_changed";
    }
  }
  return null;
}
