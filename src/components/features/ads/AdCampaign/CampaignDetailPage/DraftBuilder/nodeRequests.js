import { broadcastPlanAdsUpdate } from "@/hooks/cohort/planAdsBroadcast";
import { buildAdSetNameUpdate } from "@/lib/ads/plan/adSetEditTransforms";

/**
 * The writes behind the tree's edit dialog. Each is the route the pages already used,
 * and each fans its response out through broadcastPlanAdsUpdate, so the tree, the
 * open pane and the chat's ledger card all move together.
 */

// The routes answer with codes. The owner gets a sentence, never the code.
const MESSAGES = {
  last_ad_set: "A campaign needs at least one ad set, so the last one stays.",
  plan_already_pushed: "This campaign is already on Meta, so it can't be changed here.",
  ad_set_not_found: "That ad set is already gone. Reload to see the latest.",
  ad_not_found: "That ad is already gone. Reload to see the latest.",
  plan_not_found: "This draft couldn't be found. Reload and try again.",
};

async function send(url, method, body, fallback) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(MESSAGES[data?.error] || fallback);
  return data;
}

export async function renameAdSet(planId, planData, index, override) {
  const data = await send(`/api/plans/${planId}`, "PATCH", {
    plan_data: buildAdSetNameUpdate(planData, index, override || ""),
  }, "Couldn't rename the ad set. Try again.");
  broadcastPlanAdsUpdate(planId, { plan: data.plan, edit_ledger: data.edit_ledger });
}

export async function renameAd(planId, adIndex, override) {
  const data = await send(`/api/cohort-drafts/${planId}/rows/${adIndex}`, "PATCH", {
    row_key: "name_override",
    value: override,
  }, "Couldn't rename the ad. Try again.");
  broadcastPlanAdsUpdate(planId, { draft: data.draft });
}

export async function moveAd(planId, adIndex, adSetIndex) {
  const data = await send(`/api/plans/${planId}/ads`, "PATCH", {
    ad_index: adIndex,
    ad_set_index: adSetIndex,
  }, "Couldn't move the ad. Try again.");
  broadcastPlanAdsUpdate(planId, { draft: data.draft });
}

export async function deleteNode(planId, target) {
  const isSet = target.kind === "adset";
  const data = await send(
    `/api/plans/${planId}/${isSet ? "ad-sets" : "ads"}`,
    "DELETE",
    isSet ? { ad_set_index: target.index } : { ad_index: target.adIndex },
    `Couldn't delete the ${isSet ? "ad set" : "ad"}. Try again.`,
  );
  broadcastPlanAdsUpdate(planId, data);
}
