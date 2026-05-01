import { describe, it, expect } from "vitest";
import { evaluate, branchId } from "../clickFailure";

const PLAN = { id: "plan-1", version: 1 };
const okClick = { stage: "click", state: "pass", severity: "ok", observed_pct: 1.5, expected_band: { low_pct: 1.0, high_pct: 2.0 }, confidence: "high" };
const warnClick = { stage: "click", state: "fail", severity: "warn", observed_pct: 0.8, expected_band: { low_pct: 1.0, high_pct: 2.0 }, confidence: "high" };

describe("clickFailure branch — master §10", () => {
  it("exports branchId", () => expect(branchId).toBe("click_failure"));

  it("does NOT fire when ok severity", () => {
    expect(evaluate({ plan: PLAN, observed: { aggregates: { impressions: 1000 } }, funnelStates: [okClick] })).toBeNull();
  });

  it("does NOT fire below 500-impression CI floor", () => {
    expect(evaluate({ plan: PLAN, observed: { aggregates: { impressions: 300 } }, funnelStates: [warnClick] })).toBeNull();
  });

  it("FIRES at warn + ≥500 impressions", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: { impressions: 1000 } }, funnelStates: [warnClick] });
    expect(r.branch_id).toBe("click_failure");
  });

  it("recommends Meta-safe-zone fix levers only", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: { impressions: 1000 } }, funnelStates: [warnClick] });
    expect(r.recommendations.map((x) => x.action_type)).toEqual(["creative_rotation", "add_creative_to_existing_adset"]);
  });
});
