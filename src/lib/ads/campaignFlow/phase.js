/**
 * Where a campaign conversation stands, read from what is saved on it.
 *
 * The steps an owner walks: say what they want (intake), fill in the product's details
 * (product), answer the few things only they know (gaps), say what they already have to
 * work with (assets), agree the ads themselves (angles), and then Blot builds. Each step closes on a saved artifact, never on a guess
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
import { anglePickSettled, currentAngleOptions } from "./angles/anglePickRecord";
import { creativesSettled } from "./creatives/creativesRecord";
import { offerSettled } from "./offer/offerRecord";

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
  ASSETS: "assets",
  /**
   * ⚠️ THE ARGUMENT, BEFORE THE EXECUTION. Owner call 2026-09-23: the ads step was deciding
   * what to argue and how to argue it in the same call, so the owner only ever judged
   * finished ads — and a set rejected on its argument still cost a copy pass and an
   * art-direction call per ad, twice over when the server sent it back. Angles are agreed
   * here first, as a list of one-line cases with nothing drafted behind them.
   */
  ANGLE_PICK: "angle_pick",
  ANGLES: "angles",
  BUILD: "build",
  REVIEW: "review",
  MANAGING: "managing",
});

/** The steps Blot walks while building a campaign, as opposed to reviewing or managing one. */
const FLOW = new Set([PHASES.INTAKE, PHASES.PRODUCT, PHASES.OFFER, PHASES.GAPS, PHASES.ASSETS, PHASES.ANGLE_PICK, PHASES.ANGLES, PHASES.BUILD]);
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
  productCheck = null, research = null, angles = null, creatives = null, offer = null, anglePick = null,
} = {}) {
  if (hasCampaignContext) return PHASES.MANAGING;
  if (activePlanId) return PHASES.REVIEW;
  if (!campaignIntent) return activeProductId ? PHASES.CREATIVE : null;
  if (!activeProductId) return PHASES.INTAKE;
  if (!research) return productCheckOpen(productCheck) ? PHASES.PRODUCT : PHASES.INTAKE;
  /**
   * ⚠️ AFTER THE BUDGET AND GOAL, BEFORE THE NUMBERS ARE PRICED. An offer costs margin, so
   * it moves break-even, which moves the cost per result the whole plan is judged against
   * — asking after the gaps would price the campaign on a margin the offer has changed.
   *
   * Research already exists by here (it is gathered on the turn intake closes), so the
   * question is asked with their page in view rather than blind.
   *
   * ⚠️ ONLY WHILE NO ADS ARE WRITTEN. Once a set exists the copy is decided, and an offer
   * arriving after it would be a promotion in the plan that no ad mentions. It is also
   * what keeps a conversation that was mid-flight when this shipped from walking backwards
   * into a step that did not exist when it started.
   */
  if (!offerSettled(offer) && !currentAngles(angles)) return PHASES.OFFER;
  if (hasOpenGaps(research)) return PHASES.GAPS;
  /**
   * ⚠️ BEFORE THE ADS, BECAUSE IT DECIDES WHAT THE ADS ARE MADE OF. An image the owner
   * shared says nothing about whether it should run untouched, be rebuilt around their
   * product, or just lend its idea — three different ads. Asked after the angles were
   * written, the answer would arrive too late to have shaped them.
   *
   * It closes on a saved record either way, including "I have nothing", which is an
   * answer and has to be storable or the step asks forever.
   *
   * ⚠️ ONLY WHILE NO ADS ARE WRITTEN YET. Once a set exists the question is moot — the
   * ads are decided, and asking what to make them out of afterwards is a step out of
   * order. It is also what keeps every conversation that was mid-flight when this shipped
   * from walking backwards into a step that did not exist when it started.
   */
  if (!creativesSettled(creatives) && !currentAngles(angles)) return PHASES.ASSETS;
  /**
   * ⚠️ ONLY WHILE NO ADS ARE WRITTEN YET, same rule as the offer and the assets. Once a set
   * exists the arguments are decided and asking which to test afterwards is a step out of
   * order — and it is what keeps a conversation that was mid-flight when this shipped from
   * walking backwards into a step that did not exist when it started.
   */
  if (!anglePickSettled(anglePick) && !currentAngles(angles)) return PHASES.ANGLE_PICK;
  // A revision after their go reopens this: they agreed ads that have since been rewritten.
  if (!anglesAgreed(angles)) return PHASES.ANGLES;
  return PHASES.BUILD;
}

/** What Blot is doing while it reasons in each step. Tool labels take over while a tool runs. */
const STATUS = {
  [PHASES.CREATIVE]: "Working out your picture...",
  [PHASES.INTAKE]: "Working out what to ask...",
  [PHASES.PRODUCT]: "Going over your product details...",
  [PHASES.OFFER]: "Checking what you're running...",
  [PHASES.GAPS]: "Going over what's missing...",
  [PHASES.ASSETS]: "Looking at what you've shared...",
  [PHASES.ANGLE_PICK]: "Working out your angles...",
  [PHASES.ANGLES]: "Working out your ads...",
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
 * Writing a set of ads from scratch is the other turn that runs longer than a beat.
 *
 * ⚠️ IT HAS TO FIT ON ONE LINE. This is the thinking indicator's header, which shares its
 * row with a clock and a chevron and truncates — live 2026-09-22 it read "Writing your
 * angles, hooks and copy, and drawing up the pictur…", so the sentence naming the wait
 * lost the part that named it. The parenthetical says the same thing in four characters.
 *
 * ⚠️ IT GOT SLOWER ON PURPOSE (owner call 2026-09-21). The step now writes the copy AND
 * art-directs every picture before the owner sees anything, so they approve or change the
 * real prompt before a single image is paid for. That is a cohort copy pass plus one art
 * direction call per ad on top of the ads themselves. Promising a minute for work that
 * takes two is how a spinner starts looking hung, so the number says what it now costs.
 */
const WRITING_ADS = `Writing your ads and copy ${BUILD_ESTIMATE_PHRASE}`;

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
export function phaseSettings(phase, { strategy = null, angles = null, anglePick = null } = {}) {
  /**
   * The angle menu runs on the strongest model and composes its own message: choosing what
   * to argue IS the strategic call this step exists for, and the list the owner picks from
   * has to be the list the ads step executes. It is cheap despite the model — a few lines
   * per option, nothing drafted — which is the whole point of splitting it out.
   *
   * ⚠️ `composesAds` ONLY RENDERS A MENU THAT THIS TURN PUT UP. A turn that answers a
   * question records no new version, the document comes back empty, and runBlot falls back
   * to what Blot actually said — so asking "what does cost_value mean?" gets an answer
   * rather than the same five bullets again.
   */
  if (phase === PHASES.ANGLE_PICK) {
    return {
      effortTier: EFFORT_TIERS.MID,
      forcedModel: "claude-opus",
      restingStatus: STATUS[PHASES.ANGLE_PICK],
      writesStrategy: false,
      buildsCampaign: false,
      mustCall: currentAngleOptions(anglePick) ? null : "propose_angle_options",
      composesAds: true,
    };
  }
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
      mustCall: written ? null : "propose_ad_angles",
      /**
       * ⚠️ THE ADS MESSAGE IS ASSEMBLED IN CODE FROM THE SET ON RECORD. This is the last
       * thing the owner approves before a campaign is built, so what they read has to be
       * what gets built — see renderAdsDocument for the turn where it was not.
       *
       * On EVERY turn of this step, not only the first: a revision records a new version
       * and the owner has to read that one, not a retelling of it. A turn that records
       * nothing (a question about a hook) falls back to what Blot actually said, so the
       * cost of holding is that such a turn arrives at once instead of typing out.
       */
      composesAds: true,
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
      mustCall: resumed ? "build_campaign" : "propose_strategy",
      composesAds: false,
    };
  }
  const effortTier = phase === PHASES.INTAKE || phase === PHASES.PRODUCT || phase === PHASES.ASSETS
    || phase === PHASES.OFFER || phase === PHASES.MANAGING || !phase ? EFFORT_TIERS.BASE : EFFORT_TIERS.MID;
  return { effortTier, forcedModel: null, restingStatus: STATUS[phase] || null, writesStrategy: false, buildsCampaign: false, mustCall: null, composesAds: false };
}
