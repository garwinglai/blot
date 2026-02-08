/**
 * Run a single Meta action (used by execute route).
 * Drafts-only: create/duplicate always PAUSED; only push_campaign sets ACTIVE.
 */

import {
  createCampaign,
  asyncCopyCampaign,
  updateCampaign,
} from "@/services/meta";

/**
 * @param {string} action
 * @param {Object} payload
 * @param {{ token: string, defaultAdAccountId: string|null }} context
 * @returns {Promise<{ success: true, result: Object }>}
 * @throws Error with user-friendly message for validation; Meta errors propagate.
 */
export async function runAction(action, payload, { token, defaultAdAccountId }) {
  switch (action) {
    case "create_campaign": {
      const adAccountId = payload.adAccountId ?? defaultAdAccountId;
      if (!adAccountId) throw new Error("adAccountId is required for create_campaign");
      if (!payload.name || !payload.objective) throw new Error("name and objective are required for create_campaign");
      const result = await createCampaign(token, adAccountId, {
        name: payload.name,
        objective: payload.objective,
        status: "PAUSED",
        dailyBudget: payload.dailyBudget,
        lifetimeBudget: payload.lifetimeBudget,
        specialAdCategories: payload.specialAdCategories,
      });
      return { success: true, result: { campaignId: result.id } };
    }

    case "duplicate_campaign": {
      const sourceCampaignId = payload.sourceCampaignId;
      if (!sourceCampaignId) throw new Error("sourceCampaignId is required for duplicate_campaign");
      const adAccountId = payload.adAccountId ?? defaultAdAccountId;
      if (!adAccountId) throw new Error("adAccountId is required for duplicate_campaign (async deep copy)");
      // Async deep copy: supports up to 51 child objects (ad sets + ads)
      const result = await asyncCopyCampaign(token, adAccountId, sourceCampaignId, {
        statusOption: "PAUSED",
        renamePrefix: payload.renamePrefix,
        renameSuffix: payload.renameSuffix,
      });
      return {
        success: true,
        result: { campaignId: result.copiedCampaignId, adObjectIds: result.adObjectIds },
      };
    }

    case "update_campaign": {
      const campaignId = payload.campaignId;
      const updates = payload.updates;
      if (!campaignId) throw new Error("campaignId is required for update_campaign");
      if (!updates || typeof updates !== "object") throw new Error("updates object is required for update_campaign");
      const { status, ...rest } = updates;
      if (status === "ACTIVE") {
        throw new Error("Use push_campaign to turn a campaign live. update_campaign cannot set status to ACTIVE.");
      }
      const safeUpdates = { ...rest };
      if (status != null) safeUpdates.status = status;
      await updateCampaign(token, campaignId, safeUpdates);
      return { success: true, result: {} };
    }

    case "push_campaign": {
      const campaignId = payload.campaignId;
      if (!campaignId) throw new Error("campaignId is required for push_campaign");
      await updateCampaign(token, campaignId, { status: "ACTIVE" });
      return { success: true, result: {} };
    }

    default:
      throw new Error("Unhandled action");
  }
}
