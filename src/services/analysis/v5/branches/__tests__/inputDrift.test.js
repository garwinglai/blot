import { describe, it, expect } from "vitest";
import { evaluate, branchId } from "../inputDrift";

const PLAN = {
  id: "plan-1", version: 1,
  plan_data: { source_inputs_snapshot: { industry: "skincare", aov_cents: 7500 } },
};

describe("inputDrift branch — master §4 + §10", () => {
  it("exports the locked branchId", () => expect(branchId).toBe("input_drift"));

  it("does NOT fire when current matches snapshot", () => {
    const r = evaluate({ plan: PLAN, currentInputs: { industry: "skincare", aov_cents: 7500 } });
    expect(r).toBeNull();
  });

  it("FIRES with affected_dimensions when industry changed", () => {
    const r = evaluate({ plan: PLAN, currentInputs: { industry: "supplements", aov_cents: 7500 } });
    expect(r).not.toBeNull();
    expect(r.branch_id).toBe("input_drift");
    expect(r.signal_data.drift.affectedDimensions).toContain("industry");
    expect(r.severity).toBe("warn");
  });

  it("recommendation is regenerate_plan", () => {
    const r = evaluate({ plan: PLAN, currentInputs: { industry: "supplements", aov_cents: 7500 } });
    expect(r.recommendations.map((x) => x.action_type)).toEqual(["regenerate_plan"]);
  });

  it("returns null when currentInputs missing", () => {
    expect(evaluate({ plan: PLAN, currentInputs: null })).toBeNull();
  });
});
