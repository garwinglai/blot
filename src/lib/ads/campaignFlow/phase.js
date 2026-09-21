/**
 * Where a campaign conversation stands, read from what is saved on it.
 *
 * The steps an owner walks: say what they want (intake), fill in the product's details
 * (product), answer the few things only they know (gaps), agree the ads themselves
 * (angles), and then Blot builds. Each step closes on a saved artifact, never on a guess
 * about the latest message, so a misread word can't skip a step or reopen one. Pure.
 *
 * ⚠️ THE BUILD IS ONE SHOT, AND THE STEPS BEFORE IT ARE THE ONLY QUESTIONS. Owner call
 * 2026-09-18: asking for a campaign should produce a draft, not a questionnaire. Three
 * steps went: where a lead campaign's leads go (derived now — a product with a website
 * link sends people there, one without uses an Instant Form), the strategy blueprint put
 * up for approval (the campaign page shows the same thing, better), and the image prompts
 * put up for approval (generation art-directs each ad itself; see generateOneCreative).
 * What replaces them is the handoff Blot writes once the draft exists: what it found,
 * what it assumed, what still needs fixing.
 *
 * ⚠️ ONE APPROVAL SURVIVED, AND IT IS THE CREATIVE ONE (owner call 2026-09-18). The ads —
 * angles, hooks, copy, and which picture each runs — are worked out WITH the owner before
 * anything is planned, because that is the half only they can judge. The media plan is
 * then built around ads that are already settled. What was removed was approving the
 * MEDIA PLAN and approving image prompts; approving the ads is the point.
 */
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { BUILD_ESTIMATE_PHRASE } from "./buildEstimate";
import { hasOpenGaps } from "./research/researchRecord";
import { productCheckOpen } from "./research/productCheck";
import { currentStrategy } from "./strategy/strategyRecord";
import { anglesAgreed, currentAngles } from "./angles/anglesRecord";

export const PHASES = Object.freeze({
  CREATIVE: "creative",
  INTAKE: "intake",
  PRODUCT: "product",
  GAPS: "gaps",
  ANGLES: "angles",
  BUILD: "build",
  REVIEW: "review",
  MANAGING: "managing",
});

/** The steps Blot walks while building a campaign, as opposed to reviewing or managing one. */
const FLOW = new Set([PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.ANGLES, PHASES.BUILD]);
export const inCampaignFlow = (phase) => FLOW.has(phase);

/**
 * Has anyone asked for a campaign? Artifacts only: an @-mention points at a product,
 * it doesn't ask for a campaign, and the classifier's label is a guess.
 */
export function hasCampaignIntent({ conversation = null, activePlanId = null, hasCampaignContext = false, research = null, strategy = null, angles = null, scenes = [] } = {}) {
  if (activePlanId || hasCampaignContext || research || strategy || angles || scenes?.length) return true;
  const buildMethod = conversation?.metadata?.build_method;
  return Boolean(buildMethod?.asked_at || buildMethod?.choice);
}

/** Ads in the strategy that need a picture made, by 0-based ad_index. */
export function adsNeedingCreative(strategyRecord) {
  const ads = currentStrategy(strategyRecord)?.strategy?.ads || [];
  return ads.map((ad, i) => (ad.creative_source === "owner_asset" ? null : i)).filter((i) => i !== null);
}

export function resolveCampaignPhase({
  hasCampaignContext = false, activePlanId = null, activeProductId = null, campaignIntent = false,
  productCheck = null, research = null, angles = null,
} = {}) {
  if (hasCampaignContext) return PHASES.MANAGING;
  if (activePlanId) return PHASES.REVIEW;
  if (!campaignIntent) return activeProductId ? PHASES.CREATIVE : null;
  if (!activeProductId) return PHASES.INTAKE;
  if (!research) return productCheckOpen(productCheck) ? PHASES.PRODUCT : PHASES.INTAKE;
  if (hasOpenGaps(research)) return PHASES.GAPS;
  // A revision after their go reopens this: they agreed ads that have since been rewritten.
  if (!anglesAgreed(angles)) return PHASES.ANGLES;
  return PHASES.BUILD;
}

/** What Blot is doing while it reasons in each step. Tool labels take over while a tool runs. */
const STATUS = {
  [PHASES.CREATIVE]: "Working out your picture...",
  [PHASES.INTAKE]: "Working out what to ask...",
  [PHASES.PRODUCT]: "Going over your product details...",
  [PHASES.GAPS]: "Going over what's missing...",
  [PHASES.ANGLES]: "Working out the ads...",
  [PHASES.REVIEW]: "Going over your plan...",
};

/**
 * The one turn that runs for minutes, after two or three that answered in seconds. The
 * wait is named in the status itself, so nobody sits watching a spinner wondering
 * whether it hung: the whole argument, the plan and the ads are written in this turn.
 *
 * Two versions, because the turn can be resumed. A turn that times out after
 * propose_strategy recorded leaves the strategy on file, and the next one only has the
 * draft left to build — promising another three minutes for that would be a lie.
 */
const BUILDING = `Working out your strategy and building the draft, ${BUILD_ESTIMATE_PHRASE}...`;
const BUILDING_RESUMED = "Building your campaign draft...";

/** Writing a set of ads from scratch is the other turn that runs longer than a beat. */
const WRITING_ADS = "Writing your ads, normally takes about a minute...";

/**
 * How hard a turn reasons, and on which model.
 *
 * The build is the step the whole campaign is argued on, so it runs on the strongest
 * model whatever the composer is set to. It runs at the middle effort: the numbers are
 * already computed, research may have run earlier in the same request, and the request
 * has five minutes.
 */
export function phaseSettings(phase, { strategy = null, angles = null } = {}) {
  /**
   * The ads run on the strongest model too. They are the half of the campaign the owner
   * actually judges, and a weaker model writing the copy is the whole product being worse
   * to save a fraction of one turn. Writing the first set is the long part; answering a
   * question about it or changing one ad comes back quickly and promises no minutes.
   */
  if (phase === PHASES.ANGLES) {
    const written = Boolean(currentAngles(angles));
    return {
      effortTier: EFFORT_TIERS.MID,
      forcedModel: "claude-opus",
      restingStatus: written ? STATUS[PHASES.ANGLES] : WRITING_ADS,
      writesStrategy: false,
      buildsCampaign: false,
    };
  }
  if (phase === PHASES.BUILD) {
    const resumed = Boolean(currentStrategy(strategy));
    return {
      effortTier: EFFORT_TIERS.MID,
      forcedModel: "claude-opus",
      restingStatus: resumed ? BUILDING_RESUMED : BUILDING,
      writesStrategy: !resumed,
      buildsCampaign: true,
    };
  }
  const effortTier = phase === PHASES.INTAKE || phase === PHASES.PRODUCT || phase === PHASES.MANAGING || !phase ? EFFORT_TIERS.BASE : EFFORT_TIERS.MID;
  return { effortTier, forcedModel: null, restingStatus: STATUS[phase] || null, writesStrategy: false, buildsCampaign: false };
}
