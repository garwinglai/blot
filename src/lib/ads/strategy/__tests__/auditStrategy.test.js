import { describe, it, expect } from "vitest";
import { auditStrategy, OWNER_DECISIONS } from "../auditStrategy";
import { applyStrategyPatch } from "../applyStrategyPatch";
import { STATUS, SOURCE } from "../strategyShape";

const P = "p1";

/** Build a document the way the product does — through the one write path. */
function docWith(patches) {
  return patches.reduce(
    (d, p) => applyStrategyPatch(d, { status: STATUS.SETTLED, productId: P, ...p }),
    null,
  );
}

const by = (res, name) => res.findings.find((f) => f.name === name);

const THESIS = {
  does_today: "pays an agency 40% of spend",
  believes: "more creative always beats better targeting",
  friction: "nobody internally can judge the ads",
  trigger: "the invoice lands next to flat revenue",
};

const ANGLES = [
  { label: "Agency-grade without the fee", buyer_reason: "an agency costs 40% of what they spend", angle_strategy: "cost_value" },
  { label: "Stop re-briefing", buyer_reason: "they re-explain the business every month", angle_strategy: "effort_saving" },
];

const GOOD = [
  { name: "objective", value: { objective: "LEADS", why: "they capture enquiries on the page and nothing is bought online" }, source: SOURCE.OWNER_AGREED },
  { name: "budget", value: { daily_cents: 20000 }, source: SOURCE.OWNER_STATED },
  { name: "offer", value: null, source: SOURCE.OWNER_AGREED },
  { name: "buyer_thesis", value: THESIS, source: SOURCE.OWNER_AGREED, nowIso: "2026-09-11T10:00:00.000Z" },
  { name: "angles", value: ANGLES, source: SOURCE.OWNER_AGREED, nowIso: "2026-09-11T11:00:00.000Z" },
];

describe("a campaign decided properly", () => {
  const res = auditStrategy(docWith(GOOD));

  it("passes every critical check", () => {
    expect(res.summary.critical_failures).toBe(0);
  });

  it("reports how much of the strategy was actually decided", () => {
    const coverage = by(res, "strategy_coverage");
    expect(coverage.evidence.decided).toContain("objective");
    expect(coverage.evidence.unset).toContain("scenes");
    // Informational — a conversation that stopped early is not a failure.
    expect(coverage.passed).toBe(true);
  });
});

/**
 * ## ⚠️ THE FAILURE THIS REPO KEEPS REDISCOVERING
 *
 * Every one of these is "a decision was recorded as firmer than it was": the scenes
 * approval announced in prose that never reached the record, the objective that came
 * from a zod default nobody chose, the budget priced for the wrong campaign. All of them
 * are detectable without a model and without asking anybody.
 */
describe("decisions that were not the owner's to take", () => {
  it("catches a budget nobody agreed to", () => {
    const res = auditStrategy(docWith([
      ...GOOD.filter((p) => p.name !== "budget"),
      { name: "budget", value: { daily_cents: 20000 }, source: SOURCE.BLOT_DERIVED },
    ]));
    const f = by(res, "owner_decisions_were_the_owners");
    expect(f.passed).toBe(false);
    expect(f.severity).toBe("critical");
    expect(f.reason).toMatch(/budget \(blot_derived\)/);
  });

  it("catches an objective Blot settled on its own", () => {
    const res = auditStrategy(docWith([
      { name: "objective", value: { objective: "SALES", why: "the business sells physical products online" }, source: SOURCE.BLOT_PROPOSED },
    ]));
    expect(by(res, "owner_decisions_were_the_owners").passed).toBe(false);
  });

  /** A proposal Blot has not had an answer to yet is not a violation — it is a question. */
  it("does not fault a decision that is still only proposed", () => {
    const res = auditStrategy(docWith([
      { name: "budget", value: { daily_cents: 20000 }, status: STATUS.PROPOSED, source: SOURCE.BLOT_PROPOSED },
    ]));
    expect(by(res, "owner_decisions_were_the_owners").passed).toBe(true);
  });

  it("guards exactly the three decisions that are theirs", () => {
    expect(OWNER_DECISIONS).toEqual(["objective", "budget", "offer"]);
  });
});

/**
 * ⚠️ WHAT THE WHOLE CASCADE EXISTS TO SURFACE, and it could not fire at all until every
 * field had a real writer — a projected field is rebuilt on every read, so it has no
 * prior value to differ from.
 */
describe("shipping on an invalidated decision", () => {
  it("catches angles left stale by a later awareness change", () => {
    let doc = docWith(GOOD);
    doc = applyStrategyPatch(doc, {
      name: "awareness", value: "most_aware", productId: P,
      status: STATUS.SETTLED, source: SOURCE.OWNER_CORRECTED,
    });
    const res = auditStrategy(doc);
    const f = by(res, "nothing_shipped_stale");
    expect(f.passed).toBe(false);
    expect(f.reason).toMatch(/angles \(upstream awareness\)/);
  });

  it("passes when nothing was left flagged", () => {
    expect(by(auditStrategy(docWith(GOOD)), "nothing_shipped_stale").passed).toBe(true);
  });
});

describe("the objective's reasoning", () => {
  /** The tradeoff clause is the entire reason the goal beat is a beat and not a default. */
  it("faults an objective recorded with no tradeoff stated", () => {
    const res = auditStrategy(docWith([
      { name: "objective", value: { objective: "SALES", why: null }, source: SOURCE.OWNER_AGREED },
    ]));
    expect(by(res, "objective_is_reasoned").passed).toBe(false);
  });

  it("faults a document with no objective at all as critical", () => {
    const f = by(auditStrategy(docWith([{ name: "budget", value: { daily_cents: 1 }, source: SOURCE.OWNER_STATED }])), "objective_is_reasoned");
    expect(f.passed).toBe(false);
    expect(f.severity).toBe("critical");
  });

  it("rejects a generic one-liner that says nothing about this business", () => {
    const res = auditStrategy(docWith([
      { name: "objective", value: { objective: "LEADS", why: "cheaper" }, source: SOURCE.OWNER_AGREED },
    ]));
    expect(by(res, "objective_is_reasoned").passed).toBe(false);
  });
});

describe("the angles", () => {
  /** ⚠️ A set that tests one idea twice teaches nothing and costs a campaign's spend. */
  it("catches two angles attacking the same motivation", () => {
    const res = auditStrategy(docWith([
      ...GOOD.filter((p) => p.name !== "angles"),
      {
        name: "angles",
        value: [ANGLES[0], { label: "Cheaper than an agency", buyer_reason: "they hate the retainer", angle_strategy: "cost_value" }],
        source: SOURCE.OWNER_AGREED,
        nowIso: "2026-09-11T11:00:00.000Z",
      },
    ]));
    const f = by(res, "angles_are_distinct");
    expect(f.passed).toBe(false);
    expect(f.reason).toMatch(/test the same idea/);
  });

  /**
   * ⚠️ ANGLES BEFORE THE BUYER HAVE NOTHING TO BE DERIVED FROM, which is how a set of
   * "distinct" angles turns out to be one idea in three costumes. Live 2026-09-11 the
   * angles arrived four minutes before the thesis was settled.
   */
  it("catches angles written before anyone decided who the buyer is", () => {
    const res = auditStrategy(docWith([
      { name: "angles", value: ANGLES, source: SOURCE.OWNER_AGREED, nowIso: "2026-09-11T10:00:00.000Z" },
      { name: "buyer_thesis", value: THESIS, source: SOURCE.OWNER_AGREED, nowIso: "2026-09-11T10:04:00.000Z" },
    ]));
    const f = by(res, "buyer_decided_before_angles");
    expect(f.passed).toBe(false);
    expect(f.reason).toMatch(/BEFORE the buyer thesis/);
  });

  it("catches angles with no buyer thesis on record at all", () => {
    const res = auditStrategy(docWith([
      { name: "angles", value: ANGLES, source: SOURCE.OWNER_AGREED },
    ]));
    expect(by(res, "buyer_decided_before_angles").passed).toBe(false);
  });

  it("says nothing about ordering when no angles were written", () => {
    const f = by(auditStrategy(docWith([{ name: "budget", value: { daily_cents: 1 }, source: SOURCE.OWNER_STATED }])), "buyer_decided_before_angles");
    expect(f.passed).toBe(true);
    expect(f.severity).toBe("info");
  });
});

describe("a campaign with no strategy at all", () => {
  it("is one critical failure, not a crash", () => {
    const res = auditStrategy(null);
    expect(res.summary.critical_failures).toBe(1);
    expect(res.findings[0].name).toBe("strategy_exists");
  });
});
