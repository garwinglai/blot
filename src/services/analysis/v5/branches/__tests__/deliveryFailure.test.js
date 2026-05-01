import { describe, it, expect } from "vitest";
import { evaluate, branchId } from "../deliveryFailure";

const launchDateIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
const PLAN = { id: "plan-1", version: 1, plan_data: { game_plan: { launch_date: launchDateIso } } };

describe("deliveryFailure branch — master §10", () => {
  it("exports branchId", () => expect(branchId).toBe("delivery_failure"));

  it("does NOT fire when delivery healthy", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: { impressions: 5000, cpm_cents: 1500 }, delivery: { effective_status: "ACTIVE", days_with_spend: 2 } } });
    expect(r).toBeNull();
  });

  it("FIRES on disapproved status", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: {}, delivery: { effective_status: "DISAPPROVED" } } });
    expect(r.severity).toBe("critical");
    expect(r.signal_data.failures).toContain("status_disapproved");
  });

  it("FIRES on zero spend after 24h+", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: { impressions: 0 }, delivery: { effective_status: "ACTIVE", days_with_spend: 0 } } });
    expect(r.signal_data.failures).toContain("zero_spend_24h");
  });

  it("FIRES on extreme CPM (>= $200)", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: { impressions: 1000, cpm_cents: 25000 }, delivery: {} } });
    expect(r.signal_data.failures).toContain("cpm_extreme");
  });

  it("returns NO recommendations (resolution requires user-initiated action)", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: {}, delivery: { effective_status: "DISAPPROVED" } } });
    expect(r.recommendations).toEqual([]);
  });
});
