/**
 * Whether a conversation is building a campaign, and how hard a turn of it thinks.
 *
 * ⚠️ THE STEP MACHINE IS GONE (step 4 of the one-agent simplification, 2026-10-31). This file used to
 * resolve one of thirteen steps every turn and hand each its own model, effort, forced tool, assembled
 * message and brief. Blot now sets the campaign up in conversation with campaign_setup, and
 * build_campaign refuses until what a build needs is settled (tools/buildCampaignMerged.js), so the
 * order is judgment and the safety is code. What stays is the one fact everything else keys on.
 */
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";

/**
 * A campaign has been asked for in this conversation: read from what was saved (a plan, research,
 * a strategy, angles, the owner's own ads) or the build-method choice, never from the classifier.
 */
export function hasCampaignIntent({ conversation = null, activePlanId = null, hasCampaignContext = false, research = null, strategy = null, concepts = null, ownAds = null, scenes = [] } = {}) {
  if (activePlanId || hasCampaignContext || research || strategy || concepts || ownAds || scenes?.length) return true;
  const buildMethod = conversation?.metadata?.build_method;
  return Boolean(buildMethod?.asked_at || buildMethod?.choice);
}

/**
 * How a turn of a campaign being set up runs, by state, not by step. Pure.
 * ⚠️ THE BUILD IS WRITTEN ON OPUS, AS IT WAS. When everything a build needs is settled, this turn
 * likely writes the strategy, which the step machine always forced onto Opus; every other setup turn
 * is a conversation and runs on the chat model at high effort.
 */
export function campaignRun({ building = false, buildReady = false } = {}) {
  if (!building) return { effortTier: undefined, forcedModel: null, writesStrategy: false };
  return buildReady
    ? { effortTier: EFFORT_TIERS.MID, forcedModel: "claude-opus", writesStrategy: true }
    : { effortTier: EFFORT_TIERS.HIGH, forcedModel: null, writesStrategy: false };
}
