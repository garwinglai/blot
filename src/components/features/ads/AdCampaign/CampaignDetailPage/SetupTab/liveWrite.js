/**
 * Every Setup-tab save goes through here.
 *
 * ⚠️ ONE DOOR, AND IT IS THE SAME DOOR BLOT'S APPROVAL CARDS USE. /api/campaign-actions/execute
 * owns the ownership check, the Meta write, the read-back confirmation, the plan_data mirror
 * and the decision_log row. A second implementation for "the owner did it on the settings
 * page" would be a second place for all five to be wrong, and a budget changed HERE would
 * leave the app in a different state from one changed in CHAT.
 *
 * ⚠️ IT THROWS THE MESSAGE, because that is what the drawers and modals render. They hold
 * themselves open on a failure, so a rejected change stays on screen with the reason beside
 * the field rather than closing over a value that never landed.
 */

import { revalidateAfterAction } from "@/components/features/chat/CampaignActionApprovalCard/revalidateAfterAction";

export async function liveWrite({ actionType, entityType, entityId, params = {} }) {
  const res = await fetch("/api/campaign-actions/execute", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action_type: actionType,
      entity_type: entityType,
      entity_id: entityId,
      params,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.error || "Meta rejected the change.");
  // The same revalidation Blot's cards run, so the campaigns list, the panel header and this
  // pane all re-read from one place.
  await revalidateAfterAction({ campaignId: data?.campaign_id, entityId });
  return data;
}

/** A campaign settings change. */
export const editCampaign = (entityId, params) =>
  liveWrite({ actionType: "edit_campaign", entityType: "campaign", entityId, params });

/** An ad set settings change. */
export const editAdSet = (entityId, params) =>
  liveWrite({ actionType: "edit_adset", entityType: "adset", entityId, params });

/** An ad's name or one line of its copy. */
export const editAd = (entityId, params) =>
  liveWrite({ actionType: "edit_ad", entityType: "ad", entityId, params });

/**
 * A budget, on whichever level holds it.
 *
 * ⚠️ `scale` RATHER THAN `edit_campaign`, DELIBERATELY. Budget is the one lever with a real
 * history behind it: the executor appends to scaling_history, mirrors the amount into
 * plan_data so Blot's next read is not stale, and closes any matching recommendation card.
 * Routing a budget through the generic settings editor would quietly skip all three.
 */
export const setBudget = (entityType, entityId, { newCents, currentCents }) =>
  liveWrite({
    actionType: "scale",
    entityType,
    entityId,
    params: { new_budget_cents: newCents, current_budget_cents: currentCents },
  });
