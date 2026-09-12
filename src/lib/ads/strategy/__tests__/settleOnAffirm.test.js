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
  it("gives the brief the money and the goal together", () => {
    expect(fieldsForBeat("brief").sort()).toEqual(["budget", "economics", "objective"]);
  });

  /**
   * ⚠️ THE BUYER AND THE AWARENESS STAGE USED TO LIVE HERE TOO, which made a bare "yes"
   * on this beat ambiguous four ways and therefore worth nothing. Splitting them into
   * their own rungs is what lets an affirmation settle either one.
   */
  it("leaves the audit only what the read itself decides", () => {
    expect(fieldsForBeat("audit").sort()).toEqual(["diagnosis", "lead_destination"]);
  });

  it("gives the buyer and the funnel position a rung each", () => {
    expect(fieldsForBeat("icp")).toEqual(["buyer_thesis"]);
    expect(fieldsForBeat("awareness")).toEqual(["awareness"]);
  });

  it("returns nothing for a beat that owns no decision", () => {
    expect(fieldsForBeat("managing")).toEqual([]);
    expect(fieldsForBeat(null)).toEqual([]);
  });
});

describe("what a bare yes is allowed to settle", () => {
  it("settles the one proposal standing on the beat", () => {
    expect(fieldAnAffirmationSettles(proposedObjective(), "brief")).toBe("objective");
  });

  /**
   * The whole reason the buyer got its own rung: one field, so "yes, that's them" is
   * unambiguous and closes it without the confirm tool having to fire.
   */
  it("settles the buyer on a bare yes, because that rung owns one field", () => {
    const doc = docWith([{
      name: "buyer_thesis",
      value: { does_today: "spreadsheets", believes: "agencies are the only option" },
      status: STATUS.PROPOSED,
      source: SOURCE.BLOT_PROPOSED,
    }]);
    expect(fieldAnAffirmationSettles(doc, "icp")).toBe("buyer_thesis");
  });

  it("settles nothing when nothing was proposed", () => {
    expect(fieldAnAffirmationSettles(null, "brief")).toBeNull();
    expect(fieldAnAffirmationSettles(docWith([{
      name: "objective", value: { objective: "LEADS" },
      status: STATUS.SETTLED, source: SOURCE.OWNER_STATED,
    }]), "brief")).toBeNull();
  });

  /**
   * ⚠️ THE AMBIGUITY GUARD. The brief rung carries three fields. A "yes" after a message
   * that proposed a budget AND an objective answers one of them at most, and recording
   * both as agreed puts a decision in the owner's mouth they never saw stated.
   */
  it("refuses when two proposals are open on the same beat", () => {
    const doc = docWith([
      { name: "objective", value: { objective: "LEADS" }, status: STATUS.PROPOSED, source: SOURCE.BLOT_PROPOSED },
      { name: "budget", value: { daily_cents: 5000, currency: "USD" }, status: STATUS.PROPOSED, source: SOURCE.BLOT_PROPOSED },
    ]);
    expect(proposalsOnBeat(doc, "brief")).toHaveLength(2);
    expect(fieldAnAffirmationSettles(doc, "brief")).toBeNull();
  });

  it("ignores a proposal belonging to some other beat", () => {
    expect(fieldAnAffirmationSettles(proposedObjective(), "audit")).toBeNull();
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
    productId: PRODUCT, doc: proposedObjective(), beat: "brief", affirmed: true,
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
      { name: "objective", value: { objective: "LEADS" }, status: STATUS.PROPOSED, source: SOURCE.BLOT_PROPOSED },
      { name: "budget", value: { daily_cents: 5000, currency: "USD" }, status: STATUS.PROPOSED, source: SOURCE.BLOT_PROPOSED },
    ]);
    expect(await call({ doc, beat: "brief" })).toEqual({ settled: null, reason: "ambiguous" });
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
