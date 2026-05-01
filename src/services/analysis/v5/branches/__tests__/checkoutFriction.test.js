import { describe, it, expect } from "vitest";
import { evaluate, branchId } from "../checkoutFriction";

const PLAN = { id: "plan-1", version: 1 };
const warnPurchase = { stage: "purchase", state: "fail", severity: "warn", observed_pct: 15, expected_band: { low_pct: 25, high_pct: 40 }, confidence: "moderate" };

describe("checkoutFriction branch — master §10 + §17", () => {
  it("exports branchId", () => expect(branchId).toBe("checkout_friction"));

  it("does NOT fire below 25-ATC CI floor", () => {
    expect(evaluate({ plan: PLAN, observed: { aggregates: { atc: 10 } }, funnelStates: [warnPurchase] })).toBeNull();
  });

  it("FIRES at warn with atcs ≥ 25", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: { atc: 50 } }, funnelStates: [warnPurchase] });
    expect(r.branch_id).toBe("checkout_friction");
  });

  it("returns NO recommendations (checkout fixes are user-initiated)", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: { atc: 50 } }, funnelStates: [warnPurchase] });
    expect(r.recommendations).toEqual([]);
  });
});
