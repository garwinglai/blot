import { describe, it, expect } from "vitest";
import {
  BEATS,
  resolveCampaignBeat,
  resolveCampaignIntent,
  beatEffort,
  beatStatusLabel,
  renderBeatBlock,
} from "../campaignBeat";
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";

/**
 * Every rung above CREATIVE sequences a campaign build, so none of them opens until
 * someone has asked for one. The ladder tests below are about the ORDER of those rungs,
 * not about the entry condition — which has its own describe block — so they all run
 * with the campaign already asked for.
 */
const onCampaignPath = (over = {}) => ({ campaignIntent: true, ...over });

/**
 * The beat decides two things that are expensive to get wrong: which single
 * question Blot asks, and whether the turn buys the max thinking tier. Both are
 * asserted here rather than trusted, because the ladder is derived from
 * conversation metadata that other code writes.
 */

const approved = (i) => ({ ad_index: i, scene: "a shot", approved_at: "2026-09-09T00:00:00Z" });
const drafted = (i) => ({ ad_index: i, scene: "a shot", approved_at: null });

/** A diagnosis the owner answered — the only shape that opens the angles. */
const settled = (over = {}) => ({
  product_id: "p1",
  proposed_at: "2026-09-09T00:00:00Z",
  user_turns_at_proposal: 3,
  settled_at: "2026-09-09T00:01:00Z",
  outcome: "approved",
  ...over,
});

describe("resolveCampaignBeat", () => {
  it("walks the ladder as the conversation fills state in", () => {
    expect(resolveCampaignBeat(onCampaignPath())).toBe(BEATS.PRODUCT);
    /**
     * ⚠️ THE MONEY COMES FIRST, AND THIS TEST USED TO ASSERT THE OPPOSITE.
     *
     * The old order was goal then budget, on the grounds that every FIGURE is priced for
     * an objective. True of the pricing, false of the NUMBER — and the number decides
     * which objectives are reachable at all. Live 2026-09-12 Sales was recommended to an
     * owner who then had to say "i wanted to run $50/day so i think leads is best".
     */
    expect(resolveCampaignBeat(onCampaignPath({ activeProductId: "p1" }))).toBe(BEATS.BUDGET);
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true,
    }))).toBe(BEATS.GOAL);
    // Then BUDGET again — the pricing half, which is the part that needs the objective.
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, goalSettled: true,
    }))).toBe(BEATS.BUDGET);
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, goalSettled: true, economicsPin: { product_id: "p1" },
    }))).toBe(BEATS.DIAGNOSIS);
    /**
     * ⚠️ THE OFFER, WHICH NOTHING EVER ASKED ABOUT. It used to be a line inside the
     * angles message carrying a margin cost the model estimated, and that estimate set
     * break-even for the whole campaign. It comes BEFORE the angles because it is the
     * constant they vary against — decided after them it becomes one of them.
     */
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, goalSettled: true,
      economicsPin: { product_id: "p1" }, diagnosis: settled(),
    }))).toBe(BEATS.OFFER);
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, goalSettled: true,
      economicsPin: { product_id: "p1" }, diagnosis: settled(), offerSettled: true,
    }))).toBe(BEATS.ANGLES);
  });

  /**
   * ⚠️ THE PIN IS THE ENTRY CONDITION. Placed before the budget, this rung could open
   * with no margin and no break-even — so it could not price the offer and could not
   * write the money line, which are the two things that make it a strategist's read
   * rather than a feasibility check.
   */
  it("cannot open the diagnosis before the budget is priced", () => {
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", goalSettled: true, diagnosis: null,
    }))).toBe(BEATS.BUDGET);
  });

  it("cannot price a budget before the owner has said what the campaign is for", () => {
    // ⚠️ Live 2026-09-11: three budget figures and four cost-per-sale figures were quoted
    // before the owner typed "yes leads campaign". Every one was for the wrong campaign,
    // because consult_budget_assessment defaults to SALES when nobody passes an objective.
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true,
    }))).toBe(BEATS.GOAL);
    // A pinned budget does NOT release it — the pin is written by the very tool this rung
    // exists to come before, so trusting it would make the gate circular.
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, economicsPin: { product_id: "p1" },
    }))).toBe(BEATS.GOAL);
  });

  it("the goal rung is worth real reasoning but not the build tier", () => {
    // Reading how a business converts and naming what the choice costs is judgment; its
    // whole output is two sentences and a question.
    expect(beatEffort(BEATS.GOAL)).toBe(beatEffort(BEATS.DIAGNOSIS));
    expect(beatEffort(BEATS.GOAL)).not.toBe(beatEffort(BEATS.BUILD));
  });

  it("the goal rung forbids pricing, and the budget rung asks before it recommends", () => {
    const goal = renderBeatBlock(BEATS.GOAL);
    expect(goal).toMatch(/PRICE ABSOLUTELY NOTHING THIS TURN/);
    expect(goal).toMatch(/consult_budget_assessment/);
    // It recommends rather than asking cold — a form field is not what they are paying for.
    expect(goal).toMatch(/RECOMMEND, DO NOT ASK COLD/);

    // Before a number exists the rung ASKS and nothing else.
    const ask = renderBeatBlock(BEATS.BUDGET, { budgetNamed: false });
    expect(ask).toMatch(/THE NUMBER IS STILL THE ONLY THING YOU ASK FOR/);
    // It asks and stops: no recommendation, no range, no arithmetic.
    expect(ask).not.toMatch(/WHEN THEY ASK YOU TO PICK/);
    // Once it is on record the same beat name prices it, and must not ask again.
    const price = renderBeatBlock(BEATS.BUDGET, { budgetNamed: true });
    expect(price).toMatch(/THEY HAVE ALREADY NAMED IT/);
    expect(price).toMatch(/WHEN THEY ASK YOU TO PICK/);
  });

  it("ends the rung on any of the three outcomes, including a decline", () => {
    const base = onCampaignPath({ activeProductId: "p1", budgetNamed: true, goalSettled: true, economicsPin: { product_id: "p1" } });
    for (const outcome of ["approved", "corrected", "skipped"]) {
      expect(resolveCampaignBeat({ ...base, diagnosis: settled({ outcome }) }), outcome)
        .toBe(BEATS.OFFER);
    }
  });

  /**
   * ⚠️ NOT OPTIONAL. confirm_ad_scenes has a documented failure where Blot announces an
   * approval in prose and never calls the tool. With no floor, the same failure here
   * holds the owner on this rung forever, re-reading a diagnosis they already agreed to.
   */
  it("releases itself after two of the owner's turns when confirm never fires", () => {
    const base = onCampaignPath({ activeProductId: "p1", budgetNamed: true, goalSettled: true, economicsPin: { product_id: "p1" } });
    const proposed = { product_id: "p1", proposed_at: "t", user_turns_at_proposal: 4 };
    expect(resolveCampaignBeat({ ...base, diagnosis: proposed, userTurnCount: 5 })).toBe(BEATS.DIAGNOSIS);
    expect(resolveCampaignBeat({ ...base, diagnosis: proposed, userTurnCount: 6 })).toBe(BEATS.OFFER);
  });

  it("treats a bypass as the end of the rung too", () => {
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1",
      budgetNamed: true,
      goalSettled: true,
      economicsPin: { product_id: "p1" },
      diagnosis: { product_id: "p1", proposed_at: "t", bypassed_at: "t2" },
    }))).toBe(BEATS.OFFER);
  });

  it("treats a drafted-but-unapproved set as the picture beat, and a fully approved one as the build", () => {
    const base = onCampaignPath({ activeProductId: "p1", budgetNamed: true, goalSettled: true, economicsPin: {} });
    expect(resolveCampaignBeat({ ...base, adScenes: [approved(0), drafted(1)] })).toBe(BEATS.PICTURES);
    expect(resolveCampaignBeat({ ...base, adScenes: [approved(0), approved(1)] })).toBe(BEATS.BUILD);
  });

  it("lets scenes outrank the earlier rungs", () => {
    // A shot cannot exist before a product and a budget were settled, so if the
    // earlier fields are somehow empty it is those that are stale, not the scenes.
    expect(resolveCampaignBeat({ adScenes: [drafted(0)] })).toBe(BEATS.PICTURES);
  });

  it("goes to review once a plan exists, whatever the scenes say", () => {
    // ⚠️ Approved scenes are never cleared from the conversation, so without this
    // precedence every turn after a build would still read as the build beat — and
    // would keep buying max effort forever.
    expect(resolveCampaignBeat({ adScenes: [approved(0)], activePlanId: "plan-1" })).toBe(BEATS.REVIEW);
  });

  it("hands live-campaign turns to the managing beat", () => {
    expect(resolveCampaignBeat({ hasCampaignContext: true, activeProductId: "p1" })).toBe(BEATS.MANAGING);
  });

  /**
   * ⚠️ THE LADDER NO LONGER TAKES A `mode` AT ALL, and this is the guard for it. It
   * used to read `mode === "analyze"` on the FIRST rung, which is the one thing this
   * module's header forbids: mode is classifyMode's guess about a single message.
   *
   * ⚠️ THE DAMAGE WAS SUBTRACTION. MANAGING renders no guidance and prices at BASE,
   * so a misread did not hand Blot wrong instructions — it removed the right ones,
   * leaving the turn with no beat block against ~6,000 tokens of planning guidance.
   *
   * Live 2026-09-11: two approved scenes, one shot still to draft, the owner
   * answering a question about those pictures with "yes". Read as analyze, the
   * ladder returned MANAGING and skipped PICTURES. Opus, max effort, 30,262 output
   * tokens, 488 seconds, and the reply was another question.
   */
  it("ignores a stray analyze label with no campaign in scope", () => {
    const scenes = [approved(0), drafted(1)];
    expect(resolveCampaignBeat({ mode: "analyze", adScenes: scenes, campaignIntent: true }))
      .toBe(BEATS.PICTURES);
    // And it never reaches MANAGING on the label alone, whatever else is set.
    expect(resolveCampaignBeat({ mode: "analyze", activePlanId: "plan-1" })).toBe(BEATS.REVIEW);
  });
});

/**
 * ## ⚠️ THE REGRESSION THESE EXIST FOR — "create an ad" answered with a media plan
 *
 * Live 2026-09-11, six turns, the word "campaign" never typed by the owner until the
 * fifth. "Generate an ad for @Switch" opened the picture gate correctly; "you make the
 * call" came back with a $149.70 break-even and a projected cost per sale; and a second
 * "create an ad for @Switch" came back with a landing page audit and "do not start any
 * ads until this is fixed".
 *
 * Nothing in the ladder was consulted about whether a campaign had been asked for. One
 * `@`-mention set active_product_id, which put every turn after it on BUDGET, whose own
 * tool then wrote the economics pin, which opened DIAGNOSIS. The owner asked for a
 * picture twice and never got one.
 */
describe("the campaign ladder's entry condition", () => {
  it("treats an @-mentioned product as a PICTURE, not the start of a campaign", () => {
    // THE BUG, in one line. This returned BEATS.BUDGET, so "generate an ad for @Switch"
    // was answered with break-even arithmetic nobody asked for.
    expect(resolveCampaignBeat({ activeProductId: "p1" })).toBe(BEATS.CREATIVE);
  });

  it("stays on the picture even after a budget tool has written a pin", () => {
    // The second half of the same failure: the wrongly-opened BUDGET rung wrote the pin,
    // and the pin is what opens DIAGNOSIS. Without an entry condition the ladder feeds
    // itself, so the NEXT "create an ad" came back with a landing page audit.
    expect(resolveCampaignBeat({
      activeProductId: "p1",
      goalSettled: true,
      economicsPin: { product_id: "p1" },
    })).toBe(BEATS.CREATIVE);
  });

  it("says nothing at all when no campaign was asked for and no product is anchored", () => {
    // BEATS.PRODUCT used to be the floor, and its guidance asks "which product is this
    // CAMPAIGN for" — a campaign assumption put to someone who never mentioned one.
    expect(resolveCampaignBeat({})).toBeNull();
    expect(renderBeatBlock(resolveCampaignBeat({}))).toBe("");
  });

  it("opens the ladder the moment a campaign is genuinely asked for", () => {
    // The first rung of the ladder is now the money — see the ladder-walk test above.
    expect(resolveCampaignBeat({ activeProductId: "p1", campaignIntent: true })).toBe(BEATS.BUDGET);
    expect(resolveCampaignBeat({ campaignIntent: true })).toBe(BEATS.PRODUCT);
  });

  it("never lets a live campaign or an existing plan be mistaken for a picture", () => {
    expect(resolveCampaignBeat({ hasCampaignContext: true, activeProductId: "p1" })).toBe(BEATS.MANAGING);
    expect(resolveCampaignBeat({ activePlanId: "plan-1", activeProductId: "p1" })).toBe(BEATS.REVIEW);
    expect(resolveCampaignBeat({ activeProductId: "p1", adScenes: [drafted(0)] })).toBe(BEATS.PICTURES);
  });
});

describe("resolveCampaignIntent", () => {
  /**
   * ⚠️ ARTIFACTS ONLY, NEVER classifyMode. On the "you make the call" turn above the
   * classifier said `plan`, so any intent derived from it would have latched exactly
   * where the bug fired. Every signal here is something an owner clicked or built.
   */
  it("is false for a conversation where nobody has asked for a campaign", () => {
    expect(resolveCampaignIntent({})).toBe(false);
    expect(resolveCampaignIntent({ conversation: { metadata: {} } })).toBe(false);
    // An anchored product and a priced budget are NOT a request for a campaign — those
    // are the two artifacts the broken ladder mistook for one.
    expect(resolveCampaignIntent({
      conversation: { metadata: { active_product_id: "p1", economics_pin: { product_id: "p1" } } },
    })).toBe(false);
  });

  it("is true once the build-method card has been put up or answered", () => {
    // runBuildMethodChoiceTrigger runs INSTEAD of runBlot and writes asked_at before
    // handing back, so a genuine "create a campaign for @X" is covered on turn one.
    expect(resolveCampaignIntent({
      conversation: { metadata: { build_method: { asked_at: "t", choice: null } } },
    })).toBe(true);
    expect(resolveCampaignIntent({
      conversation: { metadata: { build_method: { choice: "blot" } } },
    })).toBe(true);
  });

  it("is true for a campaign that already exists in any form", () => {
    expect(resolveCampaignIntent({ activePlanId: "plan-1" })).toBe(true);
    expect(resolveCampaignIntent({ hasCampaignContext: true })).toBe(true);
    // propose_ad_scenes only ever runs on the campaign path.
    expect(resolveCampaignIntent({ adScenes: [{ ad_index: 0, approved_at: null }] })).toBe(true);
  });
});

describe("beatEffort", () => {
  it("reserves the deep tier for the one beat that spends money", () => {
    // ⚠️ ANGLES AND PICTURES ARE MID, NOT DEEP, and that distinction is the whole
    // fix. When all three were deep, a beat that spans several turns put five of
    // seven turns in a live build on max effort and the median turn went from 29s
    // to 64s — worse than the always-on behaviour being removed.
    expect(beatEffort(BEATS.BUILD)).toBe(EFFORT_TIERS.DEEP);
    expect(beatEffort(BEATS.ANGLES)).toBe(EFFORT_TIERS.MID);
    expect(beatEffort(BEATS.PICTURES)).toBe(EFFORT_TIERS.MID);
    expect(beatEffort(BEATS.ANGLES)).not.toBe(EFFORT_TIERS.DEEP);
    // The diagnosis READS as the thinking beat, which is exactly why this is pinned:
    // the tool does the reads and the arithmetic, leaving the model five lines to
    // write. That is a MID job, and a multi-turn beat on max is what cost 35s a turn.
    expect(beatEffort(BEATS.DIAGNOSIS)).toBe(EFFORT_TIERS.MID);
    expect(beatEffort(BEATS.DIAGNOSIS)).not.toBe(EFFORT_TIERS.DEEP);
  });

  it("leaves the question-only beats on base", () => {
    // Asking which product and asking for a number are one-line questions. These
    // being base is the point — they were max effort for months.
    expect(beatEffort(BEATS.PRODUCT)).toBe(EFFORT_TIERS.BASE);
    expect(beatEffort(BEATS.BUDGET)).toBe(EFFORT_TIERS.BASE);
    expect(beatEffort(BEATS.REVIEW)).toBe(EFFORT_TIERS.BASE);
    expect(beatEffort(BEATS.MANAGING)).toBe(EFFORT_TIERS.BASE);
    expect(beatEffort(undefined)).toBe(EFFORT_TIERS.BASE);
  });
});

describe("renderBeatBlock", () => {
  it("names the beat, caps the question count, and says what is not this turn", () => {
    const block = renderBeatBlock(BEATS.BUDGET);
    expect(block).toContain("[THIS TURN — budget]");
    expect(block).toContain("at most one question");
    expect(block).toContain("NOT THIS TURN");
  });

  it("always says the conversation outranks it", () => {
    // No hard blocks: an upper-funnel campaign never writes an economics pin, so the
    // ladder can sit on `budget` after the budget is long settled. The escape hatch
    // is what keeps a wrong read from becoming a stuck loop.
    for (const beat of [BEATS.PRODUCT, BEATS.BUDGET, BEATS.DIAGNOSIS, BEATS.ANGLES, BEATS.PICTURES, BEATS.BUILD, BEATS.REVIEW]) {
      expect(renderBeatBlock(beat), beat).toContain("not a gate");
    }
  });

  it("puts the lead destination ahead of the angles on a LEADS campaign", () => {
    // ⚠️ Observed twice live: the destination question arrived AFTER the angles were
    // locked (2026-09-09 run 2) and then AFTER three shots were drafted (run 3), so
    // the pictures were drawn without knowing where the ad sends people. It drifts
    // later whenever nothing names it at the right moment.
    const leads = renderBeatBlock(BEATS.ANGLES, { objective: "LEADS" });
    expect(leads).toMatch(/BEFORE THE ANGLES/);
    expect(leads).toMatch(/where leads are captured/i);
    // Meta's own spelling has to work too — the pin normalizes, callers may not.
    expect(renderBeatBlock(BEATS.ANGLES, { objective: "OUTCOME_LEADS" })).toBe(leads);
  });

  it("leaves the angles beat alone on every other objective", () => {
    const plain = renderBeatBlock(BEATS.ANGLES);
    expect(plain).not.toMatch(/BEFORE THE ANGLES/);
    for (const objective of ["SALES", "OUTCOME_SALES", "TRAFFIC", null, undefined]) {
      expect(renderBeatBlock(BEATS.ANGLES, { objective }), String(objective)).toBe(plain);
    }
  });

  it("does not let the objective leak into any other beat", () => {
    for (const beat of [BEATS.PRODUCT, BEATS.BUDGET, BEATS.PICTURES, BEATS.BUILD, BEATS.REVIEW]) {
      expect(renderBeatBlock(beat, { objective: "LEADS" }), beat).toBe(renderBeatBlock(beat));
    }
  });

  it("makes the diagnosis deliver a read, not collect an answer", () => {
    const block = renderBeatBlock(BEATS.DIAGNOSIS);
    expect(block).toMatch(/CALL diagnose_campaign FIRST/);
    // The lede rule. Opening on the buyer is the failure this beat was designed against.
    expect(block).toMatch(/LEAD WITH THE STRONGEST FINDING/);
    expect(block).toMatch(/Never open with who you think their buyer is/);
    // The two refusals that protect against known live defects: one branding row holds
    // another company's pain points, and an owner with no Meta account was pointed at
    // a pixel card that was never on screen.
    expect(block).toMatch(/target_audience or pain_points/);
    expect(block).toMatch(/unless map_pixel_events returned needs_mapping/);
  });

  it("asks for the number that would override its own estimate", () => {
    // ⚠️ Both objectives ask for an input that REPLACES Blot's guess. A question that
    // only collects a preference is a form field wearing a question mark.
    expect(renderBeatBlock(BEATS.DIAGNOSIS, { objective: "LEADS" })).toMatch(/close rate/);
    expect(renderBeatBlock(BEATS.DIAGNOSIS, { objective: "OUTCOME_LEADS" })).toMatch(/close rate/);
    const sales = renderBeatBlock(BEATS.DIAGNOSIS, { objective: "SALES" });
    expect(sales).toMatch(/actually cost them per sale/i);
    expect(sales).toMatch(/actual_cpa_cents/);
    expect(sales).not.toMatch(/close rate/);
  });

  it("switches to confirming once the read is on screen and unanswered", () => {
    const proposed = { proposed_at: "t", user_turns_at_proposal: 1 };
    const block = renderBeatBlock(BEATS.DIAGNOSIS, { diagnosis: proposed });
    expect(block).toMatch(/Do not deliver it again/);
    expect(block).toMatch(/confirm_campaign_diagnosis/);
    // The +1-turn defence: stamping their answer is not a beat, so the angles open in
    // the same message rather than costing a whole turn to record what they just said.
    expect(block).toMatch(/OPEN THE ANGLES IN THE SAME MESSAGE/);
  });

  it("carries the agreed awareness into the angles without inventing an ad set per stage", () => {
    const block = renderBeatBlock(BEATS.ANGLES, {
      diagnosis: { awareness: "problem_aware", settled_at: "t", outcome: "approved" },
    });
    expect(block).toMatch(/problem_aware/);
    expect(block).toMatch(/settled/);
    // The arithmetic, not a preference: one ad set out of learning is all this budget
    // funds, so a per-stage split makes every arm unreadable.
    expect(block).toMatch(/not a filter and not an ad set/);
  });

  /**
   * ⚠️ THE REASONING STEP, ASSERTED. The owner's complaint was that Blot repeats the same
   * two angles and that they are weak. Feeding it more brand material stops the literal
   * repetition; it does not make the angles reasoned. The thesis is the missing moment —
   * a model that has already named what the buyer does today, believes, is stuck on and
   * is triggered by cannot answer those from a value proposition, which is exactly what
   * both shipped angles were paraphrases of on 2026-09-10.
   */
  it("derives the angles from the buyer thesis, not from the brand's self-description", () => {
    const block = renderBeatBlock(BEATS.ANGLES, {
      diagnosis: {
        settled_at: "t",
        outcome: "approved",
        buyer_thesis: {
          does_today: "pays an agency $3k a month and cannot see what they do",
          believes: "that a retainer buys senior strategists rather than a junior on eight accounts",
          friction: "handing account access to something that might spend badly",
          trigger: "the monthly invoice lands and the results look the same as last month",
        },
      },
    });
    expect(block).toMatch(/\[THE BUYER/);
    expect(block).toMatch(/pays an agency \$3k a month/);
    expect(block).toMatch(/junior on eight accounts/);
    // The generative rule: one angle per part, never two at the same part.
    expect(block).toMatch(/Each angle attacks exactly ONE of them/);
    expect(block).toMatch(/no two\s+angles attack the same one/);
    // And the escape hatch, so a wrong thesis gets fixed instead of dutifully obeyed.
    expect(block).toMatch(/If the thesis is wrong/);
  });

  it("will not let an unconfirmed thesis be called agreed", () => {
    const block = renderBeatBlock(BEATS.ANGLES, {
      diagnosis: { proposed_at: "t", buyer_thesis: { believes: "something they hold that is wrong" } },
    });
    expect(block).toMatch(/they never confirmed it/);
    expect(block).toMatch(/do not say they agreed/);
  });

  it("never presents an empty scaffold as if it were a worked-out buyer", () => {
    /**
     * ⚠️ THIS TEST USED TO ASSERT SILENCE, AND SILENCE WAS THE BUG. Its instinct was
     * right — an empty scaffold invites Blot to fill four labelled fields with prose —
     * but the fix for that is not saying nothing about the buyer at all. On 2026-09-11
     * the rung self-released with no thesis, the clause went quiet, and the owner got a
     * set of angles with no word about who they were for: "nowhere did blot ever mention
     * about awareness, icp, and why angles are used for that specific audience".
     *
     * So: no scaffold, and no silence. Ask for ONE line, as Blot's own read, open to
     * correction.
     */
    const block = renderBeatBlock(BEATS.ANGLES, { diagnosis: { settled_at: "t", outcome: "approved" } });
    // Not the four-field scaffold — those labels only appear when there is a real thesis.
    expect(block).not.toMatch(/Does today:/);
    expect(block).not.toMatch(/Stuck on:/);
    // But it does ask for a read, in one line, in the same message.
    expect(block).toMatch(/who you are writing to/i);
    expect(block).toMatch(/ONE LINE, IN THE SAME MESSAGE/);
  });

  it("defines what makes two angles different, because it used to just demand it", () => {
    // Live 2026-09-10 Blot shipped two agency-price angles and annotated the second
    // "Harder on the number than the first agency angle" — it knew and shipped both.
    const block = renderBeatBlock(BEATS.ANGLES);
    expect(block).toMatch(/the REASON A PERSON BUYS, not the words used to say it/);
    expect(block).toMatch(/ONE angle written twice/);
    // And the anti-brochure rule, aimed at the actual root cause.
    expect(block).toMatch(/value propositions are the company describing itself/);
  });

  it("refuses to call an unanswered awareness read agreed", () => {
    // ⚠️ "We agreed to target problem-aware buyers" is a false sentence when nobody
    // agreed, and it is the kind an owner notices immediately.
    const block = renderBeatBlock(BEATS.ANGLES, {
      diagnosis: { awareness: "problem_aware", proposed_at: "t" },
    });
    expect(block).toMatch(/never answered it/);
    expect(block).toMatch(/do NOT say they agreed/i);
  });

  it("stops asking where leads go once the diagnosis settled it", () => {
    const asked = renderBeatBlock(BEATS.ANGLES, { objective: "LEADS" });
    expect(asked).toMatch(/BEFORE THE ANGLES/);
    const settledDest = renderBeatBlock(BEATS.ANGLES, {
      objective: "LEADS",
      diagnosis: { lead_destination: "WEBSITE", settled_at: "t", outcome: "approved" },
    });
    expect(settledDest).not.toMatch(/BEFORE THE ANGLES/);
  });

  it("stays silent where it has nothing to add", () => {
    // The managing path already carries CAMPAIGN_ANALYST_DISCIPLINE; a second voice
    // naming a topic there would be two prompts arguing about the same job.
    expect(renderBeatBlock(BEATS.MANAGING)).toBe("");
    expect(renderBeatBlock("something-new")).toBe("");
  });

  /**
   * ⚠️ THIS BLOCK IS THE ONE THAT HAS TO WIN. [ONE PICTURE, OR A CAMPAIGN] in
   * planningBlocks.js says the same thing and lost every turn, because it lives in the
   * system prompt while the beat block is stapled to the user's own message under
   * "trust it over anything said earlier". Asserting the content here pins the rule to
   * the position that decides which of the two gets obeyed.
   */
  it("forbids, by name, every campaign topic that hijacked a request for a picture", () => {
    const block = renderBeatBlock(BEATS.CREATIVE);
    expect(block).toContain("[THIS TURN — creative]");
    for (const banned of ["budget", "break-even", "cost per sale", "learning phase", "ad account", "landing page"]) {
      expect(block, banned).toContain(banned);
    }
    expect(block).toContain("NOT THIS TURN");
  });

  it("names the angle and the words as the one open decision, and closes both gates", () => {
    const block = renderBeatBlock(BEATS.CREATIVE);
    // The two gates generate_ad refuses to render without.
    expect(block).toContain("owner_said");
    expect(block).toContain("text_owner_said");
    // The turn the failure actually happens on: a short reply to Blot's own question.
    expect(block).toContain("A REPLY TO YOUR OWN QUESTION IS NEVER A NEW JOB");
    expect(block).toContain("You make the call");
  });

  it("covers every beat the resolver can return", () => {
    // Adding a beat without guidance should fail here, not ship a silent turn.
    const covered = Object.values(BEATS).filter((b) => b !== BEATS.MANAGING);
    for (const beat of covered) expect(renderBeatBlock(beat), beat).not.toBe("");
  });
});

/**
 * ## ⚠️ THE STATUS LINE IS THE ONLY THING ON SCREEN DURING THE SLOWEST PART
 *
 * Tools yield their own labels and finish in seconds. The minutes go on the
 * reasoning BETWEEN them, which had nothing to say — so the indicator fell back
 * to a randomly cycling phrase pool. Measured 2026-09-11: median turn 42s, worst
 * 488s, which is about 160 random phrases in front of somebody deciding whether
 * this thing can think.
 */
describe("what the status line says while a beat is worked out", () => {
  it("has a line for every beat that has guidance", () => {
    // Same coverage rule as the block above, and for the same reason: a new beat
    // must not silently fall back to "Wishwashing…".
    const covered = Object.values(BEATS).filter((b) => b !== BEATS.MANAGING);
    for (const beat of covered) {
      expect(beatStatusLabel(beat), beat).toBeTruthy();
    }
  });

  /**
   * ⚠️ OUR WORDS, NOT THE MODEL'S. Streaming the model's own reasoning was built,
   * shipped and removed because it named internal tools mid-sentence and read as
   * plumbing. These say what is being decided, never how, so no tool name and no
   * snake_case may appear in one.
   */
  it("never leaks an internal tool name", () => {
    for (const beat of Object.values(BEATS)) {
      const label = beatStatusLabel(beat);
      if (!label) continue;
      expect(label, beat).not.toMatch(/_/);
      expect(label, beat).toMatch(/^[A-Z][^.]*\.\.\.$/);
    }
  });

  // MANAGING has no guidance and no line, deliberately — nothing generic is true
  // of it. Null leaves the existing fallback alone rather than inventing a claim.
  it("says nothing for the beat that has nothing to say", () => {
    expect(beatStatusLabel(BEATS.MANAGING)).toBeNull();
    expect(beatStatusLabel(null)).toBeNull();
  });
});

/**
 * ⚠️ THE OWNER'S COMPLAINT, AS A TEST: "nowhere did blot ever mention about awareness,
 * icp, and why angles are used for that specific audience."
 *
 * The bounded hold releases the diagnosis rung after two of the owner's turns whether or
 * not confirm_campaign_diagnosis ever fired. On 2026-09-11 it did not fire, so
 * buyer_thesis and awareness were both null — and BOTH clauses returned "" on null,
 * leaving the angles beat with no guidance about the person at all.
 */
describe("the angles beat always says who the ads are for", () => {
  const anglesOn = (diagnosis) => renderBeatBlock(BEATS.ANGLES, { diagnosis });

  it("tells Blot to work out the buyer when nothing was recorded", () => {
    const block = anglesOn(settled());
    expect(block).toMatch(/you have not worked this out yet/i);
    expect(block).toMatch(/who you are writing to/i);
    // ⚠️ In the SAME message. A separate turn for "here is your customer" is the
    // interrogation the ladder exists to stop.
    expect(block).toMatch(/ONE LINE, IN THE SAME MESSAGE/);
  });

  it("names the awareness question when no stage was settled", () => {
    const block = anglesOn(settled());
    expect(block).toMatch(/AWARENESS: nothing is settled/);
    // Their words, not the jargon — the owner should never have to look a term up.
    expect(block).toMatch(/Use their words, not the label/);
  });

  it("uses the real thesis when there is one, and never asks for it again", () => {
    const block = anglesOn(settled({
      buyer_thesis: {
        does_today: "pays an agency 40% of spend",
        believes: "it needs a specialist to run",
        friction: "switching mid-quarter feels risky",
        trigger: "the monthly invoice lands",
      },
      awareness: "solution_aware",
    }));
    expect(block).toMatch(/pays an agency 40% of spend/);
    expect(block).toMatch(/solution_aware/);
    expect(block).not.toMatch(/you have not worked this out yet/i);
    expect(block).not.toMatch(/AWARENESS: nothing is settled/);
  });

  it("does not claim agreement for a read nobody answered", () => {
    // ⚠️ "We agreed to target problem-aware buyers" is a false sentence when the rung
    // self-released. The clause must say so.
    const block = anglesOn({
      product_id: "p1", proposed_at: "t", bypassed_at: "t2",
      awareness: "problem_aware",
      buyer_thesis: { does_today: "nothing", believes: "it is fine", friction: "cost", trigger: "a bad month" },
    });
    expect(block).toMatch(/never confirmed it|never answered it/i);
  });
});

/**
 * ## ⚠️ THE RUNG THAT COULD ONLY PROPOSE
 *
 * `diagnosis_answered` exists because guidance that only knows how to PROPOSE will
 * propose again when the owner answers. The angles rung had no such variant, so it did
 * exactly that. Live 2026-09-12: angles put to the owner, "looks good", the same angles
 * put to them again four minutes later, and the campaign built with no angles on the
 * record at all — because the only thing that ends this rung is a tool that never fired.
 */
describe("the angles beat when they have already answered", () => {
  const block = (opts) => renderBeatBlock(BEATS.ANGLES, opts);

  it("stops proposing and records instead", () => {
    const b = block({ ownerAffirmed: true });
    expect(b).toMatch(/DO NOT PROPOSE THEM AGAIN/);
    expect(b).toMatch(/Call confirm_angles NOW/);
  });

  it("still proposes when they have not answered yet", () => {
    const b = block({ ownerAffirmed: false });
    expect(b).not.toMatch(/DO NOT PROPOSE THEM AGAIN/);
    expect(b).toMatch(/what the ads ARGUE/);
  });

  /**
   * ⚠️ AN AFFIRMATION OUTRANKS THE DESTINATION ASK. Going back to "website or instant
   * form?" at the moment they said yes to the angles is what makes the rung feel looped.
   */
  it("records rather than re-asking the lead destination", () => {
    const b = block({ ownerAffirmed: true, objective: "LEADS", diagnosis: null });
    expect(b).toMatch(/Call confirm_angles NOW/);
    expect(b).not.toMatch(/WHERE LEADS ARE CAPTURED/);
  });

  it("asks the destination first when they have NOT just answered", () => {
    const b = block({ ownerAffirmed: false, objective: "LEADS", diagnosis: null });
    expect(b).toMatch(/WHERE LEADS ARE CAPTURED/);
  });

  /** Recording is not a beat — it must carry straight on or it trades a loop for a turn. */
  it("tells it to draft the pictures in the same message", () => {
    expect(block({ ownerAffirmed: true })).toMatch(/propose_ad_scenes/);
  });
});

/**
 * ## ⚠️ THE MONEY IS ITS OWN RUNG AND IT COMES FIRST
 *
 * Three live runs in a row put the objective before the number, and twice the owner had
 * to correct it themselves. The reason the old order looked right is that every FIGURE
 * is priced for an objective — true of the pricing, false of the number. Their daily
 * spend is a plain fact they already know, and it decides which objectives are even
 * reachable: at $50/day a Sales campaign cannot approach the ~50 purchases a week Meta
 * needs to learn.
 */
describe("the budget rung comes before the objective", () => {
  const at = (over) => resolveCampaignBeat(onCampaignPath({ activeProductId: "p1", ...over }));

  it("asks the number before it will recommend anything", () => {
    expect(at({})).toBe(BEATS.BUDGET);
    expect(at({ budgetNamed: true })).toBe(BEATS.GOAL);
  });

  /**
   * ⚠️ THE PIN MUST NOT RELEASE THE ASK, or the order goes circular again: the pin is
   * written by the pricing, the pricing needs the objective, and the objective is meant
   * to come after the money.
   */
  it("is not released by a pin written for some other reason", () => {
    expect(at({ economicsPin: { product_id: "p1" } })).toBe(BEATS.BUDGET);
  });

  it("comes back for the pricing once the objective is settled", () => {
    expect(at({ budgetNamed: true, goalSettled: true })).toBe(BEATS.BUDGET);
    expect(at({ budgetNamed: true, goalSettled: true, economicsPin: { product_id: "p1" } }))
      .toBe(BEATS.DIAGNOSIS);
  });

  /** Same beat name, two jobs. Handing the pricing guidance to the ask is what recommended before anyone spoke. */
  it("asks on the way in and prices on the way back", () => {
    expect(renderBeatBlock(BEATS.BUDGET, { budgetNamed: false })).toMatch(/THE NUMBER IS STILL THE ONLY THING YOU ASK FOR/);
    expect(renderBeatBlock(BEATS.BUDGET, { budgetNamed: true })).toMatch(/THEY HAVE ALREADY NAMED IT/);
  });

  it("keeps the objective off the asking turn entirely", () => {
    const ask = renderBeatBlock(BEATS.BUDGET, { budgetNamed: false });
    expect(ask).toMatch(/NOT THIS TURN: the objective/);
    expect(ask).toMatch(/consult_budget_assessment with their daily_budget_cents and NO objective/);
  });
});

/**
 * ## ⚠️ THE OFFER IS A DECISION, NOT A LINE IN THE ANGLES MESSAGE
 *
 * It used to arrive as one clause inside the angles turn, carrying a
 * `margin_impact_pct_points` the model estimated, which `applyOfferToEconomics` fed into
 * break-even in both resolution points. A number the owner never saw set the ceiling on
 * what a sale was allowed to cost.
 */
describe("the offer gets its own rung", () => {
  const afterTheRead = (over) => resolveCampaignBeat(onCampaignPath({
    activeProductId: "p1", budgetNamed: true, goalSettled: true,
    economicsPin: { product_id: "p1" },
    diagnosis: { product_id: "p1", proposed_at: "t", settled_at: "t", outcome: "approved" },
    ...over,
  }));

  it("opens once the read is settled and closes when the offer is decided", () => {
    expect(afterTheRead({})).toBe(BEATS.OFFER);
    expect(afterTheRead({ offerSettled: true })).toBe(BEATS.ANGLES);
  });

  /**
   * ⚠️ IT CANNOT OPEN BEFORE THE READ. Discovery comes from the page audit — asking an
   * owner cold what promotion they run is the interrogation the beat machine exists to
   * avoid, and the page is read at the diagnosis.
   */
  it("waits for the page read rather than asking them cold", () => {
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, goalSettled: true,
      economicsPin: { product_id: "p1" }, diagnosis: null,
    }))).toBe(BEATS.DIAGNOSIS);
  });

  it("tells Blot to price before it recommends, and to name what it set aside", () => {
    const b = renderBeatBlock(BEATS.OFFER, {});
    expect(b).toMatch(/CALL consult_offer_options FIRST/);
    expect(b).toMatch(/the option you rejected and why/);
    expect(b).toMatch(/FULL PRICE IS A REAL ANSWER/);
    expect(b).toMatch(/call confirm_offer/);
  });

  /** Its own beat is only half the fix. The angles rung must stop re-proposing one. */
  it("stops the angles rung proposing an offer of its own", () => {
    const angles = renderBeatBlock(BEATS.ANGLES, {});
    expect(angles).toMatch(/THE OFFER IS ALREADY DECIDED AND IT IS A CONSTANT/);
    expect(angles).toMatch(/do not re-propose it/);
  });
});

/**
 * ## ⚠️ BREVITY IS A REQUIREMENT, AND THE BEAT BLOCK IS THE ONLY PLACE IT WINS
 *
 * The owner asked for 10 to 40 words per checkpoint. The tail beat block is the last
 * thing the model reads and beats the system prompt by construction, so a length rule
 * written up there loses to whatever this block says, every time.
 */
describe("how long a checkpoint may be", () => {
  it("ships the limit on every beat that has guidance", () => {
    for (const beat of [BEATS.PRODUCT, BEATS.BUDGET, BEATS.GOAL, BEATS.OFFER, BEATS.ANGLES, BEATS.PICTURES]) {
      expect(renderBeatBlock(beat, {}), beat).toMatch(/LENGTH: 25-60 words for this whole reply/);
    }
  });

  /**
   * ⚠️ NAMED, NOT DESCRIBED. The first wording said "unless it is delivering a read or a
   * build", and live on 2026-09-12 a budget verdict read itself into that exemption and
   * came back as five paragraphs with a bulleted menu of paths. An exemption the model
   * gets to interpret is not an exemption, it is a loophole.
   */
  it("names the only two beats that may run long, and closes the loophole", () => {
    const b = renderBeatBlock(BEATS.BUDGET, {});
    expect(b).toMatch(/Only the diagnosis and the build may run\s+longer/);
    expect(b).toMatch(/nothing else qualifies however much you have to say/);
    expect(b).toMatch(/no bulleted menu of paths/);
  });

  /** The goal rung has to say what actually ends it, or agreement reads as a proposal. */
  it("tells the goal rung that a quote is what closes it", () => {
    const g = renderBeatBlock(BEATS.GOAL, {});
    expect(g).toMatch(/objective_owner_said/);
    expect(g).toMatch(/leads sounds right/);
  });

  /** MANAGING renders no guidance at all, so it must not grow a length rule of its own. */
  it("stays silent on a beat with nothing to say", () => {
    expect(renderBeatBlock(BEATS.MANAGING, {})).toBe("");
  });
});

/**
 * ## ⚠️ STALE IS NOT UNKNOWN, AND A FLAG WITHOUT THE FIGURE IS NOT AN INSTRUCTION
 *
 * Live 2026-09-12: the owner named $50/day, agreed an objective, and the very next
 * sentence was "Now let's price it. What's your daily budget?" Settling the objective
 * correctly marks the budget stale, because what it BUYS changed. But the number did not
 * change, and nothing in the entire prompt ever stated it — so "they have already named
 * it" left Blot with nothing to restate and it asked again.
 */
describe("the budget number reaches the prompt", () => {
  it("names the figure on the rung that has to price it", () => {
    const b = renderBeatBlock(BEATS.BUDGET, { budgetNamed: true, budgetDisplay: "$50" });
    expect(b).toMatch(/THEIR BUDGET IS \$50 A DAY AND IT IS ALREADY ON RECORD/);
    expect(b).toMatch(/Do not ask for it/);
  });

  /** The goal rung follows the budget rung, so it must not re-open the money either. */
  it("names it on the goal rung too", () => {
    expect(renderBeatBlock(BEATS.GOAL, { budgetNamed: true, budgetDisplay: "$50" }))
      .toMatch(/THEIR BUDGET IS \$50 A DAY/);
  });

  /** Before they have said a number there is nothing to state, and asking is the job. */
  it("says nothing when no number is on record", () => {
    const b = renderBeatBlock(BEATS.BUDGET, { budgetNamed: false });
    expect(b).not.toMatch(/ALREADY ON RECORD/);
    expect(b).toMatch(/THE NUMBER IS STILL THE ONLY THING YOU ASK FOR/);
  });

  it("stays off beats that are not about money", () => {
    expect(renderBeatBlock(BEATS.ANGLES, { budgetDisplay: "$50" })).not.toMatch(/ALREADY ON RECORD/);
  });
});

/**
 * ## ⚠️ PRICING THE BUDGET IS NOT REOPENING THE CAMPAIGN
 *
 * Live 2026-09-12: Blot recommended Leads, the owner agreed, the objective settled — and
 * the pricing turn then offered "run Leads anyway, or switch to Traffic". Taking back
 * advice somebody just accepted is the circularity the beat machine exists to remove, and
 * it reads worse than the original mistake.
 */
describe("the pricing rung leaves the objective alone", () => {
  const b = () => renderBeatBlock(BEATS.BUDGET, { budgetNamed: true });

  it("refuses to put a different objective back on the table", () => {
    expect(b()).toMatch(/THE OBJECTIVE IS SETTLED AND IT IS NOT BACK ON THE TABLE/);
    expect(b()).toMatch(/do not re-argue the campaign type/);
  });

  it("names the objective in what may not happen this turn", () => {
    expect(b()).toMatch(/NOT THIS TURN: the objective, angles/);
  });

  /** A tight budget is a money problem, and its options have to stay money options. */
  it("keeps the honest options about the money", () => {
    expect(b()).toMatch(/spend more, run it knowing it stays learning-limited, or wait/);
    expect(b()).toMatch(/All three keep the campaign they agreed to/);
  });
});

/**
 * ## ⚠️ THEIR QUESTION OUTRANKS THE BEAT
 *
 * Live 2026-09-12: Blot asked the owner to describe their buyer, they replied "what do you
 * think?", and the next message opened with "I have your diagnosis recorded" and moved on.
 * Blot invented a buyer thesis, never showed it, and answered nothing. That is not a
 * memory problem — the whole transcript is in front of the model — it is this block's own
 * first line, "Advance ONE beat", winning over the one thing Blot is actually for.
 */
describe("when the owner asks Blot a question", () => {
  it("puts answering it above advancing the beat", () => {
    const b = renderBeatBlock(BEATS.DIAGNOSIS, { ownerAsked: true });
    expect(b).toMatch(/THEY ASKED YOU A QUESTION AND IT COMES FIRST/);
    expect(b).toMatch(/finish THE BEAT NAMED ABOVE in the same message, and stop there/);
    expect(b).toMatch(/never open with "I have that recorded"/);
  });

  /** Deciding for them is fine. Deciding silently is not. */
  it("requires the answer to be stated back for correction", () => {
    expect(renderBeatBlock(BEATS.DIAGNOSIS, { ownerAsked: true }))
      .toMatch(/SAY IT BACK FOR CORRECTION/);
  });

  /**
   * ⚠️ ANSWERING IS NOT A LICENCE TO RUN AHEAD. Live 2026-09-12 an answer to "what do you
   * think?" carried straight past the offer decision into the angles, and the offer
   * checkpoint never happened — a rung skipped in prose is a decision the owner never got
   * to make.
   */
  it("does not let answering turn into skipping the rungs after it", () => {
    expect(renderBeatBlock(BEATS.DIAGNOSIS, { ownerAsked: true }))
      .toMatch(/ANSWERING IS NOT A LICENCE TO RUN AHEAD/);
  });

  it("says nothing extra on an ordinary turn", () => {
    expect(renderBeatBlock(BEATS.DIAGNOSIS, {})).not.toMatch(/THEY ASKED YOU A QUESTION/);
  });

  it("rides on every beat, not just the read", () => {
    for (const beat of [BEATS.BUDGET, BEATS.GOAL, BEATS.OFFER, BEATS.ANGLES, BEATS.PICTURES]) {
      expect(renderBeatBlock(beat, { ownerAsked: true }), beat)
        .toMatch(/THEY ASKED YOU A QUESTION AND IT COMES FIRST/);
    }
  });
});

/**
 * ## ⚠️ ASKING FOR PERMISSION YOU ALREADY HAVE
 *
 * Live 2026-09-12 the owner approved a shot with "that works". The next message asked
 * "Should I draw this picture and build the rest of your campaign now?" They said "yes",
 * Blot claimed to be building without calling the tool, they typed "build it", and only
 * then did it build. Three approvals for one decision, and the middle one was false.
 */
describe("the pictures rung once they have answered", () => {
  const scene = { id: "s1", ad_index: 0 };

  it("names the two calls instead of saying act on their answer", () => {
    const b = renderBeatBlock(BEATS.PICTURES, { adScenes: [scene], ownerAffirmed: true });
    expect(b).toMatch(/call confirm_ad_scenes with their approval, then build_campaign, BOTH IN THIS MESSAGE/);
    expect(b).toMatch(/do not ask a second time/);
  });

  it("refuses to let prose stand in for the build", () => {
    expect(renderBeatBlock(BEATS.PICTURES, { adScenes: [scene], ownerAffirmed: true }))
      .toMatch(/NEVER SAY YOU ARE BUILDING UNLESS build_campaign IS CALLED IN THIS SAME MESSAGE/);
  });

  it("still just puts the shots to them the first time", () => {
    const b = renderBeatBlock(BEATS.PICTURES, { adScenes: [scene], ownerAffirmed: false });
    expect(b).not.toMatch(/BOTH IN THIS MESSAGE/);
    expect(b).toMatch(/reading them for the first time/);
  });

  /** A change request is a real second turn and must not be waved through as approval. */
  it("keeps a revision path open", () => {
    expect(renderBeatBlock(BEATS.PICTURES, { adScenes: [scene], ownerAffirmed: true }))
      .toMatch(/If they asked for a change/);
  });

  it("drafts first when no shot exists yet", () => {
    expect(renderBeatBlock(BEATS.PICTURES, { adScenes: [], ownerAffirmed: true }))
      .toMatch(/The ONE open decision is what each ad actually SHOWS/);
  });
});

/**
 * ## ⚠️ SEVEN IDENTICAL RECOMMENDATIONS IN SEVEN MESSAGES
 *
 * Live 2026-09-12 Blot recommended "full price, no offer" in every message from turn 16
 * to turn 28 while the owner said yes five times. Nothing new was said after the first
 * one, and the offer field was never written at all.
 */
describe("the offer rung says it once", () => {
  const b = () => renderBeatBlock(BEATS.OFFER, {});

  it("defines an offer as something that costs margin", () => {
    expect(b()).toMatch(/AN OFFER IS A PROMOTION THAT COSTS MARGIN/);
  });

  /** The owner's own question: is a free trial the offer? No — it is how they convert. */
  it("says plainly that a free trial is not an offer", () => {
    expect(b()).toMatch(/A FREE TRIAL, a demo, a consultation or a free quote is NOT an offer/);
    expect(b()).toMatch(/proposing it here is proposing nothing/);
  });

  it("caps full price at one sentence", () => {
    expect(b()).toMatch(/SAY IT ONCE/);
    expect(b()).toMatch(/SEVEN CONSECUTIVE MESSAGES/);
  });

  it("ends the beat on agreement rather than restating it", () => {
    expect(b()).toMatch(/IF THEY HAVE ALREADY AGREED, THE BEAT IS OVER/);
    expect(b()).toMatch(/reads as not having heard them/);
  });
});

/**
 * ## ⚠️ SHORT IS THE CEILING, SAYING WHAT YOU ARE DOING IS THE FLOOR
 *
 * Both are the owner's own words, three days apart. "Brevity is a requirement, not a style
 * note... 10-40 words per checkpoint." Then, after a run of bare questions: "i want blot to
 * surface its thinking and be more conversational and a guide... so the user doesn't have
 * to figure out what blot just did in each of blot's responses."
 *
 * They do not conflict. What made "What are you spending per day on this?" bad was never
 * its length, it was that it arrived with no frame.
 */
describe("every checkpoint carries its frame", () => {
  it("forbids opening with a bare question or a bare verdict", () => {
    for (const beat of [BEATS.BUDGET, BEATS.GOAL, BEATS.OFFER, BEATS.ANGLES, BEATS.PICTURES]) {
      const b = renderBeatBlock(beat, {});
      expect(b, beat).toMatch(/NEVER OPEN WITH A BARE QUESTION OR A BARE VERDICT/);
      expect(b, beat).toMatch(/Name the step you are on and what it is for/);
    }
  });

  /** The frame costs words, so the ceiling moved with it rather than fighting it. */
  it("leaves room for the frame inside the limit", () => {
    expect(renderBeatBlock(BEATS.GOAL, {})).toMatch(/25-60 words for this whole reply, frame included/);
  });

  it("gives the very first question they ever see its reason", () => {
    const ask = renderBeatBlock(BEATS.BUDGET, { budgetNamed: false });
    expect(ask).toMatch(/FRAME IT, THEN ASK/);
    expect(ask).toMatch(/decides which campaigns are even reachable/);
  });

  /** Framing is not an invitation to ask for more than one thing. */
  it("still asks for exactly one thing", () => {
    expect(renderBeatBlock(BEATS.BUDGET, { budgetNamed: false }))
      .toMatch(/THE NUMBER IS STILL THE ONLY THING YOU ASK FOR/);
  });
});

/**
 * ## ⚠️ A REFERENCE TO REASONING THE OWNER CANNOT SEE
 *
 * Live 2026-09-12 Blot opened the angles with "based on the buyer thesis we just aligned
 * on", and nothing about the buyer had been said out loud at any point in that
 * conversation. The owner's note: "it didnt talk about buyer at all." That sentence
 * asserts an agreement that never happened and hides the one thing they could correct.
 */
describe("the buyer gets said out loud", () => {
  const withThesis = {
    product_id: "p1", proposed_at: "t", settled_at: "t", outcome: "skipped",
    buyer_thesis: {
      does_today: "pays an agency 40% of spend",
      believes: "more creative always beats better targeting",
      friction: "nobody can judge whether the ads are good",
      trigger: "the invoice lands next to flat revenue",
    },
  };

  it("requires the thesis stated, not referred to", () => {
    const b = renderBeatBlock(BEATS.ANGLES, { diagnosis: withThesis });
    expect(b).toMatch(/SAY THE BUYER OUT LOUD IN ONE LINE BEFORE THE ANGLES/);
    expect(b).toMatch(/NEVER refer to it without stating it/);
  });

  it("names the exact sentence that went wrong", () => {
    expect(renderBeatBlock(BEATS.ANGLES, { diagnosis: withThesis }))
      .toMatch(/based on the buyer thesis we aligned on/);
  });

  it("forbids claiming alignment they never gave", () => {
    expect(renderBeatBlock(BEATS.ANGLES, { diagnosis: withThesis }))
      .toMatch(/do not say you ALIGNED on it unless they actually answered/);
  });

  /** With no thesis at all the rung already demanded it be worked out and said. */
  it("still demands a read when nothing is on record", () => {
    expect(renderBeatBlock(BEATS.ANGLES, { diagnosis: null }))
      .toMatch(/Nothing on record says who these ads are for/);
  });
});

/**
 * ## ⚠️ A BEAT THAT IS SETTLED BEFORE IT OPENS NEVER HAPPENS
 *
 * `confirm_campaign_diagnosis` predates the offer rung and settled the offer field with
 * the diagnosis's own outcome. So a diagnosis the owner approved recorded the offer as
 * agreed too, `isDecided` read true, and the ladder walked straight past the rung. Live
 * 2026-09-12 the offer was "owner_agreed" in a conversation where the owner was never
 * shown an option, never saw what was set aside, and never said a word about it.
 */
describe("the offer rung actually opens", () => {
  const afterRead = (over) => resolveCampaignBeat(onCampaignPath({
    activeProductId: "p1", budgetNamed: true, goalSettled: true,
    economicsPin: { product_id: "p1" },
    diagnosis: { product_id: "p1", proposed_at: "t", settled_at: "t", outcome: "approved" },
    ...over,
  }));

  it("opens after an approved diagnosis rather than being closed by it", () => {
    expect(afterRead({ offerSettled: false })).toBe(BEATS.OFFER);
  });

  it("closes only on a real offer decision", () => {
    expect(afterRead({ offerSettled: true })).toBe(BEATS.ANGLES);
  });
});

/**
 * ## ⚠️ A CHECKPOINT ABOUT NOTHING IS THE PADDING THIS LADDER EXISTS TO REMOVE
 *
 * The owner's own rule: "a checkpoint with nothing surprising states the call and keeps
 * moving; it stops only when the answer changes what gets built." When their page
 * advertises no promotion and they have never mentioned one, the answer is full price and
 * everybody knows it. Live 2026-09-12 the full rung ran anyway and produced seven
 * identical recommendations; once capped, Blot dealt with it by saying nothing at all and
 * jumping to the angles, so the decision went unrecorded instead of unspoken.
 */
describe("the offer rung when there is nothing to weigh", () => {
  const empty = () => renderBeatBlock(BEATS.OFFER, { nothingOnOffer: true });

  it("collapses to one clause instead of a turn", () => {
    expect(empty()).toMatch(/SAY IT IN ONE CLAUSE AND KEEP GOING/);
    expect(empty()).toMatch(/This is NOT a turn of its own/);
    expect(empty()).toMatch(/do not stop for an answer/);
  });

  /** Silence is the other failure: the brief shows full price and nobody was told why. */
  it("still requires it to be said", () => {
    expect(empty()).toMatch(/BUT SAY IT/);
    expect(empty()).toMatch(/the difference between a decision and an omission/);
  });

  it("answers the free-trial question in place", () => {
    expect(empty()).toMatch(/A FREE TRIAL IS NOT AN OFFER/);
  });

  it("opens the angles in the same message", () => {
    expect(empty()).toMatch(/THEN OPEN THE ANGLES in the same message/);
  });

  /** With something real on the table the full checkpoint is still the right answer. */
  it("keeps the real checkpoint when their page runs a promotion", () => {
    const b = renderBeatBlock(BEATS.OFFER, { nothingOnOffer: false });
    expect(b).toMatch(/CALL consult_offer_options FIRST/);
    expect(b).not.toMatch(/This is NOT a turn of its own/);
  });
});

/**
 * ## ⚠️ A RUNG THAT TELLS BLOT TO DO THE NEXT ONE HAS TO HAND OVER ITS GUIDANCE
 *
 * The collapsed offer block ends with "THEN OPEN THE ANGLES in the same message", and
 * BEAT_GUIDANCE returns exactly one block — so the angles were being written with no
 * angles guidance at all: no buyer thesis, no distinctness rule, no awareness clause. The
 * one turn that writes the angles was the one turn that knew nothing about how to.
 *
 * Caught reading the code back, not from a transcript: the output still looked plausible,
 * which is what makes a missing register worse than a wrong one.
 */
describe("the collapsed offer rung carries the angles with it", () => {
  const collapsed = (diagnosis = null, objective = null) =>
    renderBeatBlock(BEATS.OFFER, { nothingOnOffer: true, diagnosis, objective });

  it("ships the angles guidance, not just the instruction to write them", () => {
    expect(collapsed()).toMatch(/what the ads ARGUE/);
  });

  it("ships the buyer clause the angles are derived from", () => {
    expect(collapsed()).toMatch(/Nothing on record says who these ads are for/);
  });

  it("ships the awareness clause", () => {
    expect(collapsed()).toMatch(/AWARENESS:/);
  });

  /** A LEADS campaign with no destination still has to settle that before the ads argue. */
  it("picks the same angles variant the angles rung would", () => {
    const leadsNoDestination = { product_id: "p1", proposed_at: "t", settled_at: "t" };
    expect(collapsed(leadsNoDestination, "OUTCOME_LEADS")).toMatch(/WHERE LEADS ARE CAPTURED/);
  });

  it("still leads with the one clause about full price", () => {
    expect(collapsed()).toMatch(/SAY IT IN ONE CLAUSE AND KEEP GOING/);
  });
});
