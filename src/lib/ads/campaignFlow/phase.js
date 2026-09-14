/**
 * Where a campaign conversation stands, read from what is saved on it.
 *
 * Four steps an owner walks: say what they want (intake), fill what research found
 * missing (gaps), agree a strategy, then agree the creatives it still needs. Each
 * step closes on a saved artifact, never on a guess about the latest message, so a
 * misread word can't skip a step or reopen one. Pure.
 */
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { hasOpenGaps } from "./research/researchRecord";
import { currentStrategy, isAgreed } from "./strategy/strategyRecord";

export const PHASES = Object.freeze({
  CREATIVE: "creative",
  INTAKE: "intake",
  GAPS: "gaps",
  STRATEGY: "strategy",
  CREATIVES: "creatives",
  BUILD: "build",
  REVIEW: "review",
  MANAGING: "managing",
});

/** The steps Blot walks while building a campaign, as opposed to reviewing or managing one. */
const FLOW = new Set([PHASES.INTAKE, PHASES.GAPS, PHASES.STRATEGY, PHASES.CREATIVES, PHASES.BUILD]);
export const inCampaignFlow = (phase) => FLOW.has(phase);

/**
 * Has anyone asked for a campaign? Artifacts only: an @-mention points at a product,
 * it doesn't ask for a campaign, and the classifier's label is a guess.
 */
export function hasCampaignIntent({ conversation = null, activePlanId = null, hasCampaignContext = false, research = null, strategy = null, scenes = [] } = {}) {
  if (activePlanId || hasCampaignContext || research || strategy || scenes?.length) return true;
  const buildMethod = conversation?.metadata?.build_method;
  return Boolean(buildMethod?.asked_at || buildMethod?.choice);
}

/** Ads in the agreed strategy that need a picture made, by 0-based ad_index. */
export function adsNeedingCreative(strategyRecord) {
  const ads = currentStrategy(strategyRecord)?.strategy?.ads || [];
  return ads.map((ad, i) => (ad.creative_source === "owner_asset" ? null : i)).filter((i) => i !== null);
}

export function resolveCampaignPhase({
  hasCampaignContext = false, activePlanId = null, activeProductId = null, campaignIntent = false,
  research = null, strategy = null, scenes = [],
} = {}) {
  if (hasCampaignContext) return PHASES.MANAGING;
  if (activePlanId) return PHASES.REVIEW;
  if (!campaignIntent) return activeProductId ? PHASES.CREATIVE : null;
  if (!activeProductId || !research) return PHASES.INTAKE;
  if (hasOpenGaps(research)) return PHASES.GAPS;
  if (!isAgreed(strategy)) return PHASES.STRATEGY;
  const approved = new Set((scenes || []).filter((s) => s?.approved_at).map((s) => s.ad_index));
  return adsNeedingCreative(strategy).every((i) => approved.has(i)) ? PHASES.BUILD : PHASES.CREATIVES;
}

const STATUS = {
  [PHASES.CREATIVE]: "Working out your picture...",
  [PHASES.GAPS]: "Going over what's missing...",
  [PHASES.CREATIVES]: "Working out your creatives...",
  [PHASES.BUILD]: "Building your campaign...",
  [PHASES.REVIEW]: "Going over your plan...",
};

/**
 * How hard a turn reasons, and on which model.
 *
 * The strategy is the turn the whole campaign is argued on, so the first proposal is
 * written by the strongest model whatever the composer is set to. It runs at the middle
 * effort: the numbers are already computed, research may have run earlier in the same
 * request, and the request has five minutes. Discussing or revising it afterwards is
 * judgment on a document that already exists, so it stays on the chat model.
 */
export function phaseSettings(phase, { strategy = null } = {}) {
  const writesStrategy = phase === PHASES.STRATEGY && !currentStrategy(strategy);
  if (writesStrategy) {
    return { effortTier: EFFORT_TIERS.MID, forcedModel: "claude-opus", restingStatus: "Writing your strategy...", writesStrategy };
  }
  const effortTier = phase === PHASES.INTAKE || phase === PHASES.MANAGING || !phase ? EFFORT_TIERS.BASE : EFFORT_TIERS.MID;
  const restingStatus = phase === PHASES.STRATEGY ? "Working through your strategy..." : STATUS[phase] || null;
  return { effortTier, forcedModel: null, restingStatus, writesStrategy };
}
