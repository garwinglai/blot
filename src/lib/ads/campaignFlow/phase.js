/**
 * Where a campaign conversation stands, read from what is saved on it.
 *
 * The steps an owner walks: say what they want (intake), fill in the product's details
 * (product), confirm a discount found on their page (offer, only when there is one), answer
 * the few things only they know (gaps), share any ads they already have (own_ads), settle a
 * count that does not match the budget (ad_count, only then), pick the angles to test
 * (angle_pick), say where each picture comes from (images, only when they want to) and
 * confirm the matchup (confirm_pictures, only when something is theirs), and then Blot
 * builds. Owner call 2026-09-29: the common path is budget, goal, product, one tap on the
 * images question, one tap on the picker, and the campaign is built. Each step closes on a saved artifact, never on a guess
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
 * ⚠️ THE CREATIVE CHOICES ARE THE OWNER'S, THE MEDIA PLAN IS BLOT'S. The angles, one
 * concept per ad, and where each picture comes from are chosen WITH the owner, because
 * that is the half only they can judge. Owner call 2026-09-28: three short picks, each
 * with a one-tap "go with Blot" answer, instead of approving finished ads, which cost a
 * full copy and art-direction pass per ad before the owner had agreed to anything.
 */
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { BUILD_ESTIMATE_PHRASE } from "./buildEstimate";
import { hasOpenGaps } from "./research/researchRecord";
import { productCheckOpen } from "./research/productCheck";
import { currentStrategy } from "./strategy/strategyRecord";
import { anglePickSettled, currentAngleOptions } from "./angles/anglePickRecord";
import { conceptsSettled, currentConcepts, chosenConcepts } from "./concepts/conceptsRecord";
import { imagesSettled, imagesAsked, needsConfirm } from "./images/imagesRecord";
import { offerSettled } from "./offer/offerRecord";
import { findPageDiscount } from "./offer/pageDiscount";
import { ownAdsAnswered, ownAdsAsked } from "./ownAds/ownAdsRecord";
import { creativePlan } from "./ownAds/creativePlan";
import { MORE_IDEAS_TEXT } from "./angles/menuPicks";
import { creativeV2On } from "@/lib/ads/creative/v2/flag";

export const PHASES = Object.freeze({
  CREATIVE: "creative",
  INTAKE: "intake",
  PRODUCT: "product",
  GAPS: "gaps",
  // ⚠️ NOT "creatives". One letter from PHASES.CREATIVE, which is the picture path and a
  // completely different thing — and the scar this repo already has (campaignRecords.js)
  // is a campaign key that read as `undefined` and looked exactly like a fresh
  // conversation. A name that can be mistyped into another live phase is not worth the
  // nicety.
  /**
   * ⚠️ A CAMPAIGN FACT, WHICH IS WHY IT SITS BESIDE THE BUDGET AND THE GOAL. "20% off
   * through Sunday" is true of this run and nothing else. It comes before the gaps
   * because an offer costs margin, and margin is what the gaps step prices everything on.
   */
  OFFER: "offer",
  /**
   * ⚠️ THE FIRST CREATIVE QUESTION, OWNER CALL 2026-09-29: do you already have ads to run?
   * Attaching them is the answer; "Have Blot generate" is the other. See ownAdsRecord.
   */
  OWN_ADS: "own_ads",
  /**
   * Only when what they shared does not match what the budget reads: keep, drop one, or have
   * Blot make the rest. A match skips it and builds. See creativePlan.
   */
  AD_COUNT: "ad_count",
  /**
   * ⚠️ THE ARGUMENT, BEFORE THE EXECUTION. Owner call 2026-09-23: the ads step was deciding
   * what to argue and how to argue it in the same call, so the owner only ever judged
   * finished ads — and a set rejected on its argument still cost a copy pass and an
   * art-direction call per ad, twice over when the server sent it back. Angles are agreed
   * here first, as a list of one-line cases with nothing drafted behind them.
   */
  ANGLE_PICK: "angle_pick",
  /**
   * One short idea per ad under each chosen angle: the line it opens on and how it makes
   * the case. The owner keeps the ones to run; the full copy is written at the build.
   */
  CONCEPTS: "concepts",
  /**
   * Where each kept concept's picture comes from: their own ad, a reference, their
   * description, or Blot. Asked per ad, which is only possible once the ads exist.
   */
  IMAGES: "images",
  /**
   * After they share pictures, references or descriptions: Blot says back which goes with which
   * ad and builds on "Confirm and build". Skipped when every picture is Blot's.
   */
  CONFIRM: "confirm_pictures",
  BUILD: "build",
  REVIEW: "review",
  MANAGING: "managing",
});

/** The steps Blot walks while building a campaign, as opposed to reviewing or managing one. */
const FLOW = new Set([PHASES.INTAKE, PHASES.PRODUCT, PHASES.OFFER, PHASES.GAPS, PHASES.OWN_ADS, PHASES.AD_COUNT, PHASES.ANGLE_PICK, PHASES.CONCEPTS, PHASES.IMAGES, PHASES.CONFIRM, PHASES.BUILD]);
export const inCampaignFlow = (phase) => FLOW.has(phase);

/**
 * Has anyone asked for a campaign? Artifacts only: an @-mention points at a product,
 * it doesn't ask for a campaign, and the classifier's label is a guess.
 */
export function hasCampaignIntent({ conversation = null, activePlanId = null, hasCampaignContext = false, research = null, strategy = null, concepts = null, ownAds = null, scenes = [] } = {}) {
  if (activePlanId || hasCampaignContext || research || strategy || concepts || ownAds || scenes?.length) return true;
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
  productCheck = null, research = null, offer = null, ownAds = null, anglePick = null, concepts = null, images = null, strategy = null,
} = {}) {
  if (hasCampaignContext) return PHASES.MANAGING;
  if (activePlanId) return PHASES.REVIEW;
  if (!campaignIntent) return activeProductId ? PHASES.CREATIVE : null;
  if (!activeProductId) return PHASES.INTAKE;
  if (!research) return productCheckOpen(productCheck) ? PHASES.PRODUCT : PHASES.INTAKE;
  // A strategy on record is a build that was cut short: finish it, never walk back into
  // the choices. Only a gap that stops the build still holds it.
  if (currentStrategy(strategy)) return hasOpenGaps(research) ? PHASES.GAPS : PHASES.BUILD;
  /**
   * ⚠️ A CONVERSATION ALREADY PAST THE ANGLE MENU WHEN THIS SHIPPED keeps walking the way it
   * started. The new steps come before the menu, and walking an owner back into them would
   * ask a question about work they have already moved past.
   */
  const started = Boolean(currentConcepts(concepts) || currentAngleOptions(anglePick));
  /**
   * ⚠️ MONEY OFF ONLY, AND BEFORE THE NUMBERS ARE PRICED. Owner call 2026-09-29: what they
   * already offer is Blot's to use without asking; a discount on their page is checked once,
   * because it moves break-even, which moves the cost per result the plan is judged on.
   */
  if (!offerSettled(offer) && !started && findPageDiscount(research)) return PHASES.OFFER;
  if (hasOpenGaps(research)) return PHASES.GAPS;
  if (!ownAdsAnswered(ownAds) && !started) return PHASES.OWN_ADS;
  const plan = creativePlan({ ownAds, research });
  if (plan?.open) return PHASES.AD_COUNT;
  // No plan is a conversation from before the own-ads step: it always had the picker.
  if (!plan || plan.needsPicker) {
    if (!conceptsSettled(concepts)) return anglePickSettled(anglePick) ? PHASES.CONCEPTS : PHASES.ANGLE_PICK;
    if (!imagesSettled(images, chosenConcepts(concepts))) return PHASES.IMAGES;
    if (needsConfirm(images)) return PHASES.CONFIRM;
  }
  return PHASES.BUILD;
}

/** What Blot is doing while it reasons in each step. Tool labels take over while a tool runs. */
const STATUS = {
  [PHASES.CREATIVE]: "Working out your picture...",
  [PHASES.INTAKE]: "Working out what to ask...",
  [PHASES.PRODUCT]: "Going over your product details...",
  [PHASES.OFFER]: "Checking what you're running...",
  [PHASES.OWN_ADS]: "Looking at your ads...",
  [PHASES.AD_COUNT]: "Looking at your ads...",
  [PHASES.CONFIRM]: "Matching your pictures to your ads...",
  [PHASES.GAPS]: "Going over what's missing...",
  [PHASES.ANGLE_PICK]: "Working out your angles...",
  [PHASES.CONCEPTS]: "Working out your concepts...",
  [PHASES.IMAGES]: "Looking at your pictures...",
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
const BUILDING = `Building your campaign ${BUILD_ESTIMATE_PHRASE}`;
const BUILDING_RESUMED = "Building your campaign draft...";


/**
 * How hard a turn reasons, and on which model.
 *
 * The build is the step the whole campaign is argued on, so it runs on the strongest
 * model whatever the composer is set to. It runs at the middle effort: the numbers are
 * already computed, research may have run earlier in the same request, and the request
 * has five minutes.
 */
/**
 * ⚠️ `mustCall` IS THE STEP'S WORK, AND A STEP THAT CAN TALK INSTEAD OF WORKING WILL.
 *
 * Every other step in this flow closes on the server, before the model runs. These two
 * cannot: the ads and the strategy ARE the model's work, so they close on a tool, and a
 * tool is something a model may simply not call. Live 2026-09-21, conversation 3ba770a8:
 * at the ads step Blot wrote two ads as PROSE and never called propose_ad_angles. Nothing
 * failed. The owner read a set that looked finished, said "looks good build it" — and
 * because no record existed, that go could not be recognised (`currentAngles` was null),
 * the phase never moved to build, and the next turn wrote the record for the first time
 * and then NARRATED a campaign it had no tools to build. No strategy, no plan, no error.
 *
 * Worse than the lost turn: the ads the owner approved were never the ads on file. The
 * copy in that message ran 172 characters; the copy finally recorded ran 112, because
 * `checkLengths` had rejected the first draft and Blot fixed it for the tool and then
 * wrote the message from its own first draft. They agreed to an ad that did not exist.
 *
 * So the turn that opens a step is made to do that step's work: the tool is forced on the
 * first model step (see prepareStep in chatStreamUnified). Only on the turn the step is
 * still OPEN — once the ads are written, a revision or a question is a normal turn, and
 * forcing a tool there would answer "what's a hook?" by rewriting the ads.
 */
export function phaseSettings(phase, { strategy = null, anglePick = null, concepts = null, images = null, ownAds = null, research = null, said = "" } = {}) {
  const base = { writesStrategy: false, buildsCampaign: false, mustCall: null, thenCall: null, composes: false, assembles: false, appendsMatchup: false, appendsAdCount: false };
  /**
   * The angles run on the strongest model, and at HIGH effort while the menu is being
   * written: coming up with the ideas is the whole job, the reply is a few lines, and the
   * thinking is where the ideas come from. Once the menu is up, a pick or a question is
   * ordinary work.
   *
   * ⚠️ `composes` ONLY RENDERS A MENU THAT THIS TURN PUT UP (see runBlot's composedDocument).
   * A turn that answers a question records nothing new and falls back to what Blot said.
   *
   * ⚠️ ON v2 THE CHAT DOES NOT WRITE THE MENU (2026-10-02). writeAdIdeas thinks the ideas up in
   * its own Opus call at high effort; the chat only passes what it heard and what the owner
   * asked for, so HIGH here bought thinking about two sentences before the writer could start.
   * The same goes for the model: Opus here wrote the same short request slower, so the turn
   * runs on Sonnet 5.5 and the writer keeps its own model (2026-10-11).
   */
  if (phase === PHASES.ANGLE_PICK) {
    const up = Boolean(currentAngleOptions(anglePick));
    // The picker's "Generate more" is a tap asking for exactly one piece of work.
    const more = up && String(said || "").trim().toLowerCase() === MORE_IDEAS_TEXT.toLowerCase();
    return {
      ...base,
      effortTier: up || creativeV2On() ? EFFORT_TIERS.MID : EFFORT_TIERS.HIGH,
      forcedModel: "claude-sonnet-5",
      restingStatus: more ? "Coming up with more angles..." : STATUS[PHASES.ANGLE_PICK],
      mustCall: more ? "add_angle_options" : up ? null : "propose_angle_options",
      composes: true,
    };
  }
  /**
   * ⚠️ BOTH QUESTIONS ARE ASSEMBLED, WITH NO MODEL CALL, the first time they are put: they are
   * the same question every time, drawn from the record. A turn after that is the owner saying
   * something else, which a small model answers.
   */
  if (phase === PHASES.OWN_ADS) {
    const asked = ownAdsAsked(ownAds);
    return { ...base, effortTier: EFFORT_TIERS.BASE, forcedModel: null, restingStatus: STATUS[PHASES.OWN_ADS], assembles: !asked, composes: !asked };
  }
  if (phase === PHASES.AD_COUNT) {
    const plan = creativePlan({ ownAds, research });
    const asked = Boolean(ownAds?.reconcile?.asked_at) && ownAds.reconcile.own_count === plan?.own;
    return { ...base, effortTier: EFFORT_TIERS.BASE, forcedModel: null, restingStatus: STATUS[PHASES.AD_COUNT], assembles: !asked };
  }
  /** Blot says back the matchup in its own words; the list and the tab are appended in code. */
  if (phase === PHASES.CONFIRM) {
    return { ...base, effortTier: EFFORT_TIERS.BASE, forcedModel: null, restingStatus: STATUS[PHASES.CONFIRM], appendsMatchup: true };
  }
  /** The concepts are written by writeAdIdeas, so the chat turn only asks. Short, so MID. */
  if (phase === PHASES.CONCEPTS) {
    return {
      ...base,
      effortTier: EFFORT_TIERS.MID,
      forcedModel: "claude-sonnet-5",
      restingStatus: STATUS[PHASES.CONCEPTS],
      mustCall: currentConcepts(concepts) ? null : "propose_concepts",
      composes: true,
    };
  }
  /**
   * ⚠️ THE FIRST IMAGES MESSAGE IS ASSEMBLED, WITH NO MODEL CALL. It is the same question
   * every time (the kept concepts, then four ways to answer), so a model would only be
   * paid to retype it. Later turns in the step are a question about the options, which a
   * small model answers.
   */
  if (phase === PHASES.IMAGES) {
    const asked = imagesAsked(images, chosenConcepts(concepts));
    return { ...base, effortTier: EFFORT_TIERS.BASE, forcedModel: null, restingStatus: STATUS[PHASES.IMAGES], assembles: !asked };
  }
  if (phase === PHASES.BUILD) {
    const resumed = Boolean(currentStrategy(strategy));
    return {
      ...base,
      effortTier: EFFORT_TIERS.MID,
      forcedModel: "claude-opus",
      restingStatus: resumed ? BUILDING_RESUMED : BUILDING,
      writesStrategy: !resumed,
      buildsCampaign: true,
      mustCall: resumed ? "build_campaign" : "propose_strategy",
      // The build takes no arguments and always follows a recorded strategy, so that step is
      // made to call it rather than spending Opus thinking on deciding to (chatStreamUnified).
      thenCall: resumed ? null : { after: "propose_strategy", call: "build_campaign" },
    };
  }
  const effortTier = phase === PHASES.INTAKE || phase === PHASES.PRODUCT
    || phase === PHASES.OFFER || phase === PHASES.MANAGING || !phase ? EFFORT_TIERS.BASE : EFFORT_TIERS.MID;
  return { ...base, effortTier, forcedModel: null, restingStatus: STATUS[phase] || null };
}
