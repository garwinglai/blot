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
import { buildCreativeHistoryContext } from "@/services/analysis/creativeHistoryContext";
import { fetchCreativeLedger, formatCreativeLedger } from "@/services/analysis/creativeLedger";

/**
 * @param {Object} args
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.campaignId
 * @returns {Promise<{ campaignContext: string }>}
 */
export async function buildCampaignAnalystContext({ supabase, userId, campaignId }) {
  const [{ summary, ads }, healthContext, strategyLedger] = await Promise.all([
    fetchCampaignContext(campaignId, {}),
    buildCampaignContext(supabase, userId, campaignId),
    buildStrategyLedgerContext(supabase, userId, campaignId),
  ]);
  // What each of those live ads was TESTING (angle + hook) and what the idea cost.
  // Depends on the ad ids above, so it runs after — a second round-trip on a pinned
  // turn, worth it because without it a creative refresh re-proposes burned angles.
  const creativeHistory = await buildCreativeHistoryContext(
    supabase,
    userId,
    (ads || []).map((a) => ({
      id: a.id,
      name: a.name,
      status: a.status,
      // Live insights from the same fetch — the per-ad daily ledger holds campaign-grain
      // rows only, so the money has to come from here.
      spend_cents: a.insights?.spend || 0,
      conversions: a.insights?.conversions || 0,
      cost_per_result_cents: a.insights?.costPerResult || 0,
    })),
  );
  // The FULL build history, including creatives that were paused, deleted or never
  // pushed. The block above it only covers what Meta still returns. This path is
  // the pinned analyst chat; the panel gets the same block via
  // assembleCampaignContext, and a campaign must not have a shallower creative
  // memory depending on which door it was opened through.
  const ledger = await fetchCreativeLedger(supabase, userId, campaignId);
  const creativeLedger = ledger.length
    ? formatCreativeLedger(
        ledger,
        Object.fromEntries((ads || []).map((a) => [String(a.id), {
          spend_cents: a.insights?.spend || 0,
          conversions: a.insights?.conversions || 0,
          cost_per_result_cents: a.insights?.costPerResult || 0,
          status: a.status,
        }])),
      )
    : "";

  return {
    campaignContext:
      (summary || "") + (healthContext || "") + (strategyLedger || "")
      + (creativeLedger || "") + (creativeHistory || ""),
  };
}
