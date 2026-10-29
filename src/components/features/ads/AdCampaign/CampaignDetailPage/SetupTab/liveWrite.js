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

export async function liveWrite({ actionType, entityType, entityId, params = {}, onStage = null }) {
  const res = await fetch("/api/campaign-actions/execute", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action_type: actionType,
      entity_type: entityType,
      entity_id: entityId,
      params,
      // Ask for each step as it happens when someone is showing them (LIVE_AD_EDIT_STEPS).
      ...(onStage ? { stream: true } : {}),
    }),
  });
  const { ok, data } = onStage && res.body && (res.headers.get("Content-Type") || "").includes("text/event-stream")
    ? await readActionStream(res.body, onStage)
    : { ok: res.ok, data: await res.json().catch(() => ({})) };
  if (!ok || data.success === false) throw new Error(data.error || "Meta rejected the change.");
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

/** An ad's name or one line of its copy. `onStage` gets each Meta step as it happens. */
export const editAd = (entityId, params, { onStage = null } = {}) =>
  liveWrite({ actionType: "edit_ad", entityType: "ad", entityId, params, onStage });

/**
 * Read the execute route's step stream to its result: each `stage` event goes to onStage, and
 * the `result` event carries what the plain JSON response would have.
 */
async function readActionStream(body, onStage) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let out = { ok: false, data: { error: "The connection closed before Meta answered." } };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf("\n\n")) !== -1) {
      const line = buffer.slice(0, nl).split("\n").find((l) => l.startsWith("data:"));
      buffer = buffer.slice(nl + 2);
      if (!line) continue;
      let evt;
      try { evt = JSON.parse(line.slice(5).trim()); } catch { continue; }
      if (evt.type === "stage") onStage(evt);
      else if (evt.type === "result") out = { ok: evt.ok, data: evt.data || {} };
    }
  }
  return out;
}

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
