/**
 * Campaign-context builder for the unified Blot path. When a conversation is pinned to a campaign
 * (conversation.metadata.campaign_id), /api/chat/stream grounds runBlot on this breakdown-rich
 * summary + health context. runBlot supplies the analyst persona itself (the analyze-mode
 * discipline block), so there is no prompt wrapper here — just the data.
 */

import { fetchCampaignContext } from "@/services/meta";
import { buildCampaignContext } from "@/services/analysis/buildCampaignContext";

/**
 * @param {Object} args
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.campaignId
 * @returns {Promise<{ campaignContext: string }>}
 */
export async function buildCampaignAnalystContext({ supabase, userId, campaignId }) {
  const [{ summary }, healthContext] = await Promise.all([
    fetchCampaignContext(campaignId, {}),
    buildCampaignContext(supabase, userId, campaignId),
  ]);
  return { campaignContext: (summary || "") + (healthContext || "") };
}
