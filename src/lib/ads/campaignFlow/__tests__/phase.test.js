import { describe, it, expect } from "vitest";
import { buildSimpleTools } from "@/lib/ai/agents/blot/simple/buildSimpleTools";
import { resolveCampaignPhase, phaseSettings, hasCampaignIntent, PHASES } from "../phase";
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { BUILD_ESTIMATE_PHRASE } from "../buildEstimate";

const research = (over = {}) => ({ product_id: "p1", gaps: [], continued_without_at: null, ...over });
const ads = [{ creative_source: "owner_asset", asset_id: "a1" }, { creative_source: "generate" }];
const strategy = (over = {}) => ({ version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: { ads } }], ...over });
const angles = (over = {}) => ({ version: 1, product_id: "p1", current: 1, versions: [{ n: 1, ads }], ...over });
const agreedAngles = () => angles({ agreed_at: "t", agreed_version: 1 });
/**
 * ⚠️ A SETTLED OFFER, BECAUSE THE OFFER STEP SITS BETWEEN THE BUDGET AND THE GAPS. These
 * fixtures are about the steps AFTER it, and an unanswered offer correctly holds every one
 * of them — which is the offer step's own test, not this file's.
 */
const settledOffer = { version: 1, product_id: "p1", at: "2026-09-22T00:00:00Z", offer: null };
/**
 * ⚠️ A SETTLED ANGLE PICK, BECAUSE THE ANGLE MENU SITS BETWEEN THE ASSETS AND THE ADS.
 * These fixtures are about the steps after it; an unchosen menu correctly holds every one
 * of them, which is the angle menu's own test below.
 */
const settledAnglePick = {
  version: 1, product_id: "p1", current: 1,
  versions: [{ n: 1, options: [{ label: "Money out, no read back" }, { label: "Agency bill" }] }],
  chosen_at: "2026-09-23T00:00:00Z", chosen_version: 1, chosen: [{ label: "Money out, no read back" }],
};
const base = { campaignIntent: true, activeProductId: "p1", angles: agreedAngles(), offer: settledOffer, anglePick: settledAnglePick };

describe("resolveCampaignPhase", () => {
  it("walks intake, product, gaps, build on saved artifacts", () => {
    expect(resolveCampaignPhase({ ...base })).toBe(PHASES.INTAKE);
    expect(resolveCampaignPhase({ ...base, productCheck: { product_id: "p1", gaps: [{ id: "price" }], continued_without_at: null } })).toBe(PHASES.PRODUCT);
    expect(resolveCampaignPhase({ ...base, productCheck: { product_id: "p1", gaps: [{ id: "price" }], continued_without_at: "t" } })).toBe(PHASES.INTAKE);
    expect(resolveCampaignPhase({ ...base, activeProductId: null, research: research() })).toBe(PHASES.INTAKE);
    expect(resolveCampaignPhase({ ...base, research: research({ gaps: [{ id: "meta_connection" }] }) })).toBe(PHASES.GAPS);
    expect(resolveCampaignPhase({ ...base, research: research({ gaps: [{ id: "meta_connection" }], continued_without_at: "t" }) })).toBe(PHASES.BUILD);
    expect(resolveCampaignPhase({ ...base, research: research() })).toBe(PHASES.BUILD);
  });

  /**
   * ⚠️ THE ONE APPROVAL LEFT. The ads are the half the owner can actually judge, so the
   * build waits on their go — and a revision after it reopens the step, because they
   * agreed ads that have since been rewritten.
   */
  /**
   * ⚠️ THE ASSETS STEP SITS BETWEEN THE GAPS AND THE ADS, so every case below carries a
   * settled one. What the owner already has decides what the ads are MADE of, and asked
   * after the ads were written the answer would arrive too late to have shaped them.
   */
  const settledCreatives = { version: 1, product_id: "p1", at: "2026-09-21T00:00:00Z", images: [] };

  it("asks what they already have before writing a single ad", () => {
    const afterGaps = { ...base, research: research() };
    expect(resolveCampaignPhase({ ...afterGaps, angles: null, creatives: null })).toBe(PHASES.ASSETS);
    // "I have nothing" is a real answer and closes the step, rather than asking forever.
    expect(resolveCampaignPhase({ ...afterGaps, angles: null, creatives: settledCreatives })).toBe(PHASES.ANGLES);
  });

  // A conversation that was mid-flight when this step shipped must not walk backwards
  // into it: its ads exist, so what to build them out of is already settled in practice.
  it("never reopens it once a set of ads exists", () => {
    const afterGaps = { ...base, research: research() };
    expect(resolveCampaignPhase({ ...afterGaps, angles: angles(), creatives: null })).toBe(PHASES.ANGLES);
    expect(resolveCampaignPhase({ ...afterGaps, angles: agreedAngles(), creatives: null })).toBe(PHASES.BUILD);
  });

  /**
   * ⚠️ THE ARGUMENT IS AGREED BEFORE THE EXECUTION IS WRITTEN. Owner call 2026-09-23: the
   * ads step was choosing what to argue and how to argue it in one call, so a set rejected
   * on its argument alone still cost a copy pass and an art-direction call per ad.
   */
  it("agrees the angles before a single ad is written", () => {
    const afterAssets = { ...base, research: research(), creatives: settledCreatives };
    expect(resolveCampaignPhase({ ...afterAssets, angles: null, anglePick: null })).toBe(PHASES.ANGLE_PICK);
    // Options put up but nothing chosen yet is still the menu's turn.
    const unchosen = { ...settledAnglePick, chosen_at: null, chosen_version: null, chosen: [] };
    expect(resolveCampaignPhase({ ...afterAssets, angles: null, anglePick: unchosen })).toBe(PHASES.ANGLE_PICK);
    // Chosen from a set that has since been replaced does not count, same rule as the ads.
    const stale = { ...settledAnglePick, current: 2, versions: [...settledAnglePick.versions, { n: 2, options: [] }] };
    expect(resolveCampaignPhase({ ...afterAssets, angles: null, anglePick: stale })).toBe(PHASES.ANGLE_PICK);
    expect(resolveCampaignPhase({ ...afterAssets, angles: null })).toBe(PHASES.ANGLES);
  });

  // A conversation mid-flight when this step shipped must not walk backwards into it:
  // its ads exist, so the arguments behind them are already settled in practice.
  it("never reopens the angle menu once a set of ads exists", () => {
    const afterAssets = { ...base, research: research(), creatives: settledCreatives, anglePick: null };
    expect(resolveCampaignPhase({ ...afterAssets, angles: angles() })).toBe(PHASES.ANGLES);
    expect(resolveCampaignPhase({ ...afterAssets, angles: agreedAngles() })).toBe(PHASES.BUILD);
  });

  it("works out the ads with them before anything is planned", () => {
    const afterGaps = { ...base, research: research(), creatives: settledCreatives };
    expect(resolveCampaignPhase({ ...afterGaps, angles: null })).toBe(PHASES.ANGLES);
    expect(resolveCampaignPhase({ ...afterGaps, angles: angles() })).toBe(PHASES.ANGLES);
    expect(resolveCampaignPhase({ ...afterGaps, angles: agreedAngles() })).toBe(PHASES.BUILD);

    const revised = angles({ current: 2, versions: [{ n: 1, ads }, { n: 2, ads }], agreed_at: "t", agreed_version: 1 });
    expect(resolveCampaignPhase({ ...afterGaps, angles: revised })).toBe(PHASES.ANGLES);
  });

  // ⚠️ THE WHOLE POINT OF THE ONE-SHOT. Research finds plenty that would improve the plan;
  // stopping for any of it is the questionnaire this replaced. Only a gap that leaves
  // nothing real to plan from earns a turn — the rest is reported in the handoff.
  it("does not stop for a gap that is merely worth knowing", () => {
    expect(resolveCampaignPhase({ ...base, research: research({ gaps: [{ id: "margin" }, { id: "voice" }] }) })).toBe(PHASES.BUILD);
    expect(resolveCampaignPhase({ ...base, research: research({ gaps: [{ id: "margin" }, { id: "ad_account_choice" }] }) })).toBe(PHASES.GAPS);
  });

  // Writing the strategy and building it are one turn, so a recorded strategy does not
  // move the step. It is the same BUILD turn, resumed.
  it("stays on the build with a strategy already recorded", () => {
    expect(resolveCampaignPhase({ ...base, research: research(), strategy: strategy() })).toBe(PHASES.BUILD);
  });

  it("leaves a live campaign, a plan, and a picture request alone", () => {
    expect(resolveCampaignPhase({ ...base, hasCampaignContext: true })).toBe(PHASES.MANAGING);
    expect(resolveCampaignPhase({ ...base, activePlanId: "plan" })).toBe(PHASES.REVIEW);
    expect(resolveCampaignPhase({ activeProductId: "p1" })).toBe(PHASES.CREATIVE);
    expect(resolveCampaignPhase({})).toBeNull();
  });
});

describe("hasCampaignIntent", () => {
  it("reads artifacts only", () => {
    expect(hasCampaignIntent({ conversation: { metadata: { active_product_id: "p1" } } })).toBe(false);
    expect(hasCampaignIntent({ conversation: { metadata: { build_method: { choice: "blot" } } } })).toBe(true);
    expect(hasCampaignIntent({ research: research() })).toBe(true);
  });
});

describe("phaseSettings", () => {
  it("puts the build on Opus, first attempt and resumed alike", () => {
    expect(phaseSettings(PHASES.BUILD)).toMatchObject({ effortTier: EFFORT_TIERS.MID, forcedModel: "claude-opus", writesStrategy: true, buildsCampaign: true });
    expect(phaseSettings(PHASES.BUILD, { strategy: strategy() })).toMatchObject({ effortTier: EFFORT_TIERS.MID, forcedModel: "claude-opus", writesStrategy: false, buildsCampaign: true });
    expect(phaseSettings(PHASES.INTAKE).effortTier).toBe(EFFORT_TIERS.BASE);
    expect(phaseSettings(PHASES.GAPS).restingStatus).toBe("Going over what's missing...");
  });

  // The panel opens on this flag the moment the turn starts, so a question step must
  // never carry it: it would put a building spinner up over a turn that is asking.
  it("only the build claims to be building", () => {
    for (const phase of [PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.ANGLES, PHASES.REVIEW, PHASES.MANAGING, PHASES.CREATIVE]) {
      expect(phaseSettings(phase).buildsCampaign, phase).toBe(false);
    }
  });

  // Through the shared constant, not its wording: what has to hold is that the estimate is
  // THERE, and it has been reworded once already to fit the header it lives in.
  it("says how long the build takes, since it follows turns that answered in seconds", () => {
    expect(phaseSettings(PHASES.BUILD).restingStatus).toContain(BUILD_ESTIMATE_PHRASE);
    // A resumed turn has only the build left, so it promises no minutes it can't keep.
    expect(phaseSettings(PHASES.BUILD, { strategy: strategy() }).restingStatus).not.toContain(BUILD_ESTIMATE_PHRASE);
  });

  // The copy is the product, so the ads are written on the strongest model too. Writing
  // the first set is the long part; answering a question about it is not.
  it("puts the ads on Opus and only promises the wait while they are being written", () => {
    expect(phaseSettings(PHASES.ANGLES)).toMatchObject({ forcedModel: "claude-opus", buildsCampaign: false });
    expect(phaseSettings(PHASES.ANGLES).restingStatus).toContain(BUILD_ESTIMATE_PHRASE);
    expect(phaseSettings(PHASES.ANGLES, { angles: angles() }).restingStatus).not.toContain(BUILD_ESTIMATE_PHRASE);
  });
});

/**
 * ⚠️ A STEP THAT CAN TALK INSTEAD OF WORKING WILL. Every other step in this flow closes
 * on the server before the model runs; the ads and the strategy ARE the model's work, so
 * they close on a tool — and a tool is something a model may simply not call.
 *
 * Live 2026-09-21, conversation 3ba770a8: at the ads step Blot wrote two finished-looking
 * ads as PROSE and never called propose_ad_angles. Nothing failed. The owner said "looks
 * good build it", no record existed so that go could not be recognised, the phase never
 * moved to build, and the next turn wrote the record for the first time and then narrated
 * a campaign it had no tools to build. No strategy, no plan, no error anywhere.
 */
describe("the tool a step cannot end without", () => {
  const written = { versions: [{ n: 1, ads: [{ angle: "A" }] }], current: 1 };
  const strategy = { versions: [{ n: 1, strategy: {} }], current: 1 };

  it("forces the ads tool on the turn the ads step opens", () => {
    expect(phaseSettings(PHASES.ANGLES, { angles: null }).mustCall).toBe("propose_ad_angles");
  });

  /**
   * ⚠️ ONLY WHILE THE STEP IS OPEN. Once the ads are written, a revision or a plain
   * question is an ordinary turn — forcing the tool there would answer "what's a hook?"
   * by rewriting the whole set.
   */
  it("lets go once the ads exist, so a question stays a question", () => {
    expect(phaseSettings(PHASES.ANGLES, { angles: written }).mustCall).toBeNull();
  });

  // The build step writes the strategy and builds it in one turn, so the tool it must
  // reach for depends on which half is already done.
  it("forces the strategy first, then the build on a resumed turn", () => {
    expect(phaseSettings(PHASES.BUILD, {}).mustCall).toBe("propose_strategy");
    expect(phaseSettings(PHASES.BUILD, { strategy }).mustCall).toBe("build_campaign");
  });

  // Every other step closes on the server, so there is no tool to force and forcing one
  // would take the turn away from the question it is supposed to be asking.
  it.each([PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.ASSETS, PHASES.MANAGING, PHASES.REVIEW])(
    "forces nothing in the %s step",
    (phase) => expect(phaseSettings(phase, {}).mustCall).toBeNull(),
  );

  // Named, not spelled: a forced name with no tool behind it is a provider error, and
  // buildSimpleTools is where the names live. See stepTools.test.js.
  it("only ever names a tool that step is actually given", () => {
    for (const [phase, records] of [[PHASES.ANGLES, { angles: null }], [PHASES.BUILD, {}], [PHASES.BUILD, { strategy }]]) {
      const { mustCall } = phaseSettings(phase, records);
      expect(Object.keys(buildSimpleTools({ campaignPhase: phase })), `${phase} → ${mustCall}`).toContain(mustCall);
    }
  });
});

/**
 * ⚠️ THE STATUS IS THE HEADER OF THE THINKING STREAM, AND IT HOLDS FOR THE WHOLE TURN.
 * runBlot sends it once as `thinking_headline` and the indicator pins it there while the
 * per-tool labels move in the list underneath (see headerPhrase). So it has to name what
 * the owner is WAITING FOR, not what happens to be running — a turn headed "Checking the
 * ads hold up..." for three minutes is the thing this replaced.
 */
describe("what the owner is told they are waiting for", () => {
  const every = [PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.ASSETS, PHASES.ANGLES, PHASES.BUILD, PHASES.REVIEW, PHASES.CREATIVE];

  it.each(every)("names the work in the %s step, in the owner's terms", (phase) => {
    const { restingStatus } = phaseSettings(phase, {});
    expect(restingStatus, phase).toBeTruthy();
    /**
     * One form across every step: what Blot is doing, and nothing that reads as finished —
     * a header that looks like a result is a header nobody keeps waiting on. The trailing
     * "..." carries that, or the estimate does on the two turns that name one.
     */
    const open = restingStatus.endsWith("...") || restingStatus.endsWith(BUILD_ESTIMATE_PHRASE);
    expect(open, `${phase}: ${restingStatus}`).toBe(true);
    /**
     * ⚠️ AND IT HAS TO FIT THE HEADER IT LIVES IN. One line, sharing its row with a clock
     * and a chevron, and it truncates — live 2026-09-22 the ads status read "Writing your
     * angles, hooks and copy, and drawing up the pictur…", so the sentence naming the wait
     * lost the part that named it. Measured, because an edit that reads fine in a file is
     * how it got that long in the first place.
     */
    expect(restingStatus.length, `${phase} is too long for the header: ${restingStatus}`).toBeLessThanOrEqual(46);
    // Their business, not our internals: no phase names, no tool names, no record keys.
    expect(restingStatus, phase).not.toMatch(/angle_strategy|propose_|campaign_|phase/i);
  });

  /**
   * ⚠️ THE TWO TURNS THAT RUN FOR MINUTES SAY SO, and only those two. Everything else
   * answers in a beat, where a time estimate would be noise — but a three-minute wait
   * with no number on it is how a spinner starts looking hung.
   */
  it("promises a duration exactly where there is one worth naming", () => {
    expect(phaseSettings(PHASES.ANGLES, { angles: null }).restingStatus).toContain(BUILD_ESTIMATE_PHRASE);
    expect(phaseSettings(PHASES.BUILD, {}).restingStatus).toContain(BUILD_ESTIMATE_PHRASE);
    for (const phase of [PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.ASSETS, PHASES.REVIEW]) {
      expect(phaseSettings(phase, {}).restingStatus, phase).not.toContain(BUILD_ESTIMATE_PHRASE);
    }
  });

  /**
   * ⚠️ THE ADS STEP HAS TWO, AND THE DIFFERENCE IS THE WHOLE POINT. Writing a set from
   * scratch is minutes of work; answering a question about one already on screen is not,
   * and promising minutes for it would be a lie in the other direction.
   */
  it("says what the ads turn is actually doing, either way", () => {
    const writing = phaseSettings(PHASES.ANGLES, { angles: null }).restingStatus;
    expect(writing).toContain("ads");
    expect(phaseSettings(PHASES.ANGLES, { angles: { versions: [{ n: 1, ads: [{ angle: "A" }] }], current: 1 } }).restingStatus)
      .toBe("Working out your ads...");
  });
});
