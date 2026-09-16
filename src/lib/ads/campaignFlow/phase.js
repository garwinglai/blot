/**
 * Where a campaign conversation stands, read from what is saved on it.
 *
 * The steps an owner walks: say what they want (intake), fill in the product's details
 * (product), choose where a lead campaign's leads go (destination), answer what research
 * found missing (gaps), agree a strategy, then agree the creatives it still needs. Each
 * step closes on a saved artifact, never on a guess about the latest message, so a
 * misread word can't skip a step or reopen one. Pure.
 */
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { hasOpenGaps, destinationOpen } from "./research/researchRecord";
import { productCheckOpen } from "./research/productCheck";
import { currentStrategy, isAgreed } from "./strategy/strategyRecord";

export const PHASES = Object.freeze({
  CREATIVE: "creative",
  INTAKE: "intake",
  PRODUCT: "product",
  DESTINATION: "destination",
  GAPS: "gaps",
  STRATEGY: "strategy",
  CREATIVES: "creatives",
  BUILD: "build",
  REVIEW: "review",
  MANAGING: "managing",
});

/** The steps Blot walks while building a campaign, as opposed to reviewing or managing one. */
const FLOW = new Set([PHASES.INTAKE, PHASES.PRODUCT, PHASES.DESTINATION, PHASES.GAPS, PHASES.STRATEGY, PHASES.CREATIVES, PHASES.BUILD]);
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

/**
 * The words on the button that agrees the strategy, naming what agreeing starts. A tap
 * sends these words, so they are also how the tap is recognised.
 */
export function agreeButtonLabel(strategyRecord) {
  return adsNeedingCreative(strategyRecord).length ? "Approve and draft the ad images" : "Approve and build the campaign";
}

export function resolveCampaignPhase({
  hasCampaignContext = false, activePlanId = null, activeProductId = null, campaignIntent = false,
  productCheck = null, research = null, strategy = null, scenes = [],
} = {}) {
  if (hasCampaignContext) return PHASES.MANAGING;
  if (activePlanId) return PHASES.REVIEW;
  if (!campaignIntent) return activeProductId ? PHASES.CREATIVE : null;
  if (!activeProductId) return PHASES.INTAKE;
  if (!research) return productCheckOpen(productCheck) ? PHASES.PRODUCT : PHASES.INTAKE;
  if (destinationOpen(research)) return PHASES.DESTINATION;
  if (hasOpenGaps(research)) return PHASES.GAPS;
  if (!isAgreed(strategy)) return PHASES.STRATEGY;
  const approved = new Set((scenes || []).filter((s) => s?.approved_at).map((s) => s.ad_index));
  return adsNeedingCreative(strategy).every((i) => approved.has(i)) ? PHASES.BUILD : PHASES.CREATIVES;
}

/** What Blot is doing while it reasons in each step. Tool labels take over while a tool runs. */
const STATUS = {
  [PHASES.CREATIVE]: "Working out your picture...",
  [PHASES.INTAKE]: "Working out what to ask...",
  [PHASES.PRODUCT]: "Going over your product details...",
  [PHASES.DESTINATION]: "Working out where leads should go...",
  [PHASES.GAPS]: "Going over what's missing...",
  [PHASES.STRATEGY]: "Working through your strategy...",
  [PHASES.CREATIVES]: "Working out your creatives...",
  [PHASES.BUILD]: "Getting your build ready...",
  [PHASES.REVIEW]: "Going over your plan...",
};

/**
 * The one turn that runs for minutes, after several that answered in seconds. The wait
 * is named in the status itself, so nobody sits watching a spinner wondering whether it
 * hung: the ads, the numbers and the whole argument are written in this turn.
 */
const WRITING_STRATEGY = "Working out your strategy, normally takes 2-3 minutes...";

/**
 * How hard a turn reasons, and on which model.
 *
 * The strategy is the step the whole campaign is argued on, so it runs on the strongest
 * model whatever the composer is set to: the first proposal, and the answers and
 * revisions after it, which are where the owner decides whether the plan holds up. It
 * runs at the middle effort: the numbers are already computed, research may have run
 * earlier in the same request, and the request has five minutes.
 */
export function phaseSettings(phase, { strategy = null } = {}) {
  const writesStrategy = phase === PHASES.STRATEGY && !currentStrategy(strategy);
  if (phase === PHASES.STRATEGY) {
    return { effortTier: EFFORT_TIERS.MID, forcedModel: "claude-opus", restingStatus: writesStrategy ? WRITING_STRATEGY : STATUS[phase], writesStrategy };
  }
  const effortTier = phase === PHASES.INTAKE || phase === PHASES.PRODUCT || phase === PHASES.MANAGING || !phase ? EFFORT_TIERS.BASE : EFFORT_TIERS.MID;
  return { effortTier, forcedModel: null, restingStatus: STATUS[phase] || null, writesStrategy };
}
