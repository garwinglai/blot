import { describe, it, expect } from "vitest";
import { evaluate, branchId } from "../scaleSignal";

const PLAN = { id: "plan-1", version: 1, plan_data: {} };

describe("scaleSignal branch — master §10 (reuses scalingDecisionPlaybook)", () => {
  it("exports branchId", () => expect(branchId).toBe("scale_signal"));

  it("does NOT fire when ROAS below 1.5× break-even", () => {
    const r = evaluate({
      plan: PLAN,
      observed: {
        aggregates: { roas: 1.0, consecutive_days_above: 5 },
        delivery: { learning_exited: true, frequency: 2.0, hours_since_last_scale: 100, delivery_issues: false },
      },
      profileData: { breakEvenROAS: 1.5 },
    });
    expect(r).toBeNull();
  });

  it("FIRES when all scale gate conditions met", () => {
    const r = evaluate({
      plan: PLAN,
      observed: {
        aggregates: { roas: 3.0, consecutive_days_above: 5 },
        delivery: { learning_exited: true, frequency: 2.0, hours_since_last_scale: 100, delivery_issues: false },
      },
      profileData: { breakEvenROAS: 1.5 },
    });
    expect(r).not.toBeNull();
    expect(r.branch_id).toBe("scale_signal");
    expect(r.severity).toBe("info");
  });

  it("recommends Meta-safe-zone budget_change_under_20pct", () => {
    const r = evaluate({
      plan: PLAN,
      observed: {
        aggregates: { roas: 3.0, consecutive_days_above: 5 },
        delivery: { learning_exited: true, frequency: 2.0, hours_since_last_scale: 100, delivery_issues: false },
      },
      profileData: { breakEvenROAS: 1.5 },
    });
    expect(r.recommendations.map((x) => x.action_type)).toEqual(["budget_change_under_20pct"]);
  });
});
