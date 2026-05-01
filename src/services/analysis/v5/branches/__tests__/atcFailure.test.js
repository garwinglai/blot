import { describe, it, expect } from "vitest";
import { evaluate, branchId } from "../atcFailure";

const PLAN = { id: "plan-1", version: 1 };
const warnAtc = { stage: "atc", state: "fail", severity: "warn", observed_pct: 5, expected_band: { low_pct: 8, high_pct: 14 }, confidence: "moderate" };

describe("atcFailure branch — master §10 + §17", () => {
  it("exports branchId", () => expect(branchId).toBe("atc_failure"));

  it("does NOT fire below 50-LPV CI floor", () => {
    expect(evaluate({ plan: PLAN, observed: { aggregates: { lpv: 20 } }, funnelStates: [warnAtc] })).toBeNull();
  });

  it("FIRES at warn with lpvs ≥ 50", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: { lpv: 100 } }, funnelStates: [warnAtc] });
    expect(r.branch_id).toBe("atc_failure");
  });

  it("recommends offer_change", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: { lpv: 100 } }, funnelStates: [warnAtc] });
    expect(r.recommendations.map((x) => x.action_type)).toEqual(["offer_change"]);
  });
});
