import { describe, it, expect } from "vitest";
import {
  recordDiagnosisFacts, recordDiagnosisDecisions, standingFor, proposeOfferFromPage,
} from "../recordDiagnosis";
import { persistStrategyField, persistStrategyFields } from "../persistStrategy";
import { readStrategy, fieldValue, fieldStatus, wasAgreed, isStale } from "../readStrategy";
import { STATUS, SOURCE } from "../strategyShape";

const P = "p1";
const ARGS = { userId: "u1", conversationId: "c1" };

function sb(initialMeta = {}) {
  const state = { metadata: { ...initialMeta }, writes: 0 };
  const api = {
    from() { return api; },
    select() { return api; },
    eq() { return api; },
    maybeSingle() { return Promise.resolve({ data: { metadata: state.metadata }, error: null }); },
    update(patch) {
      state.metadata = patch.metadata;
      state.writes += 1;
      return { eq: () => ({ eq: () => Promise.resolve({ error: null }) }) };
    },
  };
  return { api, state };
}

const THESIS = {
  does_today: "pays an agency 40% of spend",
  believes: "that more creative always beats better targeting",
  friction: "nobody internally can judge whether the ads are good",
  trigger: "the monthly invoice lands next to flat revenue",
};

describe("standingFor", () => {
  /**
   * ⚠️ MIRRORS diagnosisWasAgreed RATHER THAN RE-DECIDING IT. A value the owner waved
   * away may be USED and may not be ATTRIBUTED — "we agreed to target problem-aware
   * buyers" is a false sentence when nobody agreed.
   */
  it("separates agreement from merely ending the rung", () => {
    expect(standingFor("approved")).toEqual([STATUS.SETTLED, SOURCE.OWNER_AGREED]);
    expect(standingFor("corrected")).toEqual([STATUS.SETTLED, SOURCE.OWNER_CORRECTED]);
    expect(standingFor("skipped")).toEqual([STATUS.PROPOSED, SOURCE.BLOT_PROPOSED]);
    expect(standingFor(undefined)).toEqual([STATUS.PROPOSED, SOURCE.BLOT_PROPOSED]);
  });
});

describe("recordDiagnosisFacts", () => {
  it("records the read as firm but never as something they agreed to", async () => {
    const { api, state } = sb();
    await recordDiagnosisFacts({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      facts: { objective: "LEADS" }, mustNotClaim: ["no reviews"], firstCampaign: false,
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldValue(doc, "diagnosis").facts).toEqual({ objective: "LEADS" });
    expect(fieldStatus(doc, "diagnosis")).toBe(STATUS.SETTLED);
    // Nobody agrees to a fact sheet.
    expect(wasAgreed(doc, "diagnosis")).toBe(false);
  });

  it("re-running the read on a later turn costs nothing", async () => {
    const { api, state } = sb();
    const run = () => recordDiagnosisFacts({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      facts: { objective: "LEADS" }, mustNotClaim: [], firstCampaign: false,
    });
    await run();
    const res = await run();
    // `diagnosis` invalidates nothing, so a second read knocks nothing over.
    expect(res.stale).toEqual([]);
  });
});

describe("recordDiagnosisDecisions", () => {
  it("settles the buyer, the awareness stage and where leads land, in one write", async () => {
    const { api, state } = sb();
    const res = await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      outcome: "approved",
      buyerThesis: THESIS, awareness: "solution_aware", leadDestination: "WEBSITE",
      ownerSaid: "yes that's them",
    });
    expect(res.persisted).toBe(true);
    // ⚠️ ONE write, not three — see the note on persistStrategyFields.
    expect(state.writes).toBe(1);

    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldValue(doc, "buyer_thesis")).toEqual(THESIS);
    expect(fieldValue(doc, "awareness")).toBe("solution_aware");
    expect(fieldValue(doc, "lead_destination")).toBe("WEBSITE");
    expect(wasAgreed(doc, "awareness")).toBe(true);
  });

  /**
   * ⚠️ `undefined` MEANS THE SUBJECT NEVER CAME UP. Writing it would record a decision
   * out of a silence, and the beat that owns the field would close on nothing.
   */
  it("leaves a field they never discussed unset", async () => {
    const { api, state } = sb();
    await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      outcome: "approved", awareness: "problem_aware",
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldStatus(doc, "awareness")).toBe(STATUS.SETTLED);
    expect(fieldStatus(doc, "lead_destination")).toBe(STATUS.UNSET);
    expect(fieldStatus(doc, "buyer_thesis")).toBe(STATUS.UNSET);
  });

  it("records an explicit null, because clearing something is a real decision", async () => {
    const { api, state } = sb();
    await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      outcome: "approved", leadDestination: null,
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldStatus(doc, "lead_destination")).toBe(STATUS.SETTLED);
    expect(fieldValue(doc, "lead_destination")).toBeNull();
  });

  it("writes a skipped read as proposed, so nothing can claim they agreed", async () => {
    const { api, state } = sb();
    await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      outcome: "skipped", awareness: "product_aware",
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldStatus(doc, "awareness")).toBe(STATUS.PROPOSED);
    expect(wasAgreed(doc, "awareness")).toBe(false);
  });

  it("does nothing at all when they settled nothing", async () => {
    const { api, state } = sb();
    const res = await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation: {}, productId: P, outcome: "approved",
    });
    expect(res.persisted).toBe(false);
    expect(res.skipped).toBe("nothing_settled");
    expect(state.writes).toBe(0);
  });
});

/**
 * ## The cascade these fields exist to turn on
 *
 * ⚠️ THE EDGES WERE DECORATIVE UNTIL NOW. `awareness → angles, scenes` and
 * `buyer_thesis → angles` are in INVALIDATES, and the legacy adapter rebuilds a
 * projected field on every read — so it has no prior value to differ from and could
 * never invalidate anything. Changing the awareness stage after the angles were agreed
 * marked nothing stale, and nobody was told the angles no longer followed from the
 * buyer they were written for.
 */
describe("what a correction knocks over", () => {
  async function withSettledAngles() {
    const { api, state } = sb();
    const conversation = { metadata: state.metadata };
    await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation, productId: P,
      outcome: "approved", awareness: "problem_aware", buyerThesis: THESIS,
    });
    await persistStrategyField({
      supabase: api, ...ARGS, conversation, productId: P,
      name: "angles", value: [{ label: "Stop re-briefing" }],
      status: STATUS.SETTLED, source: SOURCE.OWNER_AGREED,
    });
    return { api, state, conversation };
  }

  it("marks the angles stale when the awareness stage moves under them", async () => {
    const { api, state, conversation } = await withSettledAngles();
    const res = await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation, productId: P,
      outcome: "corrected", awareness: "most_aware",
    });
    expect(res.stale).toContain("angles");
    expect(isStale(readStrategy({ metadata: state.metadata }, { productId: P }), "angles")).toBe(true);
  });

  it("leaves them alone when the owner restates the same stage", async () => {
    const { api, state, conversation } = await withSettledAngles();
    const res = await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation, productId: P,
      outcome: "approved", awareness: "problem_aware",
    });
    // Re-stating a decision is not changing it — otherwise the owner is told their
    // angles moved every time they say yes twice.
    expect(res.stale).toEqual([]);
    expect(isStale(readStrategy({ metadata: state.metadata }, { productId: P }), "angles")).toBe(false);
  });

  it("tells the caller the money moved when they correct the objective", async () => {
    const { api, state } = sb();
    const conversation = { metadata: state.metadata };
    await persistStrategyField({
      supabase: api, ...ARGS, conversation, productId: P,
      name: "economics", value: { break_even_cents: 4000 },
      status: STATUS.SETTLED, source: SOURCE.BLOT_DERIVED,
    });
    const res = await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation, productId: P,
      outcome: "corrected", objective: "LEADS",
    });
    expect(res.stale).toContain("economics");
  });
});

/**
 * ⚠️ THE ORDERING TRAP, MADE A TEST. `objective` invalidates `lead_destination`, and the
 * owner names both in one sentence ("make it leads, they fill in the form on the page").
 * Applied in argument order the objective's cascade lands on the lead destination
 * written a moment earlier — and the next turn asks them again about the thing they just
 * answered.
 */
describe("persistStrategyFields ordering", () => {
  it("does not let one answer in a batch knock over another", async () => {
    const { api, state } = sb();
    const conversation = { metadata: state.metadata };
    await persistStrategyField({
      supabase: api, ...ARGS, conversation, productId: P,
      name: "lead_destination", value: "WEBSITE",
      status: STATUS.SETTLED, source: SOURCE.OWNER_AGREED,
    });
    await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation, productId: P,
      outcome: "corrected", objective: "LEADS", leadDestination: "INSTANT_FORM",
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldValue(doc, "lead_destination")).toBe("INSTANT_FORM");
    expect(fieldStatus(doc, "lead_destination")).toBe(STATUS.SETTLED);
    expect(isStale(doc, "lead_destination")).toBe(false);
  });

  it("refuses a batch with nothing in it rather than writing an empty document", async () => {
    const { api, state } = sb();
    const res = await persistStrategyFields({
      supabase: api, ...ARGS, conversation: {}, productId: P, patches: [],
    });
    expect(res.persisted).toBe(false);
    expect(state.writes).toBe(0);
  });
});

/**
 * ## ⚠️ THE OFFER THEIR OWN PAGE ALREADY ADVERTISES
 *
 * Nothing in the product has ever asked what promotion an owner runs, so Blot invented
 * one inside the angles message and priced break-even against a discount nobody
 * confirmed. The page read is already paid for and the promo bar is right there.
 */
describe("proposeOfferFromPage", () => {
  const run = async (promotion, meta = {}) => {
    const { api, state } = sb(meta);
    const res = await proposeOfferFromPage({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata },
      productId: P, promotion,
    });
    return { res, doc: readStrategy({ metadata: state.metadata }, { productId: P }) };
  };

  it("puts what the page says on the record", async () => {
    const { doc } = await run("20% off your first order");
    expect(fieldValue(doc, "offer").description).toBe("20% off your first order");
  });

  /**
   * ⚠️ PROPOSED, NEVER SETTLED. Seeing a promotion on their site is not the owner
   * deciding this campaign should carry it — plenty are sitewide, stale, or deliberately
   * not for cold traffic.
   */
  it("proposes it rather than deciding it for them", async () => {
    const { doc } = await run("Free shipping over $50");
    expect(fieldStatus(doc, "offer")).toBe(STATUS.PROPOSED);
    expect(wasAgreed(doc, "offer")).toBe(false);
  });

  /**
   * ⚠️ NO GUESS AT WHAT IT COSTS. The page says what the offer IS, never what it does to
   * margin. Deriving "20% off, so 20 points" is the estimate-as-fact this beat removes.
   */
  it("records no margin impact at all", async () => {
    const { doc } = await run("20% off your first order");
    expect(fieldValue(doc, "offer").margin_impact_pct_points).toBeNull();
    expect(fieldValue(doc, "offer").aov_impact_pct).toBeNull();
  });

  /** A proposal moves no money, so nothing downstream may be flagged stale by it. */
  it("does not knock the economics over", async () => {
    const { api, state } = sb();
    await persistStrategyField({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      name: "economics", value: { break_even_cents: 4130 },
      status: STATUS.SETTLED, source: SOURCE.OWNER_AGREED,
    });
    await proposeOfferFromPage({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata },
      productId: P, promotion: "20% off",
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(isStale(doc, "economics")).toBe(false);
  });

  it("does nothing when the page advertises nothing", async () => {
    expect((await run(null)).res.persisted).toBe(false);
    expect((await run("   ")).res.persisted).toBe(false);
  });
});

/**
 * ## ⚠️ THE DESTINATION IS THE OWNER'S PICK, NOT PART OF THE READ THEY WAVED OFF
 *
 * Every other field here shares one standing, which is right for them: the buyer thesis
 * and the awareness stage are Blot's READ. The lead destination is a two-way choice the
 * owner makes out loud. Live 2026-09-12 the owner typed "website" and it landed as
 * PROPOSED / blot_proposed — their own decision filed as Blot's guess — because the
 * surrounding diagnosis had been skipped. A later turn cannot tell that from something
 * invented, so it gets asked again.
 */
describe("who decided the lead destination", () => {
  const said = (text) => [
    { role: "assistant", content: "Website or a Meta instant form?" },
    { role: "user", content: text },
  ];

  const record = async (leadDestination, transcript, outcome = "skipped") => {
    const { api, state } = sb();
    await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      outcome, leadDestination, transcript,
    });
    return readStrategy({ metadata: state.metadata }, { productId: P });
  };

  it("credits the owner when they named it themselves", async () => {
    const doc = await record("WEBSITE", said("website"));
    expect(fieldStatus(doc, "lead_destination")).toBe(STATUS.SETTLED);
    expect(wasAgreed(doc, "lead_destination")).toBe(true);
  });

  it("recognises the other option by its plain name too", async () => {
    const doc = await record("INSTANT_FORM", said("lets use the instant form"));
    expect(fieldStatus(doc, "lead_destination")).toBe(STATUS.SETTLED);
  });

  /**
   * ⚠️ BLOT OFFERING BOTH OPTIONS IS NOT THE OWNER CHOOSING ONE. `ownerWords` excludes
   * assistant turns for exactly this reason.
   */
  it("does not read Blot's own offer of the options as their answer", async () => {
    const doc = await record("WEBSITE", [
      { role: "assistant", content: "Website or instant form?" },
      { role: "user", content: "whichever you think" },
    ]);
    expect(fieldStatus(doc, "lead_destination")).toBe(STATUS.PROPOSED);
  });

  it("leaves the read's own fields as proposals when the read was skipped", async () => {
    const { api, state } = sb();
    await recordDiagnosisDecisions({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      outcome: "skipped", buyerThesis: THESIS, awareness: "problem_aware",
      leadDestination: "WEBSITE", transcript: said("website"),
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldStatus(doc, "buyer_thesis")).toBe(STATUS.PROPOSED);
    expect(fieldStatus(doc, "awareness")).toBe(STATUS.PROPOSED);
    expect(fieldStatus(doc, "lead_destination")).toBe(STATUS.SETTLED);
  });

  it("is unchanged with no transcript to check", async () => {
    expect(fieldStatus(await record("WEBSITE", null), "lead_destination")).toBe(STATUS.PROPOSED);
  });
});
