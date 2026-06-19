import { describe, it, expect } from "vitest";
import { buildTestStructure, learningFloorCents } from "../buildTestStructure";

const BASE = {
  dailyBudgetCents: 5000,
  durationDays: 14,
  targetCpaCents: 2625,
  adSetCount: 1,
  optimizationEvent: "PURCHASE",
};

describe("buildTestStructure", () => {
  it("structure_option is always Option A in v1", () => {
    expect(buildTestStructure(BASE).structure_option).toBe("A_multi_ad_single_adset");
    // Even with 10× budget, structure stays A — Option B surfaces in restraint, not here
    expect(buildTestStructure({ ...BASE, dailyBudgetCents: 50000 }).structure_option).toBe("A_multi_ad_single_adset");
  });

  it("ad_set_count and campaign_count match input + locked v1 single-campaign", () => {
    const r1 = buildTestStructure({ ...BASE, adSetCount: 1 });
    const r2 = buildTestStructure({ ...BASE, adSetCount: 2 });
    expect(r1.campaign_count).toBe(1);
    expect(r1.ad_set_count).toBe(1);
    expect(r2.ad_set_count).toBe(2);
  });

  it("angles_under_test is empty at draft", () => {
    const r = buildTestStructure(BASE);
    expect(r.angles_under_test).toEqual([]);
    expect(r.hooks_under_test).toBeUndefined();
  });

  it("significance_thresholds match master Section 3 verbatim", () => {
    expect(buildTestStructure(BASE).significance_thresholds).toEqual({
      p_value_max: 0.05,
      min_outperformance_pct: 15,
      min_impressions_per_variant: 500,
      min_conversions_per_variant: 25,
    });
  });

  it("minimum_data_window matches master Section 3 verbatim", () => {
    expect(buildTestStructure(BASE).minimum_data_window).toEqual({
      min_days_before_evaluation: 3,
      force_decision_at_day: 5,
      min_events_for_winner_call: 25,
    });
  });

  it("angles_planned + ad_count derived from existing computeCreativeCapacity / computeAdsPerAdSet", () => {
    const r = buildTestStructure(BASE);
    expect(r.angles_planned).toBeGreaterThanOrEqual(2);
    expect(r.ad_count).toBeGreaterThanOrEqual(2); // computeAdsPerAdSet floor (hard validity)
  });

  it("persists ads_per_angle from creativeCapacity.variants_per_angle", () => {
    // creativeCapacity computes variants_per_angle (1 when <6 creatives, 2 when ≥6)
    // and the buildTestStructure surface now carries it through for the Phase 1
    // recommended-split prompt. Previously discarded.
    const r = buildTestStructure(BASE);
    expect(r.ads_per_angle).toBeGreaterThanOrEqual(1);
    expect(r.ads_per_angle).toBeLessThanOrEqual(2);
  });

  it("persists confidence label from creativeCapacity", () => {
    // confidence is "tight" | "moderate" | "high" | "estimated" — the Phase 1
    // prompt can flag tight budgets without re-deriving the math.
    const r = buildTestStructure(BASE);
    expect(["tight", "moderate", "high", "estimated"]).toContain(r.confidence);
  });
});

describe("learningFloorCents", () => {
  it("computes 3× target_cpa × 50 / 7 anchor", () => {
    // targetCpa 2625 → 2625*50/7 ≈ 18750
    expect(learningFloorCents(2625)).toBe(Math.round((2625 * 50) / 7));
  });

  it("returns 0 for missing target_cpa", () => {
    expect(learningFloorCents(0)).toBe(0);
    expect(learningFloorCents(null)).toBe(0);
  });
});
