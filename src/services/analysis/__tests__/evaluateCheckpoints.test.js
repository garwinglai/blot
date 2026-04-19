import { describe, it, expect } from "vitest";
import { _testExports } from "../evaluateCheckpoints";

const {
  getAgeMultiplier,
  minHoursForDay,
  computeVariance,
  assessPerformance,
  assessLaunchHealth,
  checkContingencyTrigger,
  buildRecommendation,
  THRESHOLDS,
  AGE_MULTIPLIERS,
} = _testExports;

// ── getAgeMultiplier ──

describe("getAgeMultiplier", () => {
  it("returns 1.8 for day 1", () => {
    expect(getAgeMultiplier(1)).toBe(1.8);
  });
  it("returns 1.5 for day 2-3", () => {
    expect(getAgeMultiplier(2)).toBe(1.5);
    expect(getAgeMultiplier(3)).toBe(1.5);
  });
  it("returns 1.2 for day 4-7", () => {
    expect(getAgeMultiplier(5)).toBe(1.2);
    expect(getAgeMultiplier(7)).toBe(1.2);
  });
  it("returns 1.0 for day 14+", () => {
    expect(getAgeMultiplier(14)).toBe(1.0);
    expect(getAgeMultiplier(30)).toBe(1.0);
  });
});

// ── minHoursForDay ──

describe("minHoursForDay", () => {
  it("day 1 requires 20 hours", () => {
    expect(minHoursForDay(1)).toBe(20);
  });
  it("day 3 requires 68 hours", () => {
    expect(minHoursForDay(3)).toBe(68);
  });
  it("day 7 requires 164 hours", () => {
    expect(minHoursForDay(7)).toBe(164);
  });
});

// ── computeVariance ──

describe("computeVariance", () => {
  it("computes CPA variance (positive = worse)", () => {
    const projected = { breakEvenCpaCents: 1000 };
    const actual = { cpa_cents: 1200 };
    const v = computeVariance(projected, actual);
    expect(v.cpa_pct).toBe(20); // 20% above target
  });

  it("computes negative CPA variance (better than projected)", () => {
    const projected = { breakEvenCpaCents: 1000 };
    const actual = { cpa_cents: 800 };
    const v = computeVariance(projected, actual);
    expect(v.cpa_pct).toBe(-20);
  });

  it("computes ROAS variance (negative = worse)", () => {
    const projected = { projectedRoas: 2.0 };
    const actual = { roas: 1.6 };
    const v = computeVariance(projected, actual);
    expect(v.roas_pct).toBe(-20);
  });

  it("computes ROAS positive variance (better)", () => {
    const projected = { projectedRoas: 2.0 };
    const actual = { roas: 2.6 };
    const v = computeVariance(projected, actual);
    expect(v.roas_pct).toBe(30);
  });

  it("computes conversions variance", () => {
    const projected = { projectedConversions: 50 };
    const actual = { conversions: 35 };
    const v = computeVariance(projected, actual);
    expect(v.conversions_pct).toBe(-30);
  });

  it("handles missing projected data gracefully", () => {
    const v = computeVariance({}, { cpa_cents: 1200, roas: 1.5 });
    expect(v.cpa_pct).toBeUndefined();
    expect(v.roas_pct).toBeUndefined();
  });

  it("computes spend pacing", () => {
    const projected = { totalSpendCents: 50000 };
    const actual = { spend_cents: 40000 };
    const v = computeVariance(projected, actual);
    expect(v.spend_pacing_pct).toBe(-20);
  });
});

// ── assessPerformance ──

describe("assessPerformance", () => {
  const baseActual = { impressions: 5000, clicks: 100, cpa_cents: 1000, spend_cents: 5000, cpm_cents: 1000 };

  it("on_track when CPA within scaled threshold", () => {
    const variance = { cpa_pct: 15 }; // 15% above
    const result = assessPerformance(variance, "learning_review", 1.0, baseActual);
    expect(result.verdict).toBe("on_track");
  });

  it("watch when CPA between on_track and watch thresholds", () => {
    const variance = { cpa_pct: 30 }; // 30% above
    const result = assessPerformance(variance, "learning_review", 1.0, baseActual);
    expect(result.verdict).toBe("watch");
  });

  it("underperforming when CPA exceeds watch threshold", () => {
    const variance = { cpa_pct: 50 }; // 50% above
    const result = assessPerformance(variance, "learning_review", 1.0, baseActual);
    expect(result.verdict).toBe("underperforming");
  });

  it("outperforming when CPA 20%+ below target", () => {
    const variance = { cpa_pct: -25 }; // 25% below target
    const result = assessPerformance(variance, "learning_review", 1.0, baseActual);
    expect(result.verdict).toBe("outperforming");
  });

  it("scales thresholds by age multiplier (day 3 more lenient)", () => {
    const variance = { cpa_pct: 28 }; // 28% above
    // At 1.0x multiplier: watch (28% > 20% threshold)
    const strict = assessPerformance(variance, "learning_review", 1.0, baseActual);
    expect(strict.verdict).toBe("watch");
    // At 1.5x multiplier (day 3): on_track (28% < 30% scaled threshold)
    const lenient = assessPerformance(variance, "learning_review", 1.5, baseActual);
    expect(lenient.verdict).toBe("on_track");
  });

  it("falls back to ROAS when no CPA variance", () => {
    const variance = { roas_pct: -30 }; // 30% worse ROAS (inverted: primary = +30)
    const result = assessPerformance(variance, "learning_review", 1.0, baseActual);
    expect(result.verdict).toBe("watch");
  });

  it("delegates to assessLaunchHealth for launch_health type", () => {
    const variance = { cpa_pct: 100 }; // would normally be underperforming
    const actual = { impressions: 5000, spend_cents: 3000, cpm_cents: 600 };
    const result = assessPerformance(variance, "launch_health", 1.0, actual);
    // launch_health ignores CPA, checks delivery
    expect(result.verdict).toBe("on_track");
    expect(result.reason).toBe("healthy_launch");
  });

  it("handles zero impressions (no conversion data)", () => {
    const variance = {};
    const actual = { impressions: 0, clicks: 0, spend_cents: 0, cpm_cents: 0 };
    const result = assessPerformance(variance, "early_signal", 1.0, actual);
    expect(result.verdict).toBe("underperforming");
    expect(result.reason).toBe("no_delivery");
  });

  it("handles impressions but no clicks", () => {
    const variance = {};
    const actual = { impressions: 500, clicks: 0, spend_cents: 200, cpm_cents: 400 };
    const result = assessPerformance(variance, "early_signal", 1.0, actual);
    expect(result.verdict).toBe("watch");
    expect(result.reason).toBe("no_clicks");
  });
});

// ── assessLaunchHealth ──

describe("assessLaunchHealth", () => {
  it("underperforming with zero impressions", () => {
    const result = assessLaunchHealth({ impressions: 0, spend_cents: 0, cpm_cents: 0 });
    expect(result.verdict).toBe("underperforming");
    expect(result.reason).toBe("no_delivery");
  });

  it("underperforming with impressions but zero spend", () => {
    const result = assessLaunchHealth({ impressions: 1000, spend_cents: 0, cpm_cents: 0 });
    expect(result.verdict).toBe("underperforming");
    expect(result.reason).toBe("no_spend");
  });

  it("watch with very high CPM (>$80)", () => {
    const result = assessLaunchHealth({ impressions: 1000, spend_cents: 10000, cpm_cents: 10000 });
    expect(result.verdict).toBe("watch");
    expect(result.reason).toBe("high_cpm");
  });

  it("on_track with healthy delivery", () => {
    const result = assessLaunchHealth({ impressions: 5000, spend_cents: 3000, cpm_cents: 600 });
    expect(result.verdict).toBe("on_track");
    expect(result.reason).toBe("healthy_launch");
  });
});

// ── checkContingencyTrigger ──

describe("checkContingencyTrigger", () => {
  describe("cpa_above_150pct", () => {
    it("fires when trailing CPA is 150%+ of target", () => {
      const result = checkContingencyTrigger("cpa_above_150pct", {
        recentCpa: 1500, targetCpaCents: 1000,
      });
      expect(result).not.toBeNull();
      expect(result.severity).toBe("underperforming");
    });

    it("does not fire when CPA is below 150%", () => {
      const result = checkContingencyTrigger("cpa_above_150pct", {
        recentCpa: 1400, targetCpaCents: 1000,
      });
      expect(result).toBeNull();
    });

    it("does not fire when no CPA data", () => {
      const result = checkContingencyTrigger("cpa_above_150pct", {
        recentCpa: null, targetCpaCents: 1000,
      });
      expect(result).toBeNull();
    });
  });

  describe("zero_conversions_day5", () => {
    it("fires after 5+ days with zero conversions", () => {
      const result = checkContingencyTrigger("zero_conversions_day5", {
        daysSinceLaunch: 6, totalConversionsAllTime: 0,
      });
      expect(result).not.toBeNull();
      expect(result.severity).toBe("underperforming");
    });

    it("does not fire before day 5", () => {
      const result = checkContingencyTrigger("zero_conversions_day5", {
        daysSinceLaunch: 4, totalConversionsAllTime: 0,
      });
      expect(result).toBeNull();
    });

    it("does not fire with conversions", () => {
      const result = checkContingencyTrigger("zero_conversions_day5", {
        daysSinceLaunch: 7, totalConversionsAllTime: 3,
      });
      expect(result).toBeNull();
    });
  });

  describe("creative_fatigue", () => {
    it("fires when frequency exceeds 3.0", () => {
      const result = checkContingencyTrigger("creative_fatigue", {
        avgFrequency: 3.5,
      });
      expect(result).not.toBeNull();
      expect(result.severity).toBe("watch");
    });

    it("does not fire when frequency below 3.0", () => {
      const result = checkContingencyTrigger("creative_fatigue", {
        avgFrequency: 2.5,
      });
      expect(result).toBeNull();
    });
  });

  describe("atc_no_purchase_day10", () => {
    it("fires for ADD_TO_CART campaigns after day 10 with zero conversions", () => {
      const result = checkContingencyTrigger("atc_no_purchase_day10", {
        daysSinceLaunch: 12, optimizationEvent: "ADD_TO_CART", totalConversionsAllTime: 0,
      });
      expect(result).not.toBeNull();
      expect(result.severity).toBe("watch");
    });

    it("does not fire for PURCHASE campaigns", () => {
      const result = checkContingencyTrigger("atc_no_purchase_day10", {
        daysSinceLaunch: 12, optimizationEvent: "PURCHASE", totalConversionsAllTime: 0,
      });
      expect(result).toBeNull();
    });

    it("does not fire before day 10", () => {
      const result = checkContingencyTrigger("atc_no_purchase_day10", {
        daysSinceLaunch: 8, optimizationEvent: "ADD_TO_CART", totalConversionsAllTime: 0,
      });
      expect(result).toBeNull();
    });
  });

  describe("unknown trigger", () => {
    it("returns null", () => {
      expect(checkContingencyTrigger("unknown_trigger", {})).toBeNull();
    });
  });
});

// ── buildRecommendation ──

describe("buildRecommendation", () => {
  const baseActual = { impressions: 10000, clicks: 200, conversions: 15, cpa_cents: 1200, roas: 1.8, spend_cents: 18000, cpm_cents: 1800 };
  const baseProjected = { projectedRoas: 2.0, breakEvenCpaCents: 1000 };

  it("launch_health on_track gives success message", () => {
    const assessment = { verdict: "on_track", reason: "healthy_launch", detail: "" };
    const r = buildRecommendation("launch_health", assessment, {}, baseActual, baseProjected);
    expect(r.text).toContain("launched successfully");
  });

  it("launch_health underperforming includes detail", () => {
    const assessment = { verdict: "underperforming", reason: "no_delivery", detail: "Campaign has zero impressions" };
    const r = buildRecommendation("launch_health", assessment, {}, { ...baseActual, impressions: 0 }, baseProjected);
    expect(r.actions).toContain("check_ad_account");
  });

  it("learning_review on_track includes CPA and ROAS", () => {
    const assessment = { verdict: "on_track", reason: "within_tolerance", detail: "" };
    const r = buildRecommendation("learning_review", assessment, {}, baseActual, baseProjected);
    expect(r.text).toContain("$12.00");
    expect(r.text).toContain("1.8x");
  });

  it("strategy_decision outperforming suggests scaling", () => {
    const assessment = { verdict: "outperforming", reason: "below_target", detail: "" };
    const r = buildRecommendation("strategy_decision", assessment, {}, baseActual, baseProjected);
    expect(r.text).toContain("Scale budget");
    expect(r.actions).toContain("scale_budget");
  });

  it("strategy_decision underperforming suggests pausing", () => {
    const assessment = { verdict: "underperforming", reason: "significantly_above_target", detail: "" };
    const r = buildRecommendation("strategy_decision", assessment, {}, baseActual, baseProjected);
    expect(r.actions).toContain("pause_campaign");
  });

  it("wrap_up includes total spend and conversions", () => {
    const assessment = { verdict: "on_track", reason: "within_tolerance", detail: "" };
    const r = buildRecommendation("wrap_up", assessment, {}, baseActual, baseProjected);
    expect(r.text).toContain("15 conversions");
    expect(r.text).toContain("$180.00");
    expect(r.text).toContain("Met or exceeded");
  });

  it("wrap_up underperforming says below projections", () => {
    const assessment = { verdict: "underperforming", reason: "significantly_above_target", detail: "" };
    const r = buildRecommendation("wrap_up", assessment, {}, baseActual, baseProjected);
    expect(r.text).toContain("Below projections");
  });
});

// ── Phase 4C: expected_cpa variance + regression_note ──

describe("computeVariance — Phase 4C expected_cpa_pct", () => {
  const projected = { breakEvenCpaCents: 5000, projectedRoas: 2, projectedConversions: 40, totalSpendCents: 100000 };
  const actual = { cpa_cents: 3000, roas: 2.5, conversions: 50, spend_cents: 90000, impressions: 50000 };

  it("does NOT write expected_cpa_pct when plan_data.expected_cpa_cents is absent", () => {
    const v = computeVariance(projected, actual, { /* no expected_cpa_cents */ });
    expect(v.expected_cpa_pct).toBeUndefined();
  });

  it("writes expected_cpa_pct when plan_data.expected_cpa_cents is present", () => {
    const v = computeVariance(projected, actual, { expected_cpa_cents: 2500 });
    // actual 3000 vs expected 2500 → +20%
    expect(v.expected_cpa_pct).toBe(20);
  });

  it("expected_cpa_pct is negative when actual beats historical", () => {
    const better = { ...actual, cpa_cents: 2000 };
    const v = computeVariance(projected, better, { expected_cpa_cents: 2500 });
    expect(v.expected_cpa_pct).toBe(-20);
  });

  it("does not write expected_cpa_pct when planData is null", () => {
    const v = computeVariance(projected, actual, null);
    expect(v.expected_cpa_pct).toBeUndefined();
  });

  it("does not write expected_cpa_pct when actual.cpa_cents is 0", () => {
    const noCpa = { ...actual, cpa_cents: 0 };
    const v = computeVariance(projected, noCpa, { expected_cpa_cents: 2500 });
    expect(v.expected_cpa_pct).toBeUndefined();
  });
});

describe("assessPerformance — Phase 4C regression_note", () => {
  const actual = { cpa_cents: 3000, conversions: 10, impressions: 10000, clicks: 120, spend_cents: 30000 };

  it("no regression_note when expected_cpa_pct is undefined", () => {
    const variance = { cpa_pct: 0 };
    const result = assessPerformance(variance, "learning_review", 1.0, actual);
    expect(result.regression_note).toBeUndefined();
  });

  it("no regression_note when expected_cpa_pct is 20 or below (threshold)", () => {
    const variance = { cpa_pct: 0, expected_cpa_pct: 20 };
    const result = assessPerformance(variance, "learning_review", 1.0, actual);
    expect(result.regression_note).toBeUndefined();
  });

  it("attaches regression_note when expected_cpa_pct is >20 even if breakeven variance is on-track", () => {
    // cpa_pct = 0 (at break-even target) but expected_cpa_pct = 40 (40% over historical norm)
    const variance = { cpa_pct: 0, expected_cpa_pct: 40 };
    const result = assessPerformance(variance, "learning_review", 1.0, actual);
    expect(result.verdict).toBe("on_track"); // verdict unchanged
    expect(result.regression_note).toMatch(/40%/);
    expect(result.regression_note).toMatch(/historical norm/i);
  });

  it("regression_note attached even when verdict is outperforming (breakeven)", () => {
    // CPA well below break-even (-40%) but still above user's historical norm (+25%)
    const variance = { cpa_pct: -40, expected_cpa_pct: 25 };
    const result = assessPerformance(variance, "learning_review", 1.0, actual);
    expect(result.verdict).toBe("outperforming");
    expect(result.regression_note).toMatch(/25%/);
  });

  it("no regression_note when expected_cpa_pct is negative (improving vs historical)", () => {
    const variance = { cpa_pct: 5, expected_cpa_pct: -10 };
    const result = assessPerformance(variance, "learning_review", 1.0, actual);
    expect(result.regression_note).toBeUndefined();
  });

  it("regression_note survives the early-delivery fallback path (no conversion data)", () => {
    // No conversion yet — primary is null, but we might still want the note
    // Note: this path is pre-conversion, so regression won't apply realistically.
    // Verified it doesn't crash the assessment.
    const variance = { expected_cpa_pct: 30 }; // no cpa_pct
    const earlyActual = { cpa_cents: 0, conversions: 0, impressions: 500, clicks: 10 };
    const result = assessPerformance(variance, "learning_review", 1.0, earlyActual);
    expect(result.verdict).toBe("on_track");
    expect(result.regression_note).toMatch(/30%/);
  });
});
