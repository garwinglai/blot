import { describe, it, expect } from "vitest";
import { evaluatePlanChange } from "../evaluatePlanChange";

// A plan with one broad ad set. add_ad_set should be evaluated against a
// hypothetical that actually carries the second set (so the count is honest).
function onePlan() {
  return {
    objective: "OUTCOME_SALES",
    budget_cents: 8000,
    aov_cents: 6000,
    margin_percent: 60,
    success_metrics: { target_cpa_cents: 3000 },
    campaigns: [
      { objective: "OUTCOME_SALES", ad_sets: [{ name: "Broad", budget_split_pct: 100, targeting: { advantage_audience: true } }] },
    ],
  };
}

describe("evaluatePlanChange — add_ad_set (structural)", () => {
  it("evaluates against a hypothetical that gained the set (count reads 2)", () => {
    const res = evaluatePlanChange({
      plan: onePlan(),
      brandKit: { industry: "ecommerce" },
      proposedChanges: [{ field: "add_ad_set", newValue: { role: "prospecting" } }],
    });
    const row = res.perFieldReasons.find((r) => r.field === "add_ad_set");
    expect(row.label).toBe("new ad set");
    expect(row.reasoning).toMatch(/2 ad sets/);
    // Neutral (no hard block) — the real budget risk surfaces on a bundled budget row.
    expect(res.verdict).not.toBe("bad");
    expect(res.guardrailViolation).toBeNull();
  });

  it("does not throw when bundled with a budget change", () => {
    const res = evaluatePlanChange({
      plan: onePlan(),
      brandKit: { industry: "ecommerce" },
      proposedChanges: [
        { field: "budget_cents", newValue: 16000 },
        { field: "add_ad_set", newValue: { role: "prospecting" } },
      ],
    });
    expect(res.perFieldReasons).toHaveLength(2);
  });
});
