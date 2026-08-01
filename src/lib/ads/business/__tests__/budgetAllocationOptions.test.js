import { describe, it, expect } from "vitest";
import { computeBudgetAllocationOptions } from "../budgetAllocationOptions";

const keys = (r) => r.options.map((o) => o.key);
const opt = (r, k) => r.options.find((o) => o.key === k);

describe("computeBudgetAllocationOptions", () => {
  it("returns null on invalid inputs", () => {
    expect(computeBudgetAllocationOptions({})).toBeNull();
    expect(computeBudgetAllocationOptions({ envelopeCents: 0, period: "monthly", floorDailyCents: 5000 })).toBeNull();
    expect(computeBudgetAllocationOptions({ envelopeCents: 200000, period: "monthly", floorDailyCents: 0 })).toBeNull();
  });

  it("monthly whose even daily clears the floor → single spread_even option", () => {
    // $3000/month = $100/day; floor $65/day → even clears it.
    const r = computeBudgetAllocationOptions({ envelopeCents: 300000, period: "monthly", floorDailyCents: 6500 });
    expect(r.even_daily_cents).toBe(10000);
    expect(r.even_clears_learning).toBe(true);
    expect(keys(r)).toEqual(["spread_even"]);
    expect(r.recommended_key).toBe("spread_even");
    expect(opt(r, "spread_even").clears_learning).toBe(true);
  });

  it("monthly below floor but ≥7 days at floor → concentrate is recommended", () => {
    // $2000/month, floor $200/day → even $67 < floor; days_at_floor = 10 (≥7).
    const r = computeBudgetAllocationOptions({ envelopeCents: 200000, period: "monthly", floorDailyCents: 20000 });
    expect(r.even_daily_cents).toBe(6667);
    expect(r.even_clears_learning).toBe(false);
    expect(r.days_at_floor).toBe(10);
    expect(keys(r)).toEqual(["clear_learning", "spread_thin", "raise_budget"]);
    expect(r.recommended_key).toBe("clear_learning");
    expect(opt(r, "clear_learning")).toMatchObject({ daily_cents: 20000, duration_days: 10, clears_learning: true });
    expect(opt(r, "spread_thin").clears_learning).toBe(false);
    expect(opt(r, "raise_budget")).toMatchObject({ daily_cents: 20000, duration_days: 30, total_cents: 600000 });
  });

  it("monthly that can't clear learning even once → raise_budget is recommended", () => {
    // Ellie Pad shape: $2000/month, floor $575/day → days_at_floor = 3 (<7).
    const r = computeBudgetAllocationOptions({ envelopeCents: 200000, period: "monthly", floorDailyCents: 57500 });
    expect(r.days_at_floor).toBe(3);
    expect(r.clears_learning_at_floor).toBe(false);
    expect(r.recommended_key).toBe("raise_budget");
    expect(opt(r, "clear_learning").clears_learning).toBe(false); // 3 days < 7
    expect(opt(r, "raise_budget")).toMatchObject({ daily_cents: 57500, duration_days: 30, total_cents: 1725000 });
    expect(r.total_to_clear_learning_cents).toBe(57500 * 7);
  });

  it("one-time total → concentrate + raise (no spread_thin, no month horizon)", () => {
    const r = computeBudgetAllocationOptions({ envelopeCents: 500000, period: "total", floorDailyCents: 20000 });
    expect(r.even_daily_cents).toBeNull();
    expect(r.even_clears_learning).toBeNull();
    expect(r.monthly_to_sustain_floor_cents).toBeNull();
    expect(keys(r)).toEqual(["clear_learning", "raise_budget"]);
    expect(opt(r, "clear_learning")).toMatchObject({ daily_cents: 20000, duration_days: 25, clears_learning: true });
    expect(r.recommended_key).toBe("clear_learning");
  });

  it("exactly one recommended option always exists", () => {
    for (const floor of [5000, 20000, 57500, 100000]) {
      const r = computeBudgetAllocationOptions({ envelopeCents: 200000, period: "monthly", floorDailyCents: floor });
      expect(r.options.filter((o) => o.recommended).length).toBe(1);
      expect(r.recommended_key).toBeTruthy();
    }
  });
});
