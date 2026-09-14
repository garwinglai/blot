import { describe, it, expect } from "vitest";
import {
  BEATS,
  resolveCampaignBeat,
  resolveCampaignIntent,
  beatEffort,
  beatStatusLabel,
  renderBeatBlock,
  __test__,
} from "../campaignBeat";
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";

/**
 * Every rung above CREATIVE sequences a campaign build, so none of them opens until
 * someone has asked for one. The ladder tests below are about the ORDER of those rungs,
 * not about the entry condition — which has its own describe block — so they all run with
 * the campaign already asked for.
 */
const onCampaignPath = (over = {}) => ({ campaignIntent: true, ...over });

const approved = (i) => ({ ad_index: i, scene: "a shot", approved_at: "2026-09-09T00:00:00Z" });
const drafted = (i) => ({ ad_index: i, scene: "a shot", approved_at: null });

/** A diagnosis the owner answered — the only shape that lets the audit close. */
const settled = (over = {}) => ({
  product_id: "p1",
  proposed_at: "2026-09-09T00:00:00Z",
  user_turns_at_proposal: 3,
  settled_at: "2026-09-09T00:01:00Z",
  outcome: "approved",
  ...over,
});

/** Everything the ladder needs to have closed by the time the offer rung opens. */
const pastTheAudit = (over = {}) => onCampaignPath({
  activeProductId: "p1",
  budgetNamed: true,
  goalSettled: true,
  economicsPin: { product_id: "p1" },
  diagnosis: settled(),
  icpSettled: true,
  awarenessSettled: true,
  ...over,
});

describe("resolveCampaignBeat", () => {
  it("walks the ladder as the conversation fills state in", () => {
    expect(resolveCampaignBeat(onCampaignPath())).toBe(BEATS.PRODUCT);

    expect(resolveCampaignBeat(onCampaignPath({ activeProductId: "p1" }))).toBe(BEATS.BRIEF);

    // The money and the goal are one rung, so naming only one of them does not leave it.
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true,
    }))).toBe(BEATS.BRIEF);

    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, goalSettled: true,
      economicsPin: { product_id: "p1" },
    }))).toBe(BEATS.AUDIT);

    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, goalSettled: true,
      economicsPin: { product_id: "p1" }, diagnosis: settled(),
    }))).toBe(BEATS.ICP);

    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, goalSettled: true,
      economicsPin: { product_id: "p1" }, diagnosis: settled(), icpSettled: true,
    }))).toBe(BEATS.AWARENESS);

    expect(resolveCampaignBeat(pastTheAudit())).toBe(BEATS.OFFER);

    expect(resolveCampaignBeat(pastTheAudit({ offerSettled: true }))).toBe(BEATS.ANGLES);

    expect(resolveCampaignBeat(pastTheAudit({
      offerSettled: true, anglesSettled: true,
    }))).toBe(BEATS.PICTURES);
  });

  /**
   * ⚠️ diagnose_campaign HARD-REFUSES WITHOUT A PIN (`no_budget_yet`), so opening the audit
   * before the pricing buys a wasted turn and a refusal the owner sits through.
   */
  it("cannot open the audit before the budget is priced", () => {
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, goalSettled: true, economicsPin: null,
    }))).toBe(BEATS.BRIEF);
  });

  /**
   * ⚠️ THE BUYER AND THE FUNNEL ARE SEPARATE RUNGS AND THE ORDER MATTERS. Deciding how
   * much someone already knows is meaningless before deciding who they are.
   */
  it("settles who before it settles how much they already know", () => {
    const base = {
      activeProductId: "p1", budgetNamed: true, goalSettled: true,
      economicsPin: { product_id: "p1" }, diagnosis: settled(),
    };
    // Awareness agreed but no buyer yet still goes to the buyer.
    expect(resolveCampaignBeat(onCampaignPath({ ...base, awarenessSettled: true })))
      .toBe(BEATS.ICP);
  });

  it("ends the audit rung on any of the three outcomes, including a decline", () => {
    for (const outcome of ["approved", "corrected", "skipped"]) {
      expect(resolveCampaignBeat(onCampaignPath({
        activeProductId: "p1", budgetNamed: true, goalSettled: true,
        economicsPin: { product_id: "p1" }, diagnosis: settled({ outcome }),
      }))).toBe(BEATS.ICP);
    }
  });

  /** A tool the model forgets to call must not wedge the conversation forever. */
  it("releases the audit after two of the owner's turns when confirm never fires", () => {
    const held = { product_id: "p1", proposed_at: "2026-09-09T00:00:00Z", user_turns_at_proposal: 3 };
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, goalSettled: true,
      economicsPin: { product_id: "p1" }, diagnosis: held, userTurnCount: 4,
    }))).toBe(BEATS.AUDIT);
    expect(resolveCampaignBeat(onCampaignPath({
      activeProductId: "p1", budgetNamed: true, goalSettled: true,
      economicsPin: { product_id: "p1" }, diagnosis: held, userTurnCount: 6,
    }))).toBe(BEATS.ICP);
  });

  it("treats a drafted-but-unapproved set as the picture beat, and a fully approved one as the build", () => {
    expect(resolveCampaignBeat(onCampaignPath({ adScenes: [approved(0), drafted(1)] })))
      .toBe(BEATS.PICTURES);
    expect(resolveCampaignBeat(onCampaignPath({ adScenes: [approved(0), approved(1)] })))
      .toBe(BEATS.BUILD);
  });

  it("lets scenes outrank the earlier rungs", () => {
    // No product, no budget, no goal — but a shot exists, so the conversation is past them.
    expect(resolveCampaignBeat(onCampaignPath({ adScenes: [drafted(0)] }))).toBe(BEATS.PICTURES);
  });

  it("goes to review once a plan exists, whatever the scenes say", () => {
    expect(resolveCampaignBeat(onCampaignPath({
      activePlanId: "plan_1", adScenes: [drafted(0)],
    }))).toBe(BEATS.REVIEW);
  });

  it("hands live-campaign turns to the managing beat", () => {
    expect(resolveCampaignBeat(onCampaignPath({
      hasCampaignContext: true, activePlanId: "plan_1", adScenes: [drafted(0)],
    }))).toBe(BEATS.MANAGING);
  });
});

describe("the campaign ladder's entry condition", () => {
  it("treats an @-mentioned product as a PICTURE, not the start of a campaign", () => {
    expect(resolveCampaignBeat({ campaignIntent: false, activeProductId: "p1" }))
      .toBe(BEATS.CREATIVE);
  });

  it("stays on the picture even after a budget tool has written a pin", () => {
    expect(resolveCampaignBeat({
      campaignIntent: false, activeProductId: "p1",
      economicsPin: { product_id: "p1" }, budgetNamed: true, goalSettled: true,
    })).toBe(BEATS.CREATIVE);
  });

  it("says nothing at all when no campaign was asked for and no product is anchored", () => {
    expect(resolveCampaignBeat({ campaignIntent: false })).toBeNull();
  });

  it("opens the ladder the moment a campaign is genuinely asked for", () => {
    expect(resolveCampaignBeat({ campaignIntent: true, activeProductId: "p1" }))
      .toBe(BEATS.BRIEF);
  });

  it("never lets a live campaign or an existing plan be mistaken for a picture", () => {
    expect(resolveCampaignBeat({ campaignIntent: false, hasCampaignContext: true }))
      .toBe(BEATS.MANAGING);
    expect(resolveCampaignBeat({ campaignIntent: false, activePlanId: "plan_1" }))
      .toBe(BEATS.REVIEW);
  });
});

describe("resolveCampaignIntent", () => {
  const convo = (metadata) => ({ metadata });

  it("is false for a conversation where nobody has asked for a campaign", () => {
    expect(resolveCampaignIntent({ conversation: convo({ active_product_id: "p1" }) })).toBe(false);
    expect(resolveCampaignIntent({})).toBe(false);
  });

  it("is true once the build-method card has been put up or answered", () => {
    expect(resolveCampaignIntent({
      conversation: convo({ build_method: { asked_at: "2026-09-11T00:00:00Z" } }),
    })).toBe(true);
    expect(resolveCampaignIntent({
      conversation: convo({ build_method: { choice: "blot" } }),
    })).toBe(true);
  });

  it("is true for a campaign that already exists in any form", () => {
    expect(resolveCampaignIntent({ activePlanId: "plan_1" })).toBe(true);
    expect(resolveCampaignIntent({ hasCampaignContext: true })).toBe(true);
    expect(resolveCampaignIntent({ adScenes: [drafted(0)] })).toBe(true);
  });
});

describe("beatEffort", () => {
  it("reserves the deep tier for the one beat that spends money", () => {
    expect(beatEffort(BEATS.BUILD)).toBe(EFFORT_TIERS.DEEP);
    for (const beat of Object.values(BEATS)) {
      if (beat === BEATS.BUILD) continue;
      expect(beatEffort(beat)).not.toBe(EFFORT_TIERS.DEEP);
    }
  });

  it("pays for the beats whose output is real judgment", () => {
    for (const beat of [BEATS.BRIEF, BEATS.AUDIT, BEATS.ICP, BEATS.AWARENESS, BEATS.OFFER, BEATS.ANGLES]) {
      expect(beatEffort(beat)).toBe(EFFORT_TIERS.MID);
    }
  });

  it("leaves the question-only beats on base", () => {
    expect(beatEffort(BEATS.PRODUCT)).toBe(EFFORT_TIERS.BASE);
    expect(beatEffort(BEATS.REVIEW)).toBe(EFFORT_TIERS.BASE);
    expect(beatEffort(BEATS.MANAGING)).toBe(EFFORT_TIERS.BASE);
    expect(beatEffort(null)).toBe(EFFORT_TIERS.BASE);
  });
});

/**
 * ## ⚠️ THE CONTINUITY LINE IS WHY THE CONVERSATION STOPPED FEELING DISCONNECTED
 *
 * The block used to name the current beat and nothing else, so Blot could not say what
 * had just closed or what was coming. The owner: "it's like talking to someone that asks
 * or says a random thing each turn without any follow up or next step update."
 */
describe("every campaign turn knows where it sits", () => {
  const campaignBeats = __test__.PATH.map(([b]) => b);

  it("gives every step on the path a position, a back-reference and a next", () => {
    for (const beat of campaignBeats) {
      const line = __test__.continuityLine(beat);
      expect(line).toMatch(/^Step \d+ of \d+ — /);
      if (beat !== BEATS.PRODUCT) expect(line).toMatch(/Just settled: /);
    }
  });

  it("tells the last step it is the last one rather than inventing a next", () => {
    expect(__test__.continuityLine(BEATS.BUILD))
      .toMatch(/last step before anything gets built/);
    expect(__test__.continuityLine(BEATS.BUILD)).not.toMatch(/After this:/);
  });

  it("says nothing for the beats that are not on the build path", () => {
    expect(__test__.continuityLine(BEATS.MANAGING)).toBeNull();
    expect(__test__.continuityLine(BEATS.CREATIVE)).toBeNull();
    expect(__test__.continuityLine(BEATS.REVIEW)).toBeNull();
  });

  it("puts it in the rendered block", () => {
    expect(renderBeatBlock(BEATS.ICP)).toMatch(/Step 4 of 9 — who we're targeting\./);
    expect(renderBeatBlock(BEATS.ICP))
      .toMatch(/Just settled: your past campaigns and your product's landing page\./);
    expect(renderBeatBlock(BEATS.ICP)).toMatch(/After this: where in the funnel\./);
  });

  /**
   * ⚠️ THE LABEL IS WHAT BLOT REPEATS BACK. Live 2026-09-12 the brief closed "I'll run the
   * economics and audit the page" and the owner had to guess which page. A category noun
   * in this list becomes a vague promise in the reply.
   */
  it("names the audit by what it actually opens", () => {
    expect(renderBeatBlock(BEATS.BRIEF))
      .toMatch(/After this: your past campaigns and your product's landing page\./);
  });

  it("tells every beat to name the thing rather than gesture at it", () => {
    for (const beat of __test__.PATH.map(([b]) => b)) {
      const block = renderBeatBlock(beat);
      expect(block).toMatch(/Name things, do not gesture at them/);
      expect(block).toMatch(/their product's landing page rather than "the page"/);
    }
  });
});

/**
 * ## ⚠️ THE FLOW RULES REPLACED A BAN ON THE CONNECTIVE TISSUE
 *
 * The old tail read "No recap of what they just said, no restating decisions already on
 * record". It stopped padding and it also deleted every sentence that joins one turn to
 * the last, because acknowledging a decision that just landed IS restating one.
 */
describe("how a beat is allowed to sound", () => {
  const withGuidance = Object.values(BEATS).filter((b) => renderBeatBlock(b) !== "");

  it("asks every beat to pick up what was just decided and say what comes next", () => {
    for (const beat of withGuidance) {
      const block = renderBeatBlock(beat);
      expect(block).toMatch(/Open by picking up what they just decided/);
      expect(block).toMatch(/Close by saying what comes next/);
    }
  });

  /** The first fix produced "Got it. Next up:" on six consecutive turns. */
  it("forbids the stock opener that a continuity rule invites", () => {
    expect(renderBeatBlock(BEATS.AUDIT)).toMatch(/Never reuse a stock phrase/);
    expect(renderBeatBlock(BEATS.AUDIT)).toMatch(/Vary it\./);
  });

  /**
   * ⚠️ NOT "ONE QUESTION", WHICH CONTRADICTED THE BRIEF. The brief asks for the budget and
   * the goal in one message by design, and a flow rule capping every turn at one question
   * would have made the model drop half of it. The failure was never two halves of one
   * question; it was a turn asking about the budget, the pixel and the geo at once.
   */
  it("scopes the ask to this step rather than capping it at one question", () => {
    for (const beat of withGuidance) {
      const block = renderBeatBlock(beat);
      expect(block).toMatch(/Ask only what this step is for, and nothing from a later one/);
      expect(block).toMatch(/Keep it short/);
      expect(block).not.toMatch(/ask one question, not two/);
    }
  });

  /** Their question outranks the beat, on every beat, with no regex deciding when. */
  it("lets the owner ask something on any beat and get a real answer", () => {
    for (const beat of withGuidance) {
      const block = renderBeatBlock(beat);
      expect(block).toMatch(/If they ask you something, answer it properly first/);
      expect(block).toMatch(/Their question always outranks the step you are on/);
    }
  });

  it("always says the conversation outranks it", () => {
    for (const beat of withGuidance) {
      expect(renderBeatBlock(beat)).toMatch(/this is a read, not a gate/);
    }
  });

  /**
   * ## ⚠️ BLOT IS THE PROFESSIONAL AND DOES NOT ASK PERMISSION FOR ITS OWN JUDGMENT
   *
   * Live 2026-09-12 the owner gave a daily budget and a goal and the next turn ended
   * "does that sound right with you?". The rule lives in voice.js too, but the tail block
   * beats the system prompt by construction, so the closing move has to be named here.
   */
  it("tells every beat to close on the next thing, not on approval", () => {
    for (const beat of withGuidance) {
      const block = renderBeatBlock(beat);
      expect(block).toMatch(/You are the professional here/);
      expect(block).toMatch(/If a bare no would not change what you do next, it was not a question/);
    }
  });

  it("names which calls are Blot's to make rather than to put up for approval", () => {
    expect(renderBeatBlock(BEATS.AUDIT))
      .toMatch(/the objective, the structure, where in the funnel this lands, the event, the geo/);
  });

  /**
   * ⚠️ THE RATIFIER MUST NOT APPEAR AS A MODEL SENTENCE ANYWHERE BUT THE BAN ITSELF. A
   * named prohibition summons the thing, and a phrase shown twice reads as a template.
   * One prohibition in the shared flow rules, none in any individual beat.
   */
  it("bans the ratifier in exactly one place", () => {
    const hits = Object.values(__test__.BEAT_GUIDANCE)
      .filter((t) => /does that sound right|sound good\?|work for you\?/i.test(t));
    expect(hits).toEqual([]);
    expect(renderBeatBlock(BEATS.AUDIT).match(/does that sound right/gi)).toHaveLength(1);
  });
});

/**
 * ## ⚠️ THE GUIDANCE STRINGS ARE READ BY THE MODEL AND THE COMMENTS ARE NOT
 *
 * This file used to ship its own defect log inside the prompt — dates, transcript quotes,
 * "SEVEN CONSECUTIVE MESSAGES". The replies came out stilted because the model was reading
 * a post-mortem rather than a brief. The history is all still in the source, as comments,
 * where it costs nothing.
 */
describe("the prompt is a brief, not a defect log", () => {
  const guidance = Object.values(__test__.BEAT_GUIDANCE);

  it("carries no incident dates into the model's context", () => {
    for (const text of guidance) {
      expect(text).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
      expect(text).not.toMatch(/\bLive 20\d\d\b/);
    }
  });

  it("does not shout whole sentences", () => {
    for (const text of guidance) {
      // Six or more consecutive capitalised words is a sentence in caps, not an emphasis.
      expect(text).not.toMatch(/(?:\b[A-Z]{2,}\b[ ,]+){6,}/);
    }
  });

  it("stays short enough to be read as instructions", () => {
    for (const [key, text] of Object.entries(__test__.BEAT_GUIDANCE)) {
      expect(text.length, `${key} is too long to act as a brief`).toBeLessThan(2200);
    }
  });
});

describe("the brief asks before it recommends", () => {
  const block = renderBeatBlock(BEATS.BRIEF);

  /** Both halves in one message, because "what are you spending and what do you want"
   * is one question a person asks once. */
  it("asks for the money and the goal together", () => {
    expect(block).toMatch(/What can they spend a day, and what do they want more of/);
    expect(block).toMatch(/Both in one message/);
  });

  it("makes the ask impossible to skim past", () => {
    expect(block).toMatch(/put the question itself in bold/);
  });

  /**
   * ⚠️ THE OWNER'S OWN CORRECTION: "it shouldn't print the recommendations right away, it
   * should ask the user what they want, and also ask if they want a recommendation."
   */
  it("offers the recommendation rather than leading with it", () => {
    expect(block).toMatch(/offering to pick for them if they would rather/);
    expect(block).toMatch(/leading with the recommendation instead is talking at them/);
  });

  /** The recommendation itself belongs to the turn AFTER they answer. */
  it("recommends properly once they ask for one", () => {
    expect(renderBeatBlock(BEATS.BRIEF, { budgetNamed: true }))
      .toMatch(/Then do it properly: one goal/);
  });

  /**
   * ⚠️ A TOOL WITH NO INSTRUCTION IS A TOOL THAT NEVER RUNS. consult_business_model's only
   * mention anywhere in the prompt was the old GOAL rung, and merging that rung into the
   * brief deleted it. The objective went back to being recommended blind.
   */
  it("reads the pixel and past campaigns before recommending an objective", () => {
    expect(renderBeatBlock(BEATS.BRIEF, { budgetNamed: true }))
      .toMatch(/If they ask you to recommend, call consult_business_model first/);
  });

  it("still calls nothing on the asking turn", () => {
    expect(block).not.toMatch(/call consult_business_model/);
  });

  /** Every tool the ladder depends on must be named by at least one beat. */
  it("leaves no strategy tool without an instruction to call it", () => {
    const all = Object.values(__test__.BEAT_GUIDANCE).join("\n");
    for (const tool of ["consult_business_model", "consult_budget_assessment", "set_campaign_goal",
      "diagnose_campaign", "confirm_campaign_diagnosis", "consult_offer_options", "confirm_offer",
      "confirm_angles", "propose_ad_scenes", "confirm_ad_scenes", "build_campaign"]) {
      expect(all, `nothing tells Blot to call ${tool}`).toContain(tool);
    }
  });

  it("keeps the goal in the owner's words, not Meta's", () => {
    expect(block).toMatch(/sales, signups, traffic, people knowing they exist/);
  });

  /**
   * ⚠️ THE DEFECT THIS CLOSES. Live 2026-09-12 the owner said "go ahead and build it" and
   * got "let me pull the product economics and check how the business converts before I
   * size the budget", then a priced read of a $59 subscription. Nobody was asked anything.
   */
  it("calls no tools and narrates nothing on the turn it asks", () => {
    expect(block).toMatch(/CALL NO TOOLS THIS TURN/);
    expect(block).toMatch(/No "let me pull"/);
    expect(block).toMatch(/Say nothing about what you are fetching, checking or pricing/);
  });

  it("keeps the page and the pixel out of the asking turn", () => {
    expect(block).toMatch(/Leave out: .*their pixel, their page/);
  });

  it("switches to the half-done register once a number is on record", () => {
    const half = renderBeatBlock(BEATS.BRIEF, { budgetNamed: true });
    expect(half).toMatch(/They have named a number/);
    expect(half).not.toMatch(/CALL NO TOOLS THIS TURN/);
  });

  /** Both halves settled and no pin yet means this visit exists only to price them. */
  it("prices once both halves are settled, without reopening the goal", () => {
    const priced = renderBeatBlock(BEATS.BRIEF, { budgetNamed: true, goalSettled: true });
    expect(priced).toMatch(/The number and the goal are both settled/);
    expect(priced).toMatch(/Do not re-open the goal/);
    expect(priced).not.toMatch(/what do they want more of/i);
  });

  it("says the learning-phase shortfall once rather than on every later turn", () => {
    expect(renderBeatBlock(BEATS.BRIEF, { budgetNamed: true, goalSettled: true }))
      .toMatch(/say so once.*Do not raise it again on later turns/s);
  });

  it("names the figure itself so it cannot ask for it again", () => {
    expect(renderBeatBlock(BEATS.BRIEF, { budgetNamed: true, budgetDisplay: "$50" }))
      .toMatch(/Their budget is \$50 a day and it is already on record/);
  });
});

describe("the audit says what it found, not what it could not see", () => {
  const block = renderBeatBlock(BEATS.AUDIT);

  it("tells them what it is doing before it does it", () => {
    expect(block).toMatch(/Tell them what you are doing before you do it/);
  });

  /** All four states are genuinely different sentences to somebody deciding to trust this. */
  it("forks on what the account actually holds", () => {
    expect(block).toMatch(/No Meta connection/);
    expect(block).toMatch(/Connected, nothing run yet/);
    expect(block).toMatch(/Campaigns you can read/);
    expect(block).toMatch(/Campaigns too thin to plan from/);
  });

  it("offers the thin data anyway rather than dismissing it", () => {
    expect(block).toMatch(/offer it anyway/);
    expect(block).toMatch(/A gap between two of their own campaigns/);
  });

  it("settles the pixel here rather than leaving it to a later beat", () => {
    expect(block).toMatch(/Settle the pixel here too/);
  });

  it("asks for the number that would override its own estimate", () => {
    expect(renderBeatBlock(BEATS.AUDIT, { objective: "LEADS" }))
      .toMatch(/close rate, or roughly what share of leads become customers/);
    expect(renderBeatBlock(BEATS.AUDIT, { objective: "SALES" }))
      .toMatch(/what it actually cost them per sale/);
  });

  it("switches to recording once the read is on screen and unanswered", () => {
    const answered = renderBeatBlock(BEATS.AUDIT, {
      diagnosis: { proposed_at: "2026-09-09T00:00:00Z" },
    });
    expect(answered).toMatch(/You already delivered the read/);
    expect(answered).not.toMatch(/call diagnose_campaign/);
  });
});

/**
 * ⚠️ THE BEAT THE OWNER ASKED FOR BY NAME. The buyer used to be recorded silently inside
 * the diagnosis and never spoken aloud, so the thing every angle derives from was never
 * put to the person who has actually met these customers.
 */
describe("the buyer gets its own beat and real room", () => {
  const block = renderBeatBlock(BEATS.ICP);

  it("starts from what the page actually says", () => {
    expect(block).toMatch(/say who their landing page is currently written for/);
  });

  it("puts more than one specific buyer to them", () => {
    expect(block).toMatch(/two or three specific buyers/);
    expect(block).toMatch(/Not age brackets and not job titles/);
  });

  it("asks for the four things an angle can be derived from", () => {
    expect(block).toMatch(/what they do about this problem today/);
    expect(block).toMatch(/what stops them buying/);
    expect(block).toMatch(/the moment the problem actually bites/);
  });

  it("recommends one and still lets them name their own", () => {
    expect(block).toMatch(/Say which one you would pick and why/);
    expect(block).toMatch(/take a different one or describe their own/);
  });
});

describe("the funnel beat shows its working", () => {
  const block = renderBeatBlock(BEATS.AWARENESS);

  it("names what pushed the recommendation, not just the conclusion", () => {
    expect(block).toMatch(/say which of those pushed you, not just the conclusion/);
  });

  it("gives the alternative and what it costs", () => {
    expect(block).toMatch(/give them the real alternative and its price/);
  });

  /** Awareness is not targetable on Meta and the model keeps thinking it is. */
  it("refuses an ad set per stage", () => {
    expect(block).toMatch(/One cohort, not one ad set per stage/);
  });

  it("bans the jargon it cannot avoid using", () => {
    expect(block).toMatch(/explain it in the same sentence/);
  });
});

describe("the offer beat", () => {
  const block = renderBeatBlock(BEATS.OFFER);

  it("prices before it recommends, and names what it set aside", () => {
    expect(block).toMatch(/Call consult_offer_options first/);
    expect(block).toMatch(/the one you set aside and why/);
  });

  /** A free trial is how the business already sells, so proposing it proposes nothing. */
  it("says what an offer is not", () => {
    expect(block).toMatch(/A free trial, a demo or a free quote is not an offer/);
  });

  it("keeps full price on the table as a real answer", () => {
    expect(block).toMatch(/Full price is a real answer/);
  });

  it("asks for a margin nobody stated rather than assuming one", () => {
    expect(block).toMatch(/If the tool says a cost is unconfirmed, ask for it/);
  });
});

describe("the angles beat", () => {
  const block = renderBeatBlock(BEATS.ANGLES);

  it("sizes the test to the budget before proposing anything", () => {
    expect(block).toMatch(/how many are worth testing at their budget/);
  });

  /** The owner asked for the category on every angle so the reasoning is legible. */
  it("names the category of every angle it proposes", () => {
    expect(block).toMatch(/pain led, benefit led, proof or review led, before and after, objection, comparison/);
  });

  it("defines what makes two angles different, because it used to just demand it", () => {
    expect(block).toMatch(/the REASON A PERSON BUYS is different, not when the sentence is/);
    expect(block).toMatch(/Cheaper than an agency/);
  });

  it("requires every angle to trace back to something real", () => {
    expect(block).toMatch(/their page, their reviews, their past results, or something they told you/);
  });

  it("keeps the offer a constant rather than one of the variables", () => {
    expect(block).toMatch(/The offer is a constant across every ad/);
  });

  it("derives the angles from the buyer thesis when one is on record", () => {
    const withThesis = renderBeatBlock(BEATS.ANGLES, {
      diagnosis: settled({
        awareness: "solution_aware",
        buyer_thesis: {
          does_today: "runs the ads themselves between other jobs",
          believes: "an agency is the only way to get better",
          friction: "every agency wants $3k a month",
          trigger: "a launch week they cannot babysit",
        },
      }),
    });
    expect(withThesis).toMatch(/Does today: runs the ads themselves/);
    expect(withThesis).toMatch(/Each angle attacks exactly one of the four above/);
    expect(withThesis).toMatch(/They have seen this and it stands/);
  });

  it("will not let an unconfirmed thesis be called agreed", () => {
    const unconfirmed = renderBeatBlock(BEATS.ANGLES, {
      diagnosis: { buyer_thesis: { does_today: "x" }, awareness: "problem_aware" },
    });
    expect(unconfirmed).toMatch(/they never confirmed it/);
    expect(unconfirmed).not.toMatch(/They have seen this and it stands/);
  });

  /** An empty thesis used to silence the clause entirely, so angles were written for nobody. */
  it("never presents an empty scaffold as a worked-out buyer", () => {
    const none = renderBeatBlock(BEATS.ANGLES);
    expect(none).toMatch(/not on record, and the angles cannot be written without it/);
    expect(none).toMatch(/One line, in this message/);
  });

  it("puts the lead destination ahead of the angles on a LEADS campaign", () => {
    expect(renderBeatBlock(BEATS.ANGLES, { objective: "OUTCOME_LEADS" }))
      .toMatch(/where the leads land/);
  });

  it("stops asking where leads go once the audit settled it", () => {
    expect(renderBeatBlock(BEATS.ANGLES, {
      objective: "LEADS", diagnosis: settled({ lead_destination: "WEBSITE" }),
    })).not.toMatch(/where the leads land/);
  });

  it("records rather than re-asking once they have answered", () => {
    const answered = renderBeatBlock(BEATS.ANGLES, {
      objective: "LEADS", ownerAffirmed: true,
    });
    expect(answered).toMatch(/Do not propose them again/);
    expect(answered).not.toMatch(/where the leads land/);
  });
});

describe("the pictures beat", () => {
  it("drafts before it reviews when no shot exists yet", () => {
    const undrafted = renderBeatBlock(BEATS.PICTURES, { adScenes: [] });
    expect(undrafted).toMatch(/stage a shot for every angle they agreed, in one pass/);
    expect(undrafted).toMatch(/propose_ad_scenes/);
  });

  it("reviews once the shots are saved", () => {
    expect(renderBeatBlock(BEATS.PICTURES, { adScenes: [drafted(0)] }))
      .toMatch(/whether they are right/);
  });

  it("stops re-describing the shots once they have answered", () => {
    const answered = renderBeatBlock(BEATS.PICTURES, {
      adScenes: [drafted(0)], ownerAffirmed: true,
    });
    expect(answered).toMatch(/Do not describe the shots again/);
  });
});

/**
 * ⚠️ THE MOMENT THAT DID NOT EXIST. Everything was agreed one rung at a time and then
 * built, with no point where the whole strategy was on screen for a last look.
 */
describe("the final read before anything is built", () => {
  const block = renderBeatBlock(BEATS.BUILD);

  it("writes the whole plan back as prose rather than a card", () => {
    expect(block).toMatch(/in prose, formatted so it is easy to scan but not as a card/);
  });

  it("covers every decision they made", () => {
    for (const part of [/budget and the goal/, /what the audit turned up/, /who this is for/,
      /where in the funnel/, /the offer/, /each angle/, /what each ad shows/]) {
      expect(block).toMatch(part);
    }
  });

  it("states the bet and what would kill it", () => {
    expect(block).toMatch(/the bet, in one sentence/);
    expect(block).toMatch(/what would make you kill it/);
  });

  it("says plainly that nothing is built yet", () => {
    expect(block).toMatch(/nothing is built yet/);
    expect(block).toMatch(/last look before you spend anything/);
  });

  it("builds only once they say go", () => {
    const go = renderBeatBlock(BEATS.BUILD, { ownerAffirmed: true });
    expect(go).toMatch(/Call build_campaign once/);
    expect(go).not.toMatch(/Write the whole plan back/);
  });
});

describe("the standalone picture path", () => {
  const block = renderBeatBlock(BEATS.CREATIVE);

  it("forbids, by name, the campaign topics that hijacked a request for a picture", () => {
    expect(block).toMatch(/Leave out the budget, break-even, margin, cost per sale/);
    expect(block).toMatch(/that is the signal not to call it/);
  });

  it("names the angle and the words as the one open decision", () => {
    expect(block).toMatch(/Recommend the angle and quote the exact words/);
  });
});

describe("what the status line says while a beat is worked out", () => {
  it("has a line for every beat that has guidance", () => {
    for (const beat of Object.values(BEATS)) {
      if (beat === BEATS.MANAGING) continue;
      expect(beatStatusLabel(beat), `no status line for ${beat}`).toBeTruthy();
    }
  });

  /** These are shown to the owner, so an internal name leaking here is a bug report. */
  it("never leaks an internal tool name", () => {
    for (const beat of Object.values(BEATS)) {
      const label = beatStatusLabel(beat);
      if (!label) continue;
      expect(label).not.toMatch(/_|consult_|confirm_|diagnose_|propose_|build_campaign/);
    }
  });

  it("says nothing for the beat that has nothing to say", () => {
    expect(beatStatusLabel(BEATS.MANAGING)).toBeNull();
    expect(beatStatusLabel(null)).toBeNull();
  });
});

describe("renderBeatBlock coverage", () => {
  it("covers every beat the resolver can return", () => {
    for (const beat of Object.values(BEATS)) {
      if (beat === BEATS.MANAGING) continue;
      expect(renderBeatBlock(beat), `no block for ${beat}`).not.toBe("");
      expect(renderBeatBlock(beat)).toMatch(new RegExp(`\\[THIS TURN — ${beat}\\]`));
    }
  });

  /** The managing path has its own discipline block, and an unknown beat should stay quiet. */
  it("stays silent where it has nothing to add", () => {
    expect(renderBeatBlock(BEATS.MANAGING)).toBe("");
    expect(renderBeatBlock(null)).toBe("");
    expect(renderBeatBlock("not_a_beat")).toBe("");
  });

  it("does not let the objective leak into a beat that is not about it", () => {
    expect(renderBeatBlock(BEATS.PRODUCT, { objective: "LEADS" }))
      .not.toMatch(/where the leads land/);
  });

  it("keeps the budget figure off beats that are not about money", () => {
    expect(renderBeatBlock(BEATS.ANGLES, { budgetDisplay: "$50" }))
      .not.toMatch(/already on record/);
  });
});
