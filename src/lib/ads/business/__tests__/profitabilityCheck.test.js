import { describe, it, expect } from "vitest";
import {
  computeProfitabilityCheck,
  computeProfitabilityFromCpa,
  extractBenchmarkMetrics,
} from "../profitabilityCheck";

// Reference: industry benchmarks for "Retail & E-commerce" — used as a realistic baseline.
//   cpm midpoint = $15.00 (1500 cents)
//   ctr = 1.8%
//   cvr = 1.6%
const RETAIL = { cpmCents: 1500, ctrPct: 1.8, cvrPct: 1.6 };

describe("computeProfitabilityCheck", () => {
  describe("input validation", () => {
    it("returns null when aovCents is missing", () => {
      const result = computeProfitabilityCheck({
        marginPercent: 40, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      expect(result).toBeNull();
    });

    it("returns null when marginPercent is zero", () => {
      const result = computeProfitabilityCheck({
        aovCents: 4000, marginPercent: 0, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      expect(result).toBeNull();
    });

    it("returns null when CPM is missing", () => {
      const result = computeProfitabilityCheck({
        aovCents: 4000, marginPercent: 40,
        ctrPct: 1.8, cvrPct: 1.6,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      expect(result).toBeNull();
    });

    it("returns null when called with no inputs", () => {
      expect(computeProfitabilityCheck()).toBeNull();
      expect(computeProfitabilityCheck({})).toBeNull();
    });
  });

  describe("verdict math", () => {
    it("returns green for a high-margin, high-AOV product (comfortably profitable)", () => {
      // $200 product, 70% margin → break-even ROAS = 1.43
      // Projected ROAS at retail benchmarks = (1.8/100 × 1.6/100 × 20000 × 1000) / 1500
      //                                     = 5760 / 1500 = 3.84
      // 3.84 / 1.43 = 2.69x break-even → comfortably above 1.15x buffer = GREEN
      const result = computeProfitabilityCheck({
        aovCents: 20000, marginPercent: 70, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      expect(result.verdict).toBe("green");
      expect(result.projectedRoas).toBeGreaterThan(result.breakEvenRoas * 1.15);
      expect(result.alternatives).toHaveLength(0);
    });

    it("returns red for a moderately unprofitable product", () => {
      // $50 product, 50% margin → break-even ROAS = 2.0
      // Projected ROAS = (0.018 × 0.016 × 5000 × 1000) / 1500 = 0.96
      // 0.96 < 2.0 × 0.85 (1.7) → RED
      // Required AOV to fix ≈ $120 (under 3x), so raise_price alt is generated
      const result = computeProfitabilityCheck({
        aovCents: 5000, marginPercent: 50, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      expect(result.verdict).toBe("red");
      expect(result.projectedRoas).toBeLessThan(result.breakEvenRoas * 0.85);
      expect(result.alternatives.length).toBeGreaterThan(0);
    });

    it("returns red with no alternatives for a deeply broken case", () => {
      // $5 product, 25% margin — even tripling the price wouldn't fix it.
      // Honest output: red, no realistic alternatives.
      const result = computeProfitabilityCheck({
        aovCents: 500, marginPercent: 25, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      expect(result.verdict).toBe("red");
      expect(result.alternatives).toEqual([]);
    });

    it("returns amber for a marginal case (within ±15% of break-even)", () => {
      // Tune AOV/margin so projected ROAS sits right at break-even.
      // Projected ROAS formula: (CTR/100 × CVR/100 × AOV × 1000) / CPM
      // Want projected ROAS ≈ 100/margin → solve for AOV
      // Pick margin = 50% → break-even ROAS = 2.0
      // Need projected ROAS ≈ 2.0 → AOV ≈ (2.0 × 1500) / (0.018 × 0.016 × 1000) ≈ 10417 cents
      const result = computeProfitabilityCheck({
        aovCents: 10417, marginPercent: 50, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      expect(result.verdict).toBe("amber");
      // Within ±15% of break-even
      const ratio = result.projectedRoas / result.breakEvenRoas;
      expect(ratio).toBeGreaterThanOrEqual(0.85);
      expect(ratio).toBeLessThan(1.15);
    });

    it("ROAS is independent of budget — same verdict regardless of spend", () => {
      const baseInputs = {
        aovCents: 4000, marginPercent: 40, ...RETAIL,
        durationDays: 14,
      };
      const small = computeProfitabilityCheck({ ...baseInputs, dailyBudgetCents: 1000 });
      const medium = computeProfitabilityCheck({ ...baseInputs, dailyBudgetCents: 5000 });
      const large = computeProfitabilityCheck({ ...baseInputs, dailyBudgetCents: 50000 });

      expect(small.verdict).toBe(medium.verdict);
      expect(medium.verdict).toBe(large.verdict);
      expect(small.projectedRoas).toBe(medium.projectedRoas);
      expect(medium.projectedRoas).toBe(large.projectedRoas);
    });
  });

  describe("funnel projections", () => {
    it("computes impressions, clicks, conversions, and revenue from inputs", () => {
      // Simple inputs to verify the math by hand.
      // Total spend = 100,000 cents = $1,000
      // Impressions = 100000 × 1000 / 1000 = 100,000
      // Clicks = 100000 × 0.02 = 2,000
      // Conversions = 2000 × 0.02 = 40
      // Revenue = 40 × 5000 = 200,000 cents = $2,000
      // ROAS = 200000 / 100000 = 2.0
      const result = computeProfitabilityCheck({
        aovCents: 5000, marginPercent: 50,
        cpmCents: 1000, ctrPct: 2.0, cvrPct: 2.0,
        dailyBudgetCents: 10000, durationDays: 10,
      });
      expect(result.totalSpendCents).toBe(100000);
      expect(result.projectedImpressions).toBe(100000);
      expect(result.projectedClicks).toBe(2000);
      expect(result.projectedConversions).toBe(40);
      expect(result.projectedRevenueCents).toBe(200000);
      expect(result.projectedRoas).toBe(2.0);
    });

    it("computes break-even ROAS and CPA from margin and AOV", () => {
      const result = computeProfitabilityCheck({
        aovCents: 5000, marginPercent: 40, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      // 100 / 40 = 2.5
      expect(result.breakEvenRoas).toBe(2.5);
      // 5000 × 0.4 = 2000 cents = $20
      expect(result.breakEvenCpaCents).toBe(2000);
    });

    it("computes profit as gross profit minus total spend", () => {
      const result = computeProfitabilityCheck({
        aovCents: 5000, marginPercent: 50,
        cpmCents: 1000, ctrPct: 2.0, cvrPct: 2.0,
        dailyBudgetCents: 10000, durationDays: 10,
      });
      // Revenue = 200,000, gross profit = 100,000, spend = 100,000, net = 0
      expect(result.projectedProfitCents).toBe(0);
    });
  });

  describe("alternatives", () => {
    it("suggests raising price when current price is mildly too low", () => {
      // $50 product at 50% margin — required AOV ≈ $120 (within 3x)
      const result = computeProfitabilityCheck({
        aovCents: 5000, marginPercent: 50, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      const raisePrice = result.alternatives.find(a => a.type === "raise_price");
      expect(raisePrice).toBeDefined();
      expect(raisePrice.newAovCents).toBeGreaterThan(5000);
      expect(raisePrice.newAovCents).toBeLessThanOrEqual(15000);
    });

    it("does not suggest a 3x+ price hike (unrealistic)", () => {
      // Extremely small AOV — even 3x wouldn't fix it
      const result = computeProfitabilityCheck({
        aovCents: 500, marginPercent: 30, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      const raisePrice = result.alternatives.find(a => a.type === "raise_price");
      // Either omitted, or suggests something within 3x
      if (raisePrice) {
        expect(raisePrice.newAovCents).toBeLessThanOrEqual(1500);
      }
    });

    it("suggests creative improvement when a 50% CTR lift would tip to green", () => {
      // Pick inputs where ctr lift gets us across the line
      // amber case: projected ROAS slightly below greenThreshold
      // 50% CTR lift → 1.5x ROAS, should clear greenThreshold
      const result = computeProfitabilityCheck({
        aovCents: 9000, marginPercent: 50, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      // This should be amber-ish, and a 1.5x boost should push it green
      const better = result.alternatives.find(a => a.type === "better_creative");
      if (result.verdict !== "green") {
        expect(better).toBeDefined();
      }
    });

    it("returns no alternatives when verdict is green", () => {
      const result = computeProfitabilityCheck({
        aovCents: 50000, marginPercent: 80, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      expect(result.verdict).toBe("green");
      expect(result.alternatives).toEqual([]);
    });

    it("caps alternatives at 3", () => {
      const result = computeProfitabilityCheck({
        aovCents: 3000, marginPercent: 35, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      expect(result.alternatives.length).toBeLessThanOrEqual(3);
    });
  });

  describe("gap percentage", () => {
    it("returns positive gap when projected exceeds break-even", () => {
      const result = computeProfitabilityCheck({
        aovCents: 50000, marginPercent: 80, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      expect(result.gapPct).toBeGreaterThan(0);
    });

    it("returns negative gap when projected is below break-even", () => {
      const result = computeProfitabilityCheck({
        aovCents: 2000, marginPercent: 25, ...RETAIL,
        dailyBudgetCents: 5000, durationDays: 14,
      });
      expect(result.gapPct).toBeLessThan(0);
    });
  });

});

describe("extractBenchmarkMetrics", () => {
  it("returns null fields when benchmarks is null", () => {
    expect(extractBenchmarkMetrics(null)).toEqual({
      cpmCents: null, ctrPct: null, cvrPct: null,
    });
  });

  it("returns null fields when benchmarks is undefined", () => {
    expect(extractBenchmarkMetrics()).toEqual({
      cpmCents: null, ctrPct: null, cvrPct: null,
    });
  });

  it("computes CPM as the midpoint of low and high", () => {
    const result = extractBenchmarkMetrics({
      cpm_low_cents: 1000, cpm_high_cents: 2000,
      ctr_pct: 1.8, conversion_rate_pct: 1.6,
    });
    expect(result.cpmCents).toBe(1500);
    expect(result.ctrPct).toBe(1.8);
    expect(result.cvrPct).toBe(1.6);
  });

  it("returns null cpmCents when low or high is missing", () => {
    const result = extractBenchmarkMetrics({
      cpm_low_cents: 1000,
      ctr_pct: 1.8, conversion_rate_pct: 1.6,
    });
    expect(result.cpmCents).toBeNull();
  });
});

describe("computeProfitabilityFromCpa — profit projection from a committed CPA", () => {
  it("returns null on missing/invalid inputs", () => {
    expect(computeProfitabilityFromCpa({})).toBeNull();
    expect(computeProfitabilityFromCpa({ cpaCents: 0, aovCents: 9900, marginPercent: 89, dailyBudgetCents: 10000, durationDays: 14 })).toBeNull();
  });

  it("derives conversions/roas/verdict from the CPA (Ellie Pad $9 pin)", () => {
    const r = computeProfitabilityFromCpa({ cpaCents: 900, aovCents: 9900, marginPercent: 89, dailyBudgetCents: 10000, durationDays: 14 });
    expect(r.totalSpendCents).toBe(140000);
    expect(r.projectedConversions).toBe(156); // 140000/900 = 155.5 → 156
    expect(r.projectedRoas).toBe(11); // aov/cpa = 9900/900
    expect(r.breakEvenCpaCents).toBe(8811); // 9900 × 0.89
    expect(r.verdict).toBe("green"); // 11 >> break-even ROAS 1.12
    expect(r.source).toBe("committed_cpa");
    // impressions/clicks unknowable from a CPA — null, not fabricated.
    expect(r.projectedImpressions).toBeNull();
    expect(r.projectedClicks).toBeNull();
  });

  it("flags red when the committed CPA exceeds break-even", () => {
    // CPA $120 on an $88.11 break-even → ROAS 0.83 < break-even 1.12 → red.
    const r = computeProfitabilityFromCpa({ cpaCents: 12000, aovCents: 9900, marginPercent: 89, dailyBudgetCents: 10000, durationDays: 14 });
    expect(r.verdict).toBe("red");
    expect(r.projectedProfitCents).toBeLessThan(0);
  });
});
