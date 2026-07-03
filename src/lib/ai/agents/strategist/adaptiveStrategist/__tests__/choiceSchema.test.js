import { describe, it, expect } from "vitest";
import { StrategyChoiceSchema } from "../choiceSchema";

const VALID = {
  objective: "OUTCOME_SALES",
  conversion_event: "PURCHASE",
  structure_approach: "prospecting_plus_retention",
  audience_approach: "broad_advantage_plus",
  bet: "Win cold prospecting on the comfort angle, retain past buyers.",
  angle_directions: [
    { name: "Comfort", hypothesis: "Lead with all-day comfort for commuters." },
    { name: "Sustainability", hypothesis: "Guilt-free purchase framing." },
  ],
  restraint_reasons: [
    { not_doing: "interest stacking", reason: "Advantage+ outperforms manual interests in 2026." },
  ],
};

describe("StrategyChoiceSchema (A3: no numeric slots, by construction)", () => {
  it("accepts a valid strategy choice", () => {
    expect(() => StrategyChoiceSchema.parse(VALID)).not.toThrow();
  });

  it("defaults budget_control to CBO when the strategist omits it (grounded default, not a lock)", () => {
    expect(StrategyChoiceSchema.parse(VALID).budget_control).toBe("cbo");
  });

  it("honors an explicit ABO choice", () => {
    expect(StrategyChoiceSchema.parse({ ...VALID, budget_control: "abo" }).budget_control).toBe("abo");
  });

  it("defaults cpa_target_posture to balanced when omitted (established default)", () => {
    expect(StrategyChoiceSchema.parse(VALID).cpa_target_posture).toBe("balanced");
  });

  it("honors an explicit scale_volume / protect_margin posture", () => {
    expect(StrategyChoiceSchema.parse({ ...VALID, cpa_target_posture: "scale_volume" }).cpa_target_posture).toBe("scale_volume");
    expect(StrategyChoiceSchema.parse({ ...VALID, cpa_target_posture: "protect_margin" }).cpa_target_posture).toBe("protect_margin");
  });

  it("has ZERO numeric fields — no key in a parsed choice holds a number", () => {
    const parsed = StrategyChoiceSchema.parse(VALID);
    const numericLeaf = (obj) =>
      Object.values(obj).some((v) =>
        typeof v === "number"
          ? true
          : Array.isArray(v)
            ? v.some((x) => (x && typeof x === "object" ? numericLeaf(x) : typeof x === "number"))
            : v && typeof v === "object"
              ? numericLeaf(v)
              : false,
      );
    expect(numericLeaf(parsed)).toBe(false);
  });

  it("strict mode REJECTS a smuggled numeric field (the A3 guarantee)", () => {
    for (const leak of [
      { budget_cents: 50000 },
      { target_cpa_cents: 1732 },
      { projected_roas: 2.5 },
      { ad_count: 6 },
    ]) {
      expect(() => StrategyChoiceSchema.parse({ ...VALID, ...leak })).toThrow();
    }
  });

  it("rejects an illegal objective / event", () => {
    expect(() => StrategyChoiceSchema.parse({ ...VALID, objective: "OUTCOME_BOGUS" })).toThrow();
    expect(() => StrategyChoiceSchema.parse({ ...VALID, conversion_event: "MAGIC" })).toThrow();
  });

  it("requires at least one angle direction", () => {
    expect(() => StrategyChoiceSchema.parse({ ...VALID, angle_directions: [] })).toThrow();
  });

  it("defaults restraint_reasons to [] when omitted", () => {
    const { restraint_reasons, ...withoutRestraint } = VALID;
    const parsed = StrategyChoiceSchema.parse(withoutRestraint);
    expect(parsed.restraint_reasons).toEqual([]);
  });
});
