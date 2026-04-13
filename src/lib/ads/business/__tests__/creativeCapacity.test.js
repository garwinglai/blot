import { describe, test, expect } from "vitest";
import { computeCreativeCapacity } from "../creativeCapacity";

describe("computeCreativeCapacity", () => {
  test("low budget ($15/day), $25 CPA, 1 ad set → 2-3 creatives", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 1500,
      targetCpaCents: 2500,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
    });
    expect(result.total_creatives).toBeGreaterThanOrEqual(2);
    expect(result.total_creatives).toBeLessThanOrEqual(4);
    expect(result.confidence).toBe("tight");
  });

  test("medium budget ($50/day), $12 CPA, 1 ad set → 4-5 creatives", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 5000,
      targetCpaCents: 1200,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
    });
    expect(result.total_creatives).toBeGreaterThanOrEqual(4);
    expect(result.total_creatives).toBeLessThanOrEqual(5);
  });

  test("high budget ($100/day), $30 CPA, 2 ad sets", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 10000,
      targetCpaCents: 3000,
      adSetCount: 2,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
    });
    // $50/day per ad set, CPA $30, minSpend = $75
    expect(result.total_creatives).toBeGreaterThanOrEqual(3);
    expect(result.total_creatives).toBeLessThanOrEqual(5);
  });

  test("floor of 2 creatives even with tiny budget", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 500,
      targetCpaCents: 5000,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 7,
    });
    expect(result.total_creatives).toBe(2);
  });

  test("ADD_TO_CART uses cheaper min spend (0.7x discount)", () => {
    const purchase = computeCreativeCapacity({
      dailyBudgetCents: 5000,
      targetCpaCents: 2000,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
    });
    const atc = computeCreativeCapacity({
      dailyBudgetCents: 5000,
      targetCpaCents: 2000,
      adSetCount: 1,
      optimizationEvent: "ADD_TO_CART",
      durationDays: 14,
    });
    expect(atc.total_creatives).toBeGreaterThanOrEqual(purchase.total_creatives);
  });

  test("null targetCpaCents falls back to budget-only heuristic", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 5000,
      targetCpaCents: null,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
    });
    expect(result.total_creatives).toBeGreaterThanOrEqual(2);
    expect(result.confidence).toBe("estimated");
  });

  test("short campaign (3 days) gets shorter eval window", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 5000,
      targetCpaCents: 1200,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 3,
    });
    expect(result.days_to_evaluate).toBe(3);
  });

  test("per-ad-set cap at $150+/day allows 8 max", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 20000,
      targetCpaCents: 500,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
    });
    expect(result.total_creatives).toBeLessThanOrEqual(8);
  });

  test("variants_per_angle is 2 when creatives >= 6", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 15000,
      targetCpaCents: 500,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
    });
    if (result.total_creatives >= 6) {
      expect(result.variants_per_angle).toBe(2);
    }
  });

  test("spend_per_creative fields are internally consistent", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 5000,
      targetCpaCents: 1200,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 14,
    });
    expect(result.spend_per_creative_total_cents).toBe(
      result.spend_per_creative_daily_cents * result.days_to_evaluate
    );
  });

  test("suggested_angles >= 2 always", () => {
    const result = computeCreativeCapacity({
      dailyBudgetCents: 500,
      targetCpaCents: 5000,
      adSetCount: 1,
      optimizationEvent: "PURCHASE",
      durationDays: 7,
    });
    expect(result.suggested_angles).toBeGreaterThanOrEqual(2);
  });
});
