import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  fieldsForBeat, proposalsOnBeat, fieldAnAffirmationSettles, settleAffirmedProposal,
} from "../settleOnAffirm";
import { applyStrategyPatch } from "../applyStrategyPatch";
import { STATUS, SOURCE } from "../strategyShape";

const PRODUCT = "p1";

const docWith = (patches) => patches.reduce(
  (d, p) => applyStrategyPatch(d, { productId: PRODUCT, ...p }),
  null,
);

const proposedObjective = () => docWith([{
  name: "objective",
  value: { objective: "LEADS", why: "the budget cannot reach 50 purchases a week" },
  status: STATUS.PROPOSED,
  source: SOURCE.BLOT_PROPOSED,
}]);

describe("which fields a beat owns", () => {
  it("maps the goal beat to the objective alone", () => {
    expect(fieldsForBeat("goal")).toEqual(["objective"]);
  });

  it("gives the diagnosis beat its four", () => {
    expect(fieldsForBeat("diagnosis").sort())
      .toEqual(["awareness", "buyer_thesis", "diagnosis", "lead_destination"]);
  });

  it("returns nothing for a beat that owns no decision", () => {
    expect(fieldsForBeat("managing")).toEqual([]);
    expect(fieldsForBeat(null)).toEqual([]);
  });
});

describe("what a bare yes is allowed to settle", () => {
  it("settles the one proposal standing on the beat", () => {
    expect(fieldAnAffirmationSettles(proposedObjective(), "goal")).toBe("objective");
  });

  it("settles nothing when nothing was proposed", () => {
    expect(fieldAnAffirmationSettles(null, "goal")).toBeNull();
    expect(fieldAnAffirmationSettles(docWith([{
      name: "objective", value: { objective: "LEADS" },
      status: STATUS.SETTLED, source: SOURCE.OWNER_STATED,
    }]), "goal")).toBeNull();
  });

  /**
   * ⚠️ THE AMBIGUITY GUARD. The diagnosis rung carries four fields. A "yes" after a read
   * that proposed a buyer AND an awareness stage answers one of them at most, and
   * recording both as agreed puts a decision in the owner's mouth they never saw stated.
   */
  it("refuses when two proposals are open on the same beat", () => {
    const doc = docWith([
      { name: "buyer_thesis", value: "busy clinic owners", status: STATUS.PROPOSED, source: SOURCE.BLOT_PROPOSED },
      { name: "awareness", value: "problem_aware", status: STATUS.PROPOSED, source: SOURCE.BLOT_PROPOSED },
    ]);
    expect(proposalsOnBeat(doc, "diagnosis")).toHaveLength(2);
    expect(fieldAnAffirmationSettles(doc, "diagnosis")).toBeNull();
  });

  it("ignores a proposal belonging to some other beat", () => {
    expect(fieldAnAffirmationSettles(proposedObjective(), "budget")).toBeNull();
  });
});

describe("settling it", () => {
  let rows;
  const supabase = {
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: rows }) }) }) }),
      update: (patch) => {
        rows = { metadata: patch.metadata };
        return { eq: () => ({ eq: async () => ({ error: null }) }) };
      },
    }),
  };

  const call = (over = {}) => settleAffirmedProposal({
    supabase, userId: "u1", conversationId: "c1",
    conversation: { metadata: rows?.metadata },
    productId: PRODUCT, doc: proposedObjective(), beat: "goal", affirmed: true,
    ownerSaid: "yes thats right", ...over,
  });

  beforeEach(() => {
    rows = { metadata: { campaign_strategy: proposedObjective() } };
  });

  it("records the owner as having AGREED, not as having stated it", async () => {
    const out = await call();
    expect(out.settled).toBe("objective");
    const f = rows.metadata.campaign_strategy.fields.objective;
    expect(f.status).toBe(STATUS.SETTLED);
    expect(f.source).toBe(SOURCE.OWNER_AGREED);
    expect(f.owner_said).toBe("yes thats right");
  });

  /** The value is theirs now; it must survive the upgrade untouched. */
  it("keeps the value it was agreeing to", async () => {
    await call();
    expect(rows.metadata.campaign_strategy.fields.objective.value.objective).toBe("LEADS");
  });

  it("does nothing at all without an affirmation", async () => {
    const out = await call({ affirmed: false });
    expect(out).toEqual({ settled: null, reason: "not_affirmed" });
    expect(rows.metadata.campaign_strategy.fields.objective.status).toBe(STATUS.PROPOSED);
  });

  it("says why it declined when the beat is ambiguous", async () => {
    const doc = docWith([
      { name: "buyer_thesis", value: "x", status: STATUS.PROPOSED, source: SOURCE.BLOT_PROPOSED },
      { name: "awareness", value: "problem_aware", status: STATUS.PROPOSED, source: SOURCE.BLOT_PROPOSED },
    ]);
    expect(await call({ doc, beat: "diagnosis" })).toEqual({ settled: null, reason: "ambiguous" });
  });

  /**
   * ⚠️ persistStrategy's contract: a failed write is NOT agreement. A caller re-resolving
   * the ladder on this result would otherwise close a rung on a row that never changed.
   */
  it("reports nothing settled when the write fails", async () => {
    const broken = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }) };
    const out = await call({ supabase: broken });
    expect(out.settled).toBeNull();
    expect(out.reason).toBe("fresh_read_failed");
  });

  it("refuses without a product rather than writing somewhere else", async () => {
    expect(await call({ productId: null })).toEqual({ settled: null, reason: "no_product" });
  });
});

/**
 * ## ⚠️ A BUDGET RE-PRICED IS A BUDGET NO LONGER STALE
 *
 * Settling the objective marks the budget stale, correctly: what it BUYS changed. Clearing
 * that flag is a WRITE, and on the turn that settles an objective the model is confirming
 * a goal, not restating a number — so nothing cleared it and a finished plan ended with
 * budget and economics both stale. The strategy audit calls that a critical failure.
 */
describe("a write clears the stale flag it was asked for", () => {
  it("clears stale when the same value is written again", () => {
    const settled = applyStrategyPatch(null, {
      productId: PRODUCT, name: "budget", value: { daily_cents: 30000, currency: "USD" },
      status: STATUS.SETTLED, source: SOURCE.OWNER_STATED,
    });
    const staled = applyStrategyPatch(settled, {
      productId: PRODUCT, name: "objective", value: { objective: "LEADS" },
      status: STATUS.SETTLED, source: SOURCE.OWNER_AGREED,
    });
    expect(staled.fields.budget.status).toBe(STATUS.STALE);

    const repriced = applyStrategyPatch(staled, {
      productId: PRODUCT, name: "budget", value: { daily_cents: 30000, currency: "USD" },
      status: STATUS.SETTLED, source: SOURCE.OWNER_STATED,
    });
    expect(repriced.fields.budget.status).toBe(STATUS.SETTLED);
    expect(repriced.fields.budget.stale_since).toBeNull();
  });

  /** Re-pricing is not a new decision, so it must not knock anything else over. */
  it("does not cascade off a value that did not change", () => {
    const doc = applyStrategyPatch(
      applyStrategyPatch(null, {
        productId: PRODUCT, name: "budget", value: { daily_cents: 30000, currency: "USD" },
        status: STATUS.SETTLED, source: SOURCE.OWNER_STATED,
      }),
      {
        productId: PRODUCT, name: "economics", value: { break_even_cents: 4425 },
        status: STATUS.SETTLED, source: SOURCE.BLOT_DERIVED,
      },
    );
    const again = applyStrategyPatch(doc, {
      productId: PRODUCT, name: "budget", value: { daily_cents: 30000, currency: "USD" },
      status: STATUS.SETTLED, source: SOURCE.OWNER_STATED,
    });
    expect(again.fields.economics.status).toBe(STATUS.SETTLED);
  });
});
