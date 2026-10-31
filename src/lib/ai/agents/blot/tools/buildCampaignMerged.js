/**
 * build_campaign: record the strategy and build the campaign from it, in one call (step 4 of the
 * one-agent simplification, 2026-10-31). The two always ran back to back; the step machine forced
 * the second after the first.
 *
 * ⚠️ IT CHECKS WHAT ONLY THE STEP MACHINE USED TO ENFORCE. The build itself needs only research and
 * chosen angles; the open questions, the page discount and the angles were held by the steps. With
 * Blot driving, the tool refuses until they are settled and says what to do, so a skipped question
 * costs one short step instead of a campaign built on a guess.
 */
import { mergeTool } from "./mergeTool";
import { createProposeStrategyTool } from "@/lib/ai/agents/blot/simple/proposeStrategy";
import { createBuildCampaignTool } from "@/lib/ai/agents/blot/simple/buildCampaign";
import { readResearch, hasOpenGaps } from "@/lib/ads/campaignFlow/research/researchRecord";
import { splitAskedGaps } from "@/lib/ads/campaignFlow/research/gaps";
import { readOfferRecord, offerSettled } from "@/lib/ads/campaignFlow/offer/offerRecord";
import { findPageDiscount } from "@/lib/ads/campaignFlow/offer/pageDiscount";
import { readConceptsRecord, conceptsSettled } from "@/lib/ads/campaignFlow/concepts/conceptsRecord";
import { readOwnAdsRecord } from "@/lib/ads/campaignFlow/ownAds/ownAdsRecord";
import { creativePlan } from "@/lib/ads/campaignFlow/ownAds/creativePlan";

/** What still stands between this conversation and a build, each with its fix. Pure. */
export function buildBlockers(conversation, productId) {
  const research = readResearch(conversation, { productId });
  if (!research) return ["No research yet: save the budget and goal with campaign_setup first."];
  const out = [];
  if (hasOpenGaps(research)) out.push(`Open questions only the owner can answer: ${splitAskedGaps(research.gaps).asked.map((g) => g.label).join(", ")}. Ask them, or record continue_without if they said go on.`);
  if (findPageDiscount(research) && !offerSettled(readOfferRecord(conversation, { productId }))) out.push("Their page shows a discount. Ask once whether to use it, then record the offer (or none).");
  const plan = creativePlan({ ownAds: readOwnAdsRecord(conversation, { productId }), research });
  const ownCover = plan && !plan.gap && !plan.open && plan.own > 0;
  if (!conceptsSettled(readConceptsRecord(conversation, { productId })) && !ownCover) out.push("No angles are chosen. Agree them with the owner (or pick, if they told you to) and record them with campaign_setup action angles.");
  return out;
}

export function createBuildCampaignMergedTool(ctx = {}) {
  const strategy = createProposeStrategyTool(ctx);
  const build = createBuildCampaignTool(ctx);
  const productId = ctx.mentionScope?.activeProductId || ctx.campaignSetup?.productId || null;
  const blocked = () => buildBlockers(ctx.conversation, productId);
  // The campaign panel shows its building row from this event (useChatOrchestration), and runBlot
  // appends the tradeoffs once a build ran (ctx.builtCampaign), as the step machine did.
  const runBuild = async (options, recorded = null) => {
    try { ctx.emitSSE?.({ type: "plan_pending", product: ctx.campaignSetup?.productTitle || null }); } catch { /* stream closed */ }
    const built = JSON.parse(await build.execute({}, options));
    if (built?.plan_id) ctx.builtCampaign = true;
    return JSON.stringify(recorded ? { ...built, strategy: recorded } : built);
  };
  const plan = {
    inputSchema: strategy.inputSchema,
    execute: async (input, options) => {
      const stop = blocked();
      if (stop.length) return JSON.stringify({ recorded: false, fix_these: stop });
      const recorded = JSON.parse(await strategy.execute(input, options));
      if (recorded?.recorded === false) return JSON.stringify(recorded);
      return runBuild(options, recorded);
    },
  };
  return mergeTool({
    description:
      "Build the campaign once everything it needs is settled. "
      + `plan: ${strategy.description} When it is recorded, the campaign is built in the same call. `
      + "Writing it: the ads are [CONCEPTS], one each in order. Ads with drafted copy carry it over and need no entry unless you replace a line it sent back; write copy only for their own ads and their own ideas (ids starting with o, also in owner_ideas), within 125 characters of primary text, 40 of headline and 27 of description, with only numbers this business has. "
      + "What the owner said in this chat outranks a record or a page. Design the rest the way a strong media buyer would: what this budget can learn, what the test has to answer and what judges it. "
      + "Every text field is read by the owner on the campaign page, so write short concrete sentences, and make fix_before_launch and still_open specific. If it returns fix_these, fix them and call again. "
      + "It returns what the budget is expected to buy and the goal: say both with where each came from, never a different cost. "
      + "After it builds: the tradeoffs print under your reply, so lead with the one that most changes what they would do. When the result has auto_agent, say you set up their monitoring, quote its arrives phrase word for word, say it begins once the campaign is live, and never that it is watching already. Say how long the pictures take only as the result reports it. "
      + "build: build from the strategy already recorded (after a build that stopped). "
      + "It refuses, saying what to settle, while research, the owner's open questions, a discount on their page or the angles are still open.",
    actions: {
      plan: { tool: plan },
      build: { tool: { inputSchema: build.inputSchema, execute: (_input, options) => runBuild(options) } },
    },
  });
}
