import { describe, it, expect } from "vitest";
import { buildSimpleTools } from "@/lib/ai/agents/blot/simple/buildSimpleTools";
import { resolveCampaignPhase, phaseSettings, hasCampaignIntent, PHASES } from "../phase";
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { BUILD_ESTIMATE_PHRASE } from "../buildEstimate";

const research = (over = {}) => ({ product_id: "p1", gaps: [], continued_without_at: null, ...over });
const ads = [{ creative_source: "owner_asset", asset_id: "a1" }, { creative_source: "generate" }];
const strategy = (over = {}) => ({ version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: { ads } }], ...over });
/**
 * ⚠️ A SETTLED OFFER, BECAUSE THE OFFER STEP SITS BETWEEN THE BUDGET AND THE GAPS. These
 * fixtures are about the steps AFTER it, and an unanswered offer correctly holds every one
 * of them — which is the offer step's own test, not this file's.
 */
const settledOffer = { version: 1, product_id: "p1", at: "2026-09-22T00:00:00Z", offer: null };
/**
 * ⚠️ SETTLED CHOICES, BECAUSE THE ANGLES, CONCEPTS AND PICTURES SIT BETWEEN THE GAPS AND THE
 * BUILD. Fixtures about other steps carry all three settled; each choice's own test below
 * opens one up.
 */
const settledAnglePick = {
  version: 1, product_id: "p1", current: 1,
  versions: [{ n: 1, options: [{ label: "Money out, no read back" }, { label: "Agency bill" }] }],
  chosen_at: "2026-09-23T00:00:00Z", chosen_version: 1, chosen: [{ label: "Money out, no read back" }],
};
const concept = (id, angleIndex = 0) => ({ id, angle: "Money out, no read back", hook: `hook ${id}`, idea: "i", angle_index: angleIndex });
const settledConcepts = {
  version: 1, product_id: "p1", current: 1, versions: [{ n: 1, concepts: [concept("1a"), concept("1b")] }],
  chosen_at: "t", chosen_version: 1, chosen: [concept("1a")], chosen_by: "owner",
};
const settledImages = { version: 1, product_id: "p1", asked_at: "t", concept_ids: ["1a"], choices: [{ concept_id: "1a", source: "generate" }] };
/** The owner answered the images question with "Have Blot generate", so the picker runs. */
const generateAll = { version: 1, product_id: "p1", asked_at: "t", answer: "generate", asset_ids: [], reconcile: null };
const base = { campaignIntent: true, activeProductId: "p1", offer: settledOffer, ownAds: generateAll, anglePick: settledAnglePick, concepts: settledConcepts, images: settledImages };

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
   * ⚠️ THE ARGUMENT, THEN ONE IDEA PER AD, THEN THE PICTURES. Owner call 2026-09-28: three
   * short picks before the build, each closed by a saved record, never by a guess.
   */
  it("agrees the angles, then the concepts, then the pictures", () => {
    const afterGaps = { ...base, research: research() };
    expect(resolveCampaignPhase({ ...afterGaps, anglePick: null, concepts: null, images: null })).toBe(PHASES.ANGLE_PICK);
    const unchosen = { ...settledAnglePick, chosen_at: null, chosen_version: null, chosen: [] };
    expect(resolveCampaignPhase({ ...afterGaps, anglePick: unchosen, concepts: null, images: null })).toBe(PHASES.ANGLE_PICK);
    // Chosen from a menu that has since been replaced does not count.
    const stale = { ...settledAnglePick, current: 2, versions: [...settledAnglePick.versions, { n: 2, options: [] }] };
    expect(resolveCampaignPhase({ ...afterGaps, anglePick: stale, concepts: null, images: null })).toBe(PHASES.ANGLE_PICK);

    expect(resolveCampaignPhase({ ...afterGaps, concepts: null, images: null })).toBe(PHASES.CONCEPTS);
    const conceptsUp = { ...settledConcepts, chosen_at: null, chosen_version: null, chosen: [] };
    expect(resolveCampaignPhase({ ...afterGaps, concepts: conceptsUp, images: null })).toBe(PHASES.CONCEPTS);

    expect(resolveCampaignPhase({ ...afterGaps, images: null })).toBe(PHASES.IMAGES);
    expect(resolveCampaignPhase({ ...afterGaps, images: { ...settledImages, choices: [] } })).toBe(PHASES.IMAGES);
    expect(resolveCampaignPhase({ ...afterGaps })).toBe(PHASES.BUILD);
  });

  // A new pick is a new question: pictures answered for other concepts do not carry over.
  it("asks about the pictures again when the concepts change", () => {
    const repicked = { ...settledConcepts, chosen: [concept("1b")] };
    expect(resolveCampaignPhase({ ...base, research: research(), concepts: repicked })).toBe(PHASES.IMAGES);
  });

  // The offer is asked only while nothing creative exists, so a conversation already into
  // its concepts never walks backwards into it.
  it("never reopens the offer once concepts exist", () => {
    const discounted = research({ sections: { page: { site_copy: [{ text: "Get 20% off your first order." }] } } });
    expect(resolveCampaignPhase({ ...base, research: discounted, offer: null })).toBe(PHASES.BUILD);
    expect(resolveCampaignPhase({ ...base, research: discounted, offer: null, anglePick: null, concepts: null, ownAds: null })).toBe(PHASES.OFFER);
  });

  /**
   * ⚠️ OWNER CALL 2026-09-29: THE OFFER STEP ONLY CHECKS MONEY OFF. What they already offer
   * (a trial, a guarantee) is Blot's to use, so a page without a discount skips straight on.
   */
  it("asks about an offer only when their page shows money off", () => {
    const fresh = { ...base, offer: null, ownAds: null, anglePick: null, concepts: null, images: null };
    expect(resolveCampaignPhase({ ...fresh, research: research({ sections: { page: { site_copy: [{ text: "Start your 7-day free trial." }] } } }) })).toBe(PHASES.OWN_ADS);
    expect(resolveCampaignPhase({ ...fresh, research: research({ sections: { page: { site_copy: [{ text: "Use code SAVE20 at checkout." }] } } }) })).toBe(PHASES.OFFER);
  });

  describe("the owner's own ads", () => {
    const shared = (ids, reconcile = null) => ({ ...generateAll, answer: "shared", asset_ids: ids, reconcile });
    const fresh = { ...base, anglePick: null, concepts: null, images: null };
    // No priced result, so the budget reads the default two ads.
    const r = research();

    it("asks first, before any picker", () => {
      expect(resolveCampaignPhase({ ...fresh, research: r, ownAds: null })).toBe(PHASES.OWN_ADS);
      expect(resolveCampaignPhase({ ...fresh, research: r, ownAds: { ...generateAll, answer: null } })).toBe(PHASES.OWN_ADS);
    });

    it("builds at once when what they shared matches the budget", () => {
      expect(resolveCampaignPhase({ ...fresh, research: r, ownAds: shared(["a1", "a2"]) })).toBe(PHASES.BUILD);
    });

    it("checks the count when it does not match, and each answer moves on", () => {
      expect(resolveCampaignPhase({ ...fresh, research: r, ownAds: shared(["a1"]) })).toBe(PHASES.AD_COUNT);
      expect(resolveCampaignPhase({ ...fresh, research: r, ownAds: shared(["a1"], { own_count: 1, decision: "keep" }) })).toBe(PHASES.BUILD);
      expect(resolveCampaignPhase({ ...fresh, research: r, ownAds: shared(["a1"], { own_count: 1, decision: "fill" }) })).toBe(PHASES.ANGLE_PICK);
      expect(resolveCampaignPhase({ ...fresh, research: r, ownAds: shared(["a1", "a2", "a3"]) })).toBe(PHASES.AD_COUNT);
      expect(resolveCampaignPhase({ ...fresh, research: r, ownAds: shared(["a1", "a2", "a3"], { own_count: 3, decision: "keep" }) })).toBe(PHASES.BUILD);
      expect(resolveCampaignPhase({ ...fresh, research: r, ownAds: shared(["a1", "a2", "a3"], { own_count: 3, decision: "dropped", dropped: ["a3"] }) })).toBe(PHASES.BUILD);
    });

    it("asks again when they add images after answering", () => {
      expect(resolveCampaignPhase({ ...fresh, research: r, ownAds: shared(["a1", "a2", "a3"], { own_count: 1, decision: "keep" }) })).toBe(PHASES.AD_COUNT);
    });
  });

  it("confirms the matchup only when a picture is the owner's", () => {
    const theirs = { ...settledImages, choices: [{ concept_id: "1a", source: "own_ad", asset_id: "a1" }] };
    expect(resolveCampaignPhase({ ...base, research: research(), images: theirs })).toBe(PHASES.CONFIRM);
    expect(resolveCampaignPhase({ ...base, research: research(), images: { ...theirs, confirmed_at: "t" } })).toBe(PHASES.BUILD);
    expect(resolveCampaignPhase({ ...base, research: research(), images: settledImages })).toBe(PHASES.BUILD);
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
    // Even with nothing chosen: a build cut short is finished, never walked back.
    expect(resolveCampaignPhase({ ...base, research: research(), strategy: strategy(), anglePick: null, concepts: null, images: null })).toBe(PHASES.BUILD);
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
    for (const phase of [PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.ANGLE_PICK, PHASES.CONCEPTS, PHASES.IMAGES, PHASES.REVIEW, PHASES.MANAGING, PHASES.CREATIVE]) {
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

  // Coming up with the angles is the whole job, so it thinks hardest while the menu is
  // being written. A pick or a question once it is up is ordinary work.
  it("thinks hardest while the angles are being come up with, unless the v2 writer comes up with them", () => {
    const was = process.env.CREATIVE_V2;
    process.env.CREATIVE_V2 = "off";
    expect(phaseSettings(PHASES.ANGLE_PICK, {})).toMatchObject({ forcedModel: "claude-sonnet-5", effortTier: EFFORT_TIERS.HIGH, composes: true });
    process.env.CREATIVE_V2 = was ?? "";
    expect(phaseSettings(PHASES.ANGLE_PICK, {})).toMatchObject({ forcedModel: "claude-sonnet-5", effortTier: EFFORT_TIERS.MID, mustCall: "propose_angle_options" });
    expect(phaseSettings(PHASES.ANGLE_PICK, { anglePick: settledAnglePick }).effortTier).toBe(EFFORT_TIERS.MID);
    expect(phaseSettings(PHASES.CONCEPTS, {})).toMatchObject({ forcedModel: "claude-sonnet-5", effortTier: EFFORT_TIERS.MID, composes: true });
  });

  // The picture question is the same every time, so its first message needs no model.
  it("assembles the picture question without a model, once", () => {
    expect(phaseSettings(PHASES.IMAGES, { concepts: settledConcepts, images: null }).assembles).toBe(true);
    expect(phaseSettings(PHASES.IMAGES, { concepts: settledConcepts, images: { ...settledImages, choices: [] } }).assembles).toBe(false);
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
  const strategy = { versions: [{ n: 1, strategy: {} }], current: 1 };

  it("forces the menu, then the concepts, on the turn each opens", () => {
    expect(phaseSettings(PHASES.ANGLE_PICK, {}).mustCall).toBe("propose_angle_options");
    expect(phaseSettings(PHASES.CONCEPTS, {}).mustCall).toBe("propose_concepts");
  });

  /**
   * ⚠️ ONLY WHILE THE STEP IS OPEN. Once the list is up, a pick or a question is an ordinary
   * turn, and forcing the tool would answer "what does 1b mean?" by rewriting the set.
   */
  it("lets go once the list is up, so a question stays a question", () => {
    expect(phaseSettings(PHASES.ANGLE_PICK, { anglePick: settledAnglePick }).mustCall).toBeNull();
    expect(phaseSettings(PHASES.CONCEPTS, { concepts: settledConcepts }).mustCall).toBeNull();
  });

  // The build step writes the strategy and builds it in one turn, so the tool it must
  // reach for depends on which half is already done.
  it("forces the strategy first, then the build on a resumed turn", () => {
    expect(phaseSettings(PHASES.BUILD, {}).mustCall).toBe("propose_strategy");
    expect(phaseSettings(PHASES.BUILD, { strategy }).mustCall).toBe("build_campaign");
  });

  // Every other step closes on the server, so there is no tool to force and forcing one
  // would take the turn away from the question it is supposed to be asking.
  it.each([PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.IMAGES, PHASES.MANAGING, PHASES.REVIEW])(
    "forces nothing in the %s step",
    (phase) => expect(phaseSettings(phase, {}).mustCall).toBeNull(),
  );

  // Named, not spelled: a forced name with no tool behind it is a provider error, and
  // buildSimpleTools is where the names live. See stepTools.test.js.
  it("only ever names a tool that step is actually given", () => {
    for (const [phase, records] of [[PHASES.ANGLE_PICK, {}], [PHASES.CONCEPTS, {}], [PHASES.BUILD, {}], [PHASES.BUILD, { strategy }]]) {
      const { mustCall } = phaseSettings(phase, records);
      expect(Object.keys(buildSimpleTools({ campaignPhase: phase })), `${phase} → ${mustCall}`).toContain(mustCall);
    }
  });

  // Research already priced the campaign and read the pixel: a second answer mid-build costs
  // model steps and can disagree with the one the plan stands on. Back once the draft exists.
  it("holds back what research already answered while a campaign is being built", () => {
    const answered = ["get_industry_benchmarks", "map_pixel_events", "compute_min_daily_budget", "project_outcome_at_budget", "recommend_test_size", "get_top_products"];
    for (const phase of [PHASES.GAPS, PHASES.OWN_ADS, PHASES.ANGLE_PICK, PHASES.BUILD]) {
      const names = Object.keys(buildSimpleTools({ campaignPhase: phase }));
      for (const name of answered) expect(names, `${phase} offers ${name}`).not.toContain(name);
    }
    for (const phase of [PHASES.REVIEW, null]) {
      expect(Object.keys(buildSimpleTools({ campaignPhase: phase }))).toEqual(expect.arrayContaining(answered));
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
  const every = [PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.ANGLE_PICK, PHASES.CONCEPTS, PHASES.IMAGES, PHASES.BUILD, PHASES.REVIEW, PHASES.CREATIVE];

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
   * ⚠️ THE BUILD RUNS FOR MINUTES AND SAYS SO, and only the build. Everything else answers
   * in a beat, where a time estimate would be noise.
   */
  it("promises a duration exactly where there is one worth naming", () => {
    expect(phaseSettings(PHASES.BUILD, {}).restingStatus).toContain(BUILD_ESTIMATE_PHRASE);
    for (const phase of [PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.ANGLE_PICK, PHASES.CONCEPTS, PHASES.IMAGES, PHASES.REVIEW]) {
      expect(phaseSettings(phase, {}).restingStatus, phase).not.toContain(BUILD_ESTIMATE_PHRASE);
    }
  });
});
