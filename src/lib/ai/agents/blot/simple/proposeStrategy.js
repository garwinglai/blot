/**
 * propose_strategy: record the campaign strategy and hand back its math.
 *
 * The one place a strategy is written. Blot proposes the whole thing, the server prices
 * it and checks every claim against the research, and only a strategy that passes is
 * saved as a new version for the owner's go. Revisions go through the same door, so the
 * math can never be stale under a change.
 */
import { tool } from "ai";
import { strategyInputSchema } from "@/lib/ads/campaignFlow/strategy/strategySchema";
import { recordStrategy } from "@/lib/ads/campaignFlow/strategy/recordStrategy";
import { recordCheckRejection } from "@/lib/ads/campaignFlow/checkRejections";

export function createProposeStrategyTool(ctx) {
  return tool({
    description:
      "Price and check the campaign strategy and keep it on file. Pass the whole strategy, including on a revision. "
      + "Returns the numbers (every figure you state comes from them) and the tradeoffs to tell the owner, or fix_these when "
      + "something doesn't hold up against the research. It is kept only when the result has recorded: true.",
    inputSchema: strategyInputSchema,
    execute: async (strategy) => {
      const productId = ctx.mentionScope?.activeProductId || null;
      if (!ctx.supabase || !ctx.userId || !productId) {
        return JSON.stringify({ recorded: false, fix_these: ["No product is in focus for this campaign."] });
      }
      try {
        const result = await recordStrategy({
          supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation,
          productId, strategy, industry: ctx.brandKit?.industry || null, currency: ctx.adCurrency || "USD", transcript: ctx.history || [],
        });
        if (result?.recorded === false && result.fix_these?.length) {
          await recordCheckRejection({ supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation, tool: "propose_strategy", errors: result.fix_these });
        }
        return JSON.stringify(result);
      } catch (err) {
        console.error("[proposeStrategy] failed:", err?.message || err);
        return JSON.stringify({ recorded: false, fix_these: ["Pricing the strategy failed. Call build_campaign with action plan again."] });
      }
    },
  });
}
