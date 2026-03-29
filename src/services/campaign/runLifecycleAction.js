/**
 * Lifecycle action dispatcher.
 * Maps action types to existing Meta API write services.
 * Returns { success, meta_response } or throws with user-friendly error.
 */

import { updateAd, copyAd } from "@/services/meta/ads/write";
import { updateAdSet } from "@/services/meta/adsets/write";
import { updateCampaign } from "@/services/meta/campaigns/write";

export async function runLifecycleAction(action, accessToken) {
  const { action_type, entity_id, proposed_value } = action;

  switch (action_type) {
    case "kill_ad": {
      const res = await updateAd(accessToken, entity_id, { status: "PAUSED" });
      return { success: true, meta_response: res };
    }
    case "kill_adset": {
      const res = await updateAdSet(accessToken, entity_id, { status: "PAUSED" });
      return { success: true, meta_response: res };
    }
    case "scale_budget":
    case "reduce_budget": {
      const campaignId = action.campaign_id;
      const budget = proposed_value?.budget || proposed_value?.daily_budget;
      if (!budget) throw new Error("No budget value in proposed_value");
      const res = await updateCampaign(accessToken, campaignId, { dailyBudget: String(budget) });
      return { success: true, meta_response: res };
    }
    case "promote_winner": {
      const targetAdSetId = proposed_value?.target_adset_id;
      if (!targetAdSetId) throw new Error("No target_adset_id in proposed_value for promote_winner");
      const res = await copyAd(accessToken, entity_id, { adsetId: targetAdSetId });
      return { success: true, meta_response: res };
    }
    case "refresh_creative": {
      // Doesn't call Meta API. Returns a creative brief for the creative pipeline.
      return { success: true, meta_response: null, creative_brief: proposed_value };
    }
    default:
      throw new Error(`Unknown action type: ${action_type}`);
  }
}
