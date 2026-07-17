/**
 * Campaign-context builder for the unified Blot path. When a conversation is pinned to a campaign
 * (conversation.metadata.campaign_id), /api/chat/stream grounds runBlot on the FULL post-launch
 * picture so it can reason over all context, not a slice. Three complementary sources:
 *   - fetchCampaignContext    — live Meta STRUCTURE (ad sets + settings + ads) + breakdowns
 *   - buildCampaignContext    — health verdict + the advisory ledger (open + resolved)
 *   - buildStrategyLedgerContext — the PLAN it launched on + the decision log (ongoing changes)
 *                                  + checkpoints + product learnings
 * Pinning only scopes WHICH campaign the turn is about; the context is always full. runBlot supplies
 * the analyst persona itself (the analyze-mode discipline block), so there's no prompt wrapper here.
 */

import { fetchCampaignContext } from "@/services/meta";
import { buildCampaignContext, buildStrategyLedgerContext } from "@/services/analysis/buildCampaignContext";

/**
 * @param {Object} args
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.campaignId
 * @returns {Promise<{ campaignContext: string }>}
 */
export async function buildCampaignAnalystContext({ supabase, userId, campaignId }) {
  const [{ summary }, healthContext, strategyLedger] = await Promise.all([
    fetchCampaignContext(campaignId, {}),
    buildCampaignContext(supabase, userId, campaignId),
    buildStrategyLedgerContext(supabase, userId, campaignId),
  ]);
  return { campaignContext: (summary || "") + (healthContext || "") + (strategyLedger || "") };
}
