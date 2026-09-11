import { describe, it, expect } from "vitest";
import {
  CAMPAIGN_DIAGNOSIS_KEY,
  DIAGNOSIS_HOLD_TURNS,
  readCampaignDiagnosis,
  diagnosisSettled,
  diagnosisWasAgreed,
  diagnosisHeldTooLong,
  countUserTurns,
  persistDiagnosisFacts,
  settleCampaignDiagnosis,
  bypassCampaignDiagnosis,
} from "../campaignDiagnosis";
import { buildDiagnosisFacts } from "../diagnosisFacts";
import { renderDiagnosisStateBlock } from "../renderDiagnosisState";

/**
 * A Supabase double shaped like the real one: metadata round-trips through the row, so
 * a write that clobbers a sibling key shows up as a failing assertion rather than as a
 * production bug nobody notices until a build loses its economics pin.
 */
function sb(initialMeta = {}) {
  const state = { metadata: { ...initialMeta } };
  const calls = { updates: 0 };
  const api = {
    from() { return api; },
    select() { return api; },
    eq() { return api; },
    maybeSingle() { return Promise.resolve({ data: { metadata: state.metadata }, error: null }); },
    update(patch) {
      calls.updates += 1;
      state.metadata = patch.metadata;
      return { eq: () => ({ eq: () => Promise.resolve({ error: null }) }) };
    },
  };
  return { api, state, calls };
}

/** A double whose write always fails — the branch that must NOT read as agreement. */
function brokenSb(initialMeta = {}) {
  const api = {
    from() { return api; },
    select() { return api; },
    eq() { return api; },
    maybeSingle() { return Promise.resolve({ data: { metadata: initialMeta }, error: null }); },
    update() { return { eq: () => ({ eq: () => Promise.resolve({ error: { message: "down" } }) }) }; },
  };
  return api;
}

const ARGS = { userId: "u1", conversationId: "c1" };

describe("readCampaignDiagnosis", () => {
  it("is scoped to the product, like the economics pin", () => {
    // ⚠️ A page audit, an awareness call and an offer for product A say nothing about
    // product B. Without this, switching products has Blot cite a landing page it never
    // opened for the thing it is now selling.
    const conversation = {
      metadata: { [CAMPAIGN_DIAGNOSIS_KEY]: { product_id: "p1", proposed_at: "t" } },
    };
    expect(readCampaignDiagnosis(conversation, { productId: "p1" })).toBeTruthy();
    expect(readCampaignDiagnosis(conversation, { productId: "p2" })).toBeNull();
    expect(readCampaignDiagnosis(conversation, {})).toBeNull();
  });

  it("ignores a record that was never proposed", () => {
    const conversation = { metadata: { [CAMPAIGN_DIAGNOSIS_KEY]: { product_id: "p1" } } };
    expect(readCampaignDiagnosis(conversation, { productId: "p1" })).toBeNull();
  });

  it("is safe on an empty conversation", () => {
    expect(readCampaignDiagnosis(null, { productId: "p1" })).toBeNull();
    expect(readCampaignDiagnosis({}, { productId: "p1" })).toBeNull();
  });
});

describe("ending the rung", () => {
  it("counts all three answers as settled, including a decline", () => {
    // Declining has to end the rung in STATE. Otherwise the next turn re-proposes the
    // thing they just waved off, which is the most irritating failure a chat can have.
    for (const outcome of ["approved", "corrected", "skipped"]) {
      expect(diagnosisSettled({ settled_at: "t", outcome }), outcome).toBe(true);
    }
  });

  it("counts a bypass as over, but never as agreed", () => {
    // ⚠️ THE DISTINCTION THAT KEEPS BLOT HONEST. The beat is finished; nobody agreed.
    const bypassed = { proposed_at: "t", bypassed_at: "t2" };
    expect(diagnosisSettled(bypassed)).toBe(true);
    expect(diagnosisWasAgreed(bypassed)).toBe(false);
  });

  it("refuses to call a self-released hold agreed", () => {
    const held = { proposed_at: "t", user_turns_at_proposal: 1 };
    expect(diagnosisWasAgreed(held)).toBe(false);
  });

  it("releases after the owner's second turn, not their first", () => {
    // Releasing on the first would mark the diagnosis unagreed on the very message
    // agreeing to it — the turn they answer IS a user turn.
    const d = { proposed_at: "t", user_turns_at_proposal: 4 };
    expect(diagnosisHeldTooLong(d, { userTurnCount: 5 })).toBe(false);
    expect(diagnosisHeldTooLong(d, { userTurnCount: 4 + DIAGNOSIS_HOLD_TURNS })).toBe(true);
  });

  it("holds rather than skips when the record is malformed", () => {
    // The failure that costs a re-read is cheaper than the one that silently skips the
    // whole strategy beat.
    expect(diagnosisHeldTooLong({ proposed_at: "t" }, { userTurnCount: 99 })).toBe(false);
    expect(diagnosisHeldTooLong(null, { userTurnCount: 99 })).toBe(false);
  });

  it("stops counting once it is settled", () => {
    const d = { proposed_at: "t", user_turns_at_proposal: 1, settled_at: "t2", outcome: "approved" };
    expect(diagnosisHeldTooLong(d, { userTurnCount: 99 })).toBe(false);
  });
});

describe("countUserTurns", () => {
  it("counts only the owner's own messages", () => {
    const history = [
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" },
      { role: "user", content: "again" },
    ];
    expect(countUserTurns(history)).toBe(2);
    expect(countUserTurns(null)).toBe(0);
  });
});

describe("persisting", () => {
  it("leaves sibling metadata alone", async () => {
    // ⚠️ economics_pin lives beside this. A write that replaces metadata wholesale
    // would drop the pin and re-open the budget beat on the next turn.
    const { api, state } = sb({ economics_pin: { product_id: "p1" }, mode: "plan" });
    await persistDiagnosisFacts({
      ...ARGS, supabase: api, productId: "p1", facts: { a: 1 },
      mustNotClaim: ["nope"], firstCampaign: true, proposedAtIso: "t", userTurnCount: 3,
    });
    expect(state.metadata.economics_pin).toEqual({ product_id: "p1" });
    expect(state.metadata.mode).toBe("plan");
    expect(state.metadata[CAMPAIGN_DIAGNOSIS_KEY].proposed_at).toBe("t");
  });

  it("mirrors in memory so the rest of the turn sees it", async () => {
    const { api } = sb();
    const conversation = { metadata: {} };
    await persistDiagnosisFacts({
      ...ARGS, supabase: api, conversation, productId: "p1",
      facts: {}, mustNotClaim: [], proposedAtIso: "t", userTurnCount: 1,
    });
    expect(readCampaignDiagnosis(conversation, { productId: "p1" })).toBeTruthy();
  });

  it("re-opens the rung when a fresh read is proposed", async () => {
    // A stale yes must not approve a read the owner never saw.
    const { api, state } = sb({
      [CAMPAIGN_DIAGNOSIS_KEY]: { product_id: "p1", proposed_at: "old", settled_at: "old", outcome: "approved" },
    });
    await persistDiagnosisFacts({
      ...ARGS, supabase: api, productId: "p1", facts: {}, mustNotClaim: [],
      proposedAtIso: "new", userTurnCount: 5,
    });
    expect(state.metadata[CAMPAIGN_DIAGNOSIS_KEY].settled_at).toBeNull();
    expect(state.metadata[CAMPAIGN_DIAGNOSIS_KEY].outcome).toBeNull();
  });

  it("reports a failed write instead of pretending it saved", async () => {
    // The caller must never treat this as agreement — the rung would end on a save
    // that did not happen.
    const res = await settleCampaignDiagnosis({
      ...ARGS, supabase: brokenSb(), outcome: "approved", settledAtIso: "t",
    });
    expect(res.persisted).toBe(false);
    expect(res.skipped).toBe("write_failed");
  });

  it("refuses an outcome it does not recognise", async () => {
    const { api, calls } = sb();
    const res = await settleCampaignDiagnosis({ ...ARGS, supabase: api, outcome: "vibes" });
    expect(res.persisted).toBe(false);
    expect(calls.updates).toBe(0);
  });

  it("distinguishes 'they said nothing' from 'they cleared it'", async () => {
    // ⚠️ offer: null is a REAL decision — full price, do not re-propose one. Omitting
    // the field means they never mentioned it and whatever stands should stand.
    const { api, state } = sb({ [CAMPAIGN_DIAGNOSIS_KEY]: { product_id: "p1", proposed_at: "t", offer: "10% off" } });
    await settleCampaignDiagnosis({ ...ARGS, supabase: api, outcome: "approved", settledAtIso: "t2" });
    expect(state.metadata[CAMPAIGN_DIAGNOSIS_KEY].offer).toBe("10% off");

    await settleCampaignDiagnosis({ ...ARGS, supabase: api, outcome: "corrected", offer: null, settledAtIso: "t3" });
    expect(state.metadata[CAMPAIGN_DIAGNOSIS_KEY].offer).toBeNull();
  });

  it("never lets a bypass claim an approval", async () => {
    const { api, state } = sb({ [CAMPAIGN_DIAGNOSIS_KEY]: { product_id: "p1", proposed_at: "t" } });
    await bypassCampaignDiagnosis({ ...ARGS, supabase: api, bypassedAtIso: "t2" });
    const rec = state.metadata[CAMPAIGN_DIAGNOSIS_KEY];
    expect(rec.bypassed_at).toBe("t2");
    expect(rec.settled_at).toBeUndefined();
    expect(rec.outcome).toBeUndefined();
  });
});

/**
 * ⚠️ THE CONTRACT TEST, AND THE REASON buildDiagnosisFacts IS A SEPARATE PURE MODULE.
 *
 * These feed the BUILDER's literal output to the RENDERER. Hand-writing a fixture here
 * would test that a shape can be invented — which is exactly how the awareness feature
 * died: a test fed the reader an `awareness_level` key no writer ever produced, stayed
 * green for months, and the feature was dead the whole time.
 */
describe("the facts a diagnosis is built from reach the block that renders them", () => {
  const audit = {
    status: "ok",
    url: "https://example.com/leo-bed",
    page_type: "product page",
    verdict: "fix_first",
    summary: "Strong photos, buried price.",
    findings: [{ issue: "The price is below three scrolls of lifestyle imagery" }],
    speed: { paid: { lab: { largest_contentful_paint_ms: 4800 } } },
  };
  const pin = {
    objective: "SALES",
    objective_origin: "blot_inferred",
    projected_cpa_range_cents: { low: 4000, mid: 5000, high: 6000 },
    projected_confidence: "low",
    projected_source: "category_funnel",
  };
  const product = { price_cents: 12000, aov_cents: 14000, margin_percent: 60, product_type: "physical_product" };

  const built = buildDiagnosisFacts({
    audit,
    auditCreatedAt: "2026-09-09T10:00:00Z",
    nowIso: "2026-09-09T13:00:00Z",
    pin,
    pixelState: "nothing_to_map",
    product,
    reviewCount: 0,
    priorCampaignCount: 0,
    dailyBudgetCents: 45000,
    currency: "USD",
  });

  const block = renderDiagnosisStateBlock({
    product_id: "p1",
    proposed_at: "2026-09-09T13:00:00Z",
    settled_at: "2026-09-09T13:05:00Z",
    outcome: "approved",
    awareness: "problem_aware",
    facts: built.facts,
    must_not_claim: built.must_not_claim,
    first_campaign: built.first_campaign,
  });

  it("renders the page verdict the builder produced, with its age", () => {
    expect(block).toContain("product page");
    expect(block).toContain("fix_first");
    expect(block).toContain("3 hours ago");
  });

  it("labels a slow page by Chrome's thresholds, not ones we invented", () => {
    // 4.8s LCP is past Chrome's 4s "poor" line.
    expect(built.facts.page.speed_label).toMatch(/badly/);
    expect(block).toMatch(/loads badly/);
  });

  it("carries the money line through in real money, not cents", () => {
    // Break-even keys on AOV, not unit price: $140 at 60% margin = $84. Whole amounts
    // render without trailing zeros, which is formatMoney's default across the app.
    expect(built.facts.money.break_even_cpa_display).toBe("$84");
    expect(built.facts.money.projected_cpa_display).toBe("$50");
    expect(block).toContain("$84");
    expect(block).toContain("$50");
    // ⚠️ Break-even used the $140 order value, NOT the $120 unit price. Collapsing the
    // two is a known bug class here — they are different halves of the trade.
    expect(built.facts.money.break_even_cpa_display).not.toBe("$72");
  });

  it("answers 'how long do we test' with arithmetic instead of a reflex 14 days", () => {
    // $450/day against a $50 projection buys 9 conversions a day; 50 events is ~6 days.
    expect(built.facts.money.days_to_read).toBe("about 6 days");
    expect(block).toMatch(/Days before this test can be read: about 6 days/);
  });

  it("says the objective was Blot's own read, not the owner's choice", () => {
    // ⚠️ This is what the deleted .default("SALES") used to hide. The pin now records
    // how the objective got there, and the tail block says so in words.
    expect(block).toMatch(/YOUR read of how the business makes money, not their words/);
  });

  it("refuses reviews that do not exist, in the block that survives the turn", () => {
    // The angles beat is instructed to mine reviews. review_summary is empty on 13 of
    // 13 products, so on this account that instruction has nothing behind it.
    expect(block).toMatch(/MUST NOT CLAIM/);
    expect(block).toMatch(/there are none on file/);
  });

  it("refuses a pixel sentence whenever a card is not on screen", () => {
    // An owner with no Meta account was pointed at a pixel card four times in sixteen
    // minutes. There was no card any of those times, and he stopped replying.
    expect(block).toMatch(/nothing for the user to do and no card/);
  });

  it("always refuses the brand record's pain points, populated or not", () => {
    // ⚠️ NOT CONDITIONAL. One live branding row (an Atlanta event studio) carries an
    // activewear brand's pain points. Non-empty is not evidence of being theirs.
    expect(block).toMatch(/pain points or who their buyer is/);
  });

  /**
   * ⚠️ THE WORDING NARROWED BECAUSE THE CHECK WIDENED. It used to say "FIRST campaign
   * for this product", derived from `product_learnings` alone — a table holding only
   * campaigns Blot itself ran. Every owner arriving with their own Meta history read
   * as a first-timer, and that is the line that made Blot ask "have you run ads
   * before?" over an account carrying a campaign that spent $345.47 for one lead.
   * Both sources have to be empty before the claim is true.
   */
  it("claims no history only when BOTH Blot and their Meta account are empty", () => {
    expect(built.first_campaign).toBe(true);
    expect(block).toMatch(/nothing for this product in Blot, and nothing on their Meta account/);
  });

  it("does not print the buyer, because nothing here has met them", () => {
    expect(block).not.toMatch(/target audience/i);
  });
});

/**
 * The owner's own Meta history, from the builder through to the rendered block.
 *
 * ⚠️ THE FIXTURE IS THE REAL CACHED SHAPE, lifted from
 * conversations.metadata.strategist_cache.past_meta_ad_sets.data — nested
 * `performance` and `dates_active` objects with cents fields, exactly as
 * loadPastMetaAdSets returns them. A reader tested against an invented shape is how
 * the awareness feature stayed green for months while being dead.
 */
describe("their own past Meta results reach the diagnosis", () => {
  const PAST_AD_SETS = [
    {
      campaign_name: "Blot | Leads | Prospecting | 2026-08",
      dates_active: { days_active: 21, start: "2026-08-20T02:57:38-0700", end: null },
      performance: {
        spend_cents: 34547, conversions: 1, cost_per_event_cents: 34547,
        event_type: "lead", killed_in_learning: true, learning_phase_exited: false,
      },
    },
    {
      campaign_name: "Meta | Lead [Managed by Ryze]",
      dates_active: { days_active: 5, start: "2026-09-05T03:49:05-0700", end: null },
      performance: {
        spend_cents: 2471, conversions: 5, cost_per_event_cents: 494,
        event_type: "lead", killed_in_learning: true, learning_phase_exited: false,
      },
    },
    // No spend: never delivered, so it says nothing and must not be counted.
    { campaign_name: "Draft never launched", performance: { spend_cents: 0 } },
  ];

  const built = buildDiagnosisFacts({
    audit: null,
    pin: null,
    product: null,
    reviewCount: 0,
    priorCampaignCount: 0,
    pastAdSets: PAST_AD_SETS,
    currency: "USD",
    nowIso: "2026-09-10T12:00:00.000Z",
  });
  const block = renderDiagnosisStateBlock({
    product_id: "p1",
    proposed_at: "2026-09-10T11:00:00.000Z",
    settled_at: "2026-09-10T11:30:00.000Z",
    outcome: "approved",
    facts: built.facts,
    must_not_claim: built.must_not_claim,
    first_campaign: built.first_campaign,
  });

  it("stops calling an owner with Meta history a first-timer", () => {
    expect(built.first_campaign).toBe(false);
    expect(block).not.toMatch(/nothing on their Meta account/);
  });

  it("counts only ad sets that actually spent", () => {
    expect(built.facts.past_performance.count).toBe(2);
    expect(built.facts.past_performance.total_spend_display).toBe("$370.18");
  });

  /**
   * ⚠️ THIS USED TO ASSERT THE OPPOSITE, AND THE OPPOSITE WAS THE BUG.
   *
   * The old selector sorted by cost per result descending and spoke the top three, so
   * the campaign Blot planned from was by construction the most expensive failure on
   * the account. On 2026-09-11 that was this fixture's first row: $345.47 for ONE
   * lead, which Blot then described to the owner as "the last leads campaign you ran"
   * — a recency claim about a selection made on cost. One conversion is not a cost per
   * lead, and no amount of ranking makes it one.
   */
  it("refuses to plan from one conversion, however expensive it was", () => {
    const past = built.facts.past_performance;
    expect(past.used_count).toBe(0);
    expect(past.reliability).toBe("thin");
    const [worst] = past.set_aside;
    expect(worst.campaign).toBe("Blot | Leads | Prospecting | 2026-08");
    expect(worst.why).toMatch(/1 result, too few to average/);
  });

  it("drops the $24 five-day run for spend AND duration, naming both", () => {
    const thin = built.facts.past_performance.set_aside
      .find((r) => r.campaign === "Meta | Lead [Managed by Ryze]");
    expect(thin.why).toMatch(/under the \$50/);
    expect(thin.why).toMatch(/ran 5 days, less than one learning week/);
  });

  /** The owner's own ask: history found, none of it used, always said out loud. */
  it("makes Blot say out loud that it is planning from none of them", () => {
    expect(built.facts.past_performance.found_but_unused).toBe(true);
    expect(block).toMatch(/PLANNING FROM NONE OF THEIR 2 PAST CAMPAIGNS/);
    expect(block).toMatch(/YOU MUST SAY SO IN THIS MESSAGE/);
  });

  /** Set aside is not the same as hidden — the numbers ride along with the reason. */
  it("keeps their real numbers on the set-aside lines so the call can be checked", () => {
    expect(block).toMatch(/THEIR OWN PAST META RESULTS/);
    expect(block).toContain("$345.47 per lead");
    expect(block).toContain("died in the learning phase");
    expect(block).toContain("Blot | Leads | Prospecting | 2026-08");
  });

  /** The exact turn that produced the complaint: Blot asked what it already knew. */
  it("forbids asking whether they have run ads before", () => {
    expect(block).toMatch(/Do NOT ask whether they have run ads before/);
  });

  it("says nothing at all when the account has no history", () => {
    const none = buildDiagnosisFacts({
      audit: null, pin: null, product: null, reviewCount: 0,
      priorCampaignCount: 0, pastAdSets: [], currency: "USD",
      nowIso: "2026-09-10T12:00:00.000Z",
    });
    expect(none.first_campaign).toBe(true);
    expect(none.facts.past_performance.count).toBe(0);
  });

  it("does not throw when the loader returned nothing at all", () => {
    expect(() => buildDiagnosisFacts({ pastAdSets: null })).not.toThrow();
    expect(buildDiagnosisFacts({ pastAdSets: null }).facts.past_performance.count).toBe(0);
  });
});

describe("renderDiagnosisStateBlock", () => {
  it("says nothing before a diagnosis exists", () => {
    expect(renderDiagnosisStateBlock(null)).toBe("");
    expect(renderDiagnosisStateBlock({})).toBe("");
  });

  /**
   * ⚠️ TWO DIFFERENT UNANSWERED STATES, and they need different sentences.
   *
   * While the rung is still OPEN, the useful thing to say is "go and settle it" — live
   * 2026-09-10 Blot asked its question, the owner answered, and Blot opened the angles
   * without ever calling confirm_campaign_diagnosis, so the awareness call, the offer
   * and the lead destination were all lost. This block renders every turn, which is the
   * one thing the beat guidance cannot do, because the beat moves on.
   *
   * Once it has been BYPASSED the rung is over and there is nothing left to prompt for.
   * The only job then is to stop Blot claiming an agreement it never got.
   */
  it("tells Blot to settle a read the owner has answered but nothing recorded", () => {
    const block = renderDiagnosisStateBlock({ proposed_at: "t", awareness: "unaware" });
    expect(block).toMatch(/PROPOSED AND UNANSWERED IN STATE/);
    expect(block).toMatch(/call confirm_campaign_diagnosis NOW/);
    // It must still forbid claiming agreement while it is unrecorded.
    expect(block).toMatch(/never say they agreed to it/);
  });

  it("stops prompting once the rung was bypassed, but keeps the honesty rule", () => {
    const block = renderDiagnosisStateBlock({ proposed_at: "t", bypassed_at: "t2", awareness: "unaware" });
    expect(block).toMatch(/NOT AGREED/);
    expect(block).toMatch(/nobody decided anything/);
    // No point asking for a tool call on a rung the conversation has left.
    expect(block).not.toMatch(/call confirm_campaign_diagnosis NOW/);
  });

  it("says plainly when the page could not be read", () => {
    // Silence reads as a clean bill of health, and an owner told nothing assumes it passed.
    const block = renderDiagnosisStateBlock({
      proposed_at: "t", facts: { page: { ok: false, url: "https://x.com" } },
    });
    expect(block).toMatch(/could NOT be read/);
    expect(block).toMatch(/do not describe what is on it/);
  });

  it("records a deliberate no-offer so it is not proposed again", () => {
    const block = renderDiagnosisStateBlock({
      proposed_at: "t", settled_at: "t2", outcome: "approved", offer: null,
    });
    expect(block).toMatch(/No offer\. Full price\. Do not re-propose one\./);
  });
});

/**
 * ⚠️ THE REGRESSION THAT MADE BLOT REPEAT ITSELF FOUR TIMES.
 *
 * persistDiagnosisFacts re-stamped `proposed_at` and `user_turns_at_proposal` on every
 * call, and the DIAGNOSIS beat tells Blot to call diagnose_campaign first thing on a
 * diagnosis turn. So the hold could never expire: beat says diagnosis, tool runs, clock
 * resets, next turn says diagnosis again.
 *
 * Live 2026-09-11 conversation fe21f5f8: four diagnosis deliveries, "I read your landing
 * page" four times, Meta's fifty conversions in three consecutive messages, and the
 * surviving record claiming it was proposed at user turn seven.
 */
describe("the bounded hold cannot be reset by re-proposing", () => {
  it("keeps the original clock when a proposal is still open", async () => {
    const { api, state } = sb();
    const conversation = { metadata: {} };
    const base = {
      supabase: api, ...ARGS, conversation, productId: "p1",
      facts: { a: 1 }, mustNotClaim: [], firstCampaign: false,
    };

    await persistDiagnosisFacts({ ...base, proposedAtIso: "2026-09-11T21:21:00Z", userTurnCount: 4 });
    // Three more calls, exactly as the live loop made them.
    await persistDiagnosisFacts({ ...base, facts: { a: 2 }, proposedAtIso: "2026-09-11T21:23:00Z", userTurnCount: 5 });
    await persistDiagnosisFacts({ ...base, facts: { a: 3 }, proposedAtIso: "2026-09-11T21:25:00Z", userTurnCount: 6 });

    const rec = state.metadata[CAMPAIGN_DIAGNOSIS_KEY];
    expect(rec.proposed_at).toBe("2026-09-11T21:21:00Z");
    expect(rec.user_turns_at_proposal).toBe(4);
    // The facts still REPLACE — a fresh read must not leave a stale verdict underneath.
    expect(rec.facts).toEqual({ a: 3 });

    // And the hold now actually expires, which is the whole point.
    expect(diagnosisHeldTooLong(rec, { userTurnCount: 6 })).toBe(true);
  });

  it("a different product is a different diagnosis, so it starts a new clock", async () => {
    const { api, state } = sb();
    const conversation = { metadata: {} };
    await persistDiagnosisFacts({
      supabase: api, ...ARGS, conversation, productId: "p1",
      facts: {}, mustNotClaim: [], firstCampaign: false,
      proposedAtIso: "2026-09-11T21:21:00Z", userTurnCount: 4,
    });
    await persistDiagnosisFacts({
      supabase: api, ...ARGS, conversation, productId: "p2",
      facts: {}, mustNotClaim: [], firstCampaign: false,
      proposedAtIso: "2026-09-11T21:30:00Z", userTurnCount: 9,
    });
    const rec = state.metadata[CAMPAIGN_DIAGNOSIS_KEY];
    expect(rec.proposed_at).toBe("2026-09-11T21:30:00Z");
    expect(rec.user_turns_at_proposal).toBe(9);
  });

  it("a settled diagnosis re-proposed starts a new clock too", async () => {
    const { api, state } = sb();
    const conversation = { metadata: {} };
    const base = {
      supabase: api, ...ARGS, conversation, productId: "p1",
      facts: {}, mustNotClaim: [], firstCampaign: false,
    };
    await persistDiagnosisFacts({ ...base, proposedAtIso: "t1", userTurnCount: 2 });
    await settleCampaignDiagnosis({
      supabase: api, ...ARGS, conversation, outcome: "approved", settledAtIso: "t2",
    });
    await persistDiagnosisFacts({ ...base, proposedAtIso: "t3", userTurnCount: 8 });

    const rec = state.metadata[CAMPAIGN_DIAGNOSIS_KEY];
    expect(rec.proposed_at).toBe("t3");
    expect(rec.user_turns_at_proposal).toBe(8);
    // And the new proposal genuinely reopens the rung.
    expect(rec.settled_at).toBeNull();
  });
});
