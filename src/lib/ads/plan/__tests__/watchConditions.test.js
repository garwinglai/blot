import { describe, it, expect } from "vitest";
import { deriveWatchConditions, evaluateWatchTriggers } from "../watchConditions";

// A live, healthy conversion snapshot — nothing should trip.
const healthySnapshot = {
  campaign_state: "live",
  spend_cents_lifetime: 40000,
  spend_cents_7d: 20000,
  results_lifetime: 30,
  results_7d: 15,
  result_cost_cents_7d: 1333, // ~$13, under a $50 break-even
  frequency_recent: 1.6,
  is_learning: false,
  days_running: 10,
  days_since_delivery: 0,
  conversions_sufficient: true,
};

describe("deriveWatchConditions", () => {
  it("returns [] for an unknown objective", () => {
    expect(deriveWatchConditions({})).toEqual([]);
    expect(deriveWatchConditions({ objective: null })).toEqual([]);
  });

  it("conversion: learning-exit + break-even + no-conversions + dormant, each with a trigger", () => {
    const c = deriveWatchConditions({ objective: "OUTCOME_SALES", breakEvenCpaCents: 5000 });
    const byKey = Object.fromEntries(c.map((x) => [x.key, x]));
    expect(Object.keys(byKey).sort()).toEqual(["break_even", "dormant", "learning_exit", "no_conversions"]);
    expect(byKey.break_even.trigger).toMatchObject({ type: "cost_per_result_above", value: 5000, after_learning_exit: true, require_significance: true });
    expect(byKey.learning_exit.trigger).toMatchObject({ type: "learning_not_cleared", min_days: 7 });
    expect(byKey.no_conversions.trigger.type).toBe("no_results_after_spend");
    expect(byKey.dormant.trigger).toMatchObject({ type: "dormant", value: 2 });
    // every condition carries both prose halves
    for (const cond of c) {
      expect(cond.watch.length).toBeGreaterThan(0);
      expect(cond.decision.length).toBeGreaterThan(0);
    }
  });

  it("upper-funnel: cost-per-result + fatigue + dormant; volume only when projected", () => {
    const c = deriveWatchConditions({ objective: "OUTCOME_TRAFFIC", expectedCostPerResultCents: 45, projectedWeeklyResults: 7000 });
    const byKey = Object.fromEntries(c.map((x) => [x.key, x]));
    expect(byKey.cost_per_result.trigger).toMatchObject({ type: "cost_per_result_above", value: 45, require_significance: false });
    expect(byKey.weekly_volume.trigger).toMatchObject({ type: "weekly_results_below", value: 3500 }); // 7000 × 0.5
    expect(byKey.fatigue.trigger).toMatchObject({ type: "frequency_above", value: 3 });
    expect(byKey.dormant).toBeTruthy();
    // no break-even trigger on an upper-funnel plan
    expect(c.some((x) => x.trigger?.type === "cost_per_result_above" && x.trigger?.after_learning_exit)).toBe(false);
  });

  it("buckets a LEGACY / display-label objective as conversion (dogfood-surfaced)", () => {
    // "Lead Generation" (a Meta display label) must not fall through to [] — it's a
    // conversion objective and should derive the conversion watch-fors.
    const c = deriveWatchConditions({ objective: "Lead Generation", breakEvenCpaCents: 4000 });
    expect(c.some((x) => x.key === "break_even")).toBe(true);
    expect(c.some((x) => x.key === "learning_exit")).toBe(true);
    const legacyEnum = deriveWatchConditions({ objective: "LEAD_GENERATION", breakEvenCpaCents: 4000 });
    expect(legacyEnum.some((x) => x.key === "break_even")).toBe(true);
  });

  it("upper-funnel with no grounded cost estimate: the cost condition is prose-only (null trigger)", () => {
    const c = deriveWatchConditions({ objective: "AWARENESS" });
    const cpr = c.find((x) => x.key === "cost_per_result");
    expect(cpr.trigger).toBeNull();
    expect(cpr.watch).toMatch(/higher than the launch estimate/i);
  });
});

describe("evaluateWatchTriggers", () => {
  const conversion = deriveWatchConditions({ objective: "OUTCOME_SALES", breakEvenCpaCents: 5000 });

  it("nothing trips on a healthy live campaign", () => {
    expect(evaluateWatchTriggers(conversion, healthySnapshot)).toEqual([]);
  });

  it("trips break-even when cost per result runs above the bar after learning clears", () => {
    const snap = { ...healthySnapshot, result_cost_cents_7d: 6250, is_learning: false, conversions_sufficient: true };
    const tripped = evaluateWatchTriggers(conversion, snap);
    const be = tripped.find((t) => t.key === "break_even");
    expect(be).toBeTruthy();
    expect(be.message).toContain("$63"); // 6250¢ rounds to $63
    expect(be.message).toContain("$50 bar");
    expect(be.decision).toMatch(/reassess/i);
  });

  it("does NOT trip break-even while still learning (early CPA is noise)", () => {
    const snap = { ...healthySnapshot, result_cost_cents_7d: 6250, is_learning: true };
    expect(evaluateWatchTriggers(conversion, snap).some((t) => t.key === "break_even")).toBe(false);
  });

  it("does NOT trip break-even without enough conversion volume (significance gate)", () => {
    const snap = { ...healthySnapshot, result_cost_cents_7d: 6250, is_learning: false, conversions_sufficient: false };
    expect(evaluateWatchTriggers(conversion, snap).some((t) => t.key === "break_even")).toBe(false);
  });

  it("trips learning_not_cleared when still learning past the window", () => {
    const snap = { ...healthySnapshot, is_learning: true, days_running: 9 };
    const t = evaluateWatchTriggers(conversion, snap).find((x) => x.key === "learning_exit");
    expect(t).toBeTruthy();
    expect(t.message).toContain("9 days");
  });

  it("trips no_conversions after enough spend with zero results", () => {
    const snap = { ...healthySnapshot, results_lifetime: 0, spend_cents_lifetime: 20000, is_learning: true };
    const t = evaluateWatchTriggers(conversion, snap).find((x) => x.key === "no_conversions");
    expect(t).toBeTruthy();
    expect(t.message).toContain("$200");
  });

  it("trips dormant when delivery has stopped", () => {
    const snap = { ...healthySnapshot, days_since_delivery: 3 };
    const t = evaluateWatchTriggers(conversion, snap).find((x) => x.key === "dormant");
    expect(t).toBeTruthy();
    expect(t.message).toContain("3 days");
  });

  it("trips fatigue on high frequency (upper-funnel)", () => {
    const uf = deriveWatchConditions({ objective: "OUTCOME_TRAFFIC", expectedCostPerResultCents: 45 });
    const snap = { ...healthySnapshot, frequency_recent: 3.4 };
    const t = evaluateWatchTriggers(uf, snap).find((x) => x.key === "fatigue");
    expect(t).toBeTruthy();
    expect(t.message).toContain("3.4");
  });

  it("skips prose-only conditions (null trigger) and never throws on a sparse snapshot", () => {
    const uf = deriveWatchConditions({ objective: "AWARENESS" });
    const sparse = { campaign_state: "live", is_learning: false };
    expect(() => evaluateWatchTriggers(uf, sparse)).not.toThrow();
    // cost_per_result has a null trigger here → never fires
    expect(evaluateWatchTriggers(uf, sparse).some((t) => t.key === "cost_per_result")).toBe(false);
  });

  it("returns [] defensively on bad input", () => {
    expect(evaluateWatchTriggers(null, healthySnapshot)).toEqual([]);
    expect(evaluateWatchTriggers(conversion, null)).toEqual([]);
  });
});
