import { describe, it, expect } from "vitest";
import { rollupMetricsFromCampaigns } from "../rollupMetricsFromCampaigns";

// Helper: build a mock campaign object matching the shape from /api/ads/meta/campaigns
function mockCampaign({
  id = "c1",
  name = "Test Campaign",
  objective = "Conversions",
  objectiveRaw = "OUTCOME_SALES",
  spendCents = 100000, // $1000
  impressions = 50000,
  clicks = 1000,
  conversions = 30,
  cpmCents = null,
  ctrPct = null,
  costPerResultCents = null,
  daysAgo = 30,
} = {}) {
  const updatedTime = new Date(Date.now() - daysAgo * 86400000).toISOString();
  return {
    id,
    name,
    objective,
    objectiveRaw,
    updatedTime,
    insights: {
      spend: spendCents,
      impressions,
      clicks,
      conversions,
      cpm: cpmCents != null ? cpmCents : Math.round((spendCents / impressions) * 1000),
      ctr: ctrPct != null ? ctrPct : Math.round((clicks / impressions) * 10000) / 100,
      costPerResult: costPerResultCents != null
        ? costPerResultCents
        : conversions > 0
          ? Math.round(spendCents / conversions)
          : 0,
    },
  };
}

describe("rollupMetricsFromCampaigns", () => {
  describe("empty input", () => {
    it("returns nulls when no campaigns provided", () => {
      const result = rollupMetricsFromCampaigns({ campaigns: [], currentObjective: "OUTCOME_SALES" });
      expect(result.blendedCpmCents).toBeNull();
      expect(result.blendedCtrPct).toBeNull();
      expect(result.blendedCvrPct).toBeNull();
      expect(result.matchedCostPerResultCents).toBeNull();
      expect(result.campaignCount).toBe(0);
    });

    it("returns nulls when called with no args", () => {
      const result = rollupMetricsFromCampaigns();
      expect(result.campaignCount).toBe(0);
    });

    it("filters out campaigns with zero spend", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [mockCampaign({ spendCents: 0 })],
        currentObjective: "OUTCOME_SALES",
      });
      expect(result.campaignCount).toBe(0);
    });
  });

  describe("single campaign", () => {
    it("uses the campaign's metrics directly when only one is provided", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [mockCampaign({
          spendCents: 100000, // $1000
          impressions: 50000,
          clicks: 1000,
          conversions: 30,
        })],
        currentObjective: "OUTCOME_SALES",
      });
      // CPM = (1000 / 50000) × 1000 = $20 = 2000 cents
      expect(result.blendedCpmCents).toBe(2000);
      // CTR = 1000 / 50000 = 2%
      expect(result.blendedCtrPct).toBe(2);
      // CVR is intentionally NOT blended from past Meta campaigns —
      // product/landing-page-specific, not an account signal. Always null.
      expect(result.blendedCvrPct).toBeNull();
      // CPA = 100000 / 30 = 3333 cents
      expect(result.matchedCostPerResultCents).toBe(3333);
      expect(result.campaignCount).toBe(1);
      expect(result.matchedObjectiveCount).toBe(1);
    });

    it("does not blend CVR from past data — CVR stays at industry downstream", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [mockCampaign({ clicks: 500, conversions: 25 })],
        currentObjective: "OUTCOME_SALES",
      });
      // Even with 5% derived CVR (25/500), the rollup does not propagate it.
      expect(result.blendedCvrPct).toBeNull();
    });
  });

  describe("multi-campaign blending", () => {
    it("weights recent + high-spend campaigns more heavily than old + low-spend", () => {
      // Recent + big spend: $5000 spend, 10 days ago, CPM $15
      // Old + small spend: $200 spend, 200 days ago, CPM $50
      // Blended should be much closer to $15 than $50
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({
            id: "recent",
            spendCents: 500000,
            impressions: 333333,
            daysAgo: 10,
          }),
          mockCampaign({
            id: "old",
            spendCents: 20000,
            impressions: 4000, // pushes CPM to $50
            daysAgo: 200,
          }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      // The recent/big-spend campaign dominates → blend should be close to 1500 cents
      expect(result.blendedCpmCents).toBeLessThan(2000); // Much closer to recent value than naive average
      expect(result.campaignCount).toBe(2);
    });

    it("provides a per-campaign breakdown with weights summing to 1", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({ id: "a", spendCents: 100000 }),
          mockCampaign({ id: "b", spendCents: 100000 }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      expect(result.perCampaign).toHaveLength(2);
      const totalWeight = result.perCampaign.reduce((s, r) => s + r.weight, 0);
      expect(totalWeight).toBeCloseTo(1, 4);
      // Equal-spend, equal-recency campaigns get equal weight
      expect(result.perCampaign[0].weight).toBeCloseTo(0.5, 2);
      expect(result.perCampaign[1].weight).toBeCloseTo(0.5, 2);
    });

    it("aggregates total spend across campaigns", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({ spendCents: 100000 }),
          mockCampaign({ spendCents: 250000 }),
          mockCampaign({ spendCents: 50000 }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      expect(result.totalSpendCents).toBe(400000);
    });

    it("CPM aggregates as Σspend / Σimpressions × 1000 (NOT a spend-weighted mean of per-campaign CPMs)", () => {
      // Two equal-spend campaigns with very different impression counts.
      // Per-campaign CPM: A = $20, B = $100.
      // Wrong (spend-weighted mean of CPMs): (20 + 100) / 2 = $60.
      // Correct (aggregate): $200 / 11,000 × 1,000 = $18.18.
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({ id: "a", spendCents: 10000, impressions: 5000, daysAgo: 10 }),  // $100, CPM $20
          mockCampaign({ id: "b", spendCents: 10000, impressions: 1000, daysAgo: 10 }),  // $100, CPM $100
        ],
        currentObjective: "OUTCOME_SALES",
      });
      // 20000 cents / 6000 impressions × 1000 = 3333 cents = $33.33
      // (Not the user-friendly $200/11k example — using equal recency for clarity.)
      expect(result.blendedCpmCents).toBe(3333);
    });

    it("CTR aggregates as Σclicks / Σimpressions × 100 (NOT a spend-weighted mean of per-campaign CTRs)", () => {
      // A: 1000 clicks / 100k impressions = 1.0%
      // B: 100 clicks / 1k impressions = 10%
      // Aggregate: 1100 / 101,000 × 100 = 1.089% — driven by the high-impression campaign.
      // Spend-weighted mean (wrong): (1.0 + 10) / 2 = 5.5%.
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({ id: "a", spendCents: 10000, impressions: 100000, clicks: 1000, daysAgo: 10 }),
          mockCampaign({ id: "b", spendCents: 10000, impressions: 1000, clicks: 100, daysAgo: 10 }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      // 1100/101000 = 0.01089... → 1.09 after rounding to 2 decimals
      expect(result.blendedCtrPct).toBeCloseTo(1.09, 2);
    });
  });

  describe("strict objective matching", () => {
    it("only blends CPA from matching-objective campaigns", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({ id: "sales1", objectiveRaw: "OUTCOME_SALES", costPerResultCents: 3000 }),
          mockCampaign({ id: "leads1", objectiveRaw: "OUTCOME_LEADS", costPerResultCents: 800 }),
          mockCampaign({ id: "sales2", objectiveRaw: "OUTCOME_SALES", costPerResultCents: 4000 }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      expect(result.matchedObjectiveCount).toBe(2);
      // Matched CPA blends only the two sales campaigns ($30 and $40), excludes $8 leads
      expect(result.matchedCostPerResultCents).toBeGreaterThanOrEqual(3000);
      expect(result.matchedCostPerResultCents).toBeLessThanOrEqual(4000);
    });

    it("blends CPM/CTR/CVR ONLY from matching-objective campaigns (strict mode)", () => {
      // A Click campaign with high CTR (Meta optimized for clicks) should NOT
      // contaminate a Sales campaign's CTR projection.
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({
            id: "sales1", objectiveRaw: "OUTCOME_SALES",
            spendCents: 100000, impressions: 50000, clicks: 1000, conversions: 30,
          }),
          mockCampaign({
            id: "traffic1", objectiveRaw: "OUTCOME_TRAFFIC",
            spendCents: 100000, impressions: 50000, clicks: 5000, conversions: 2500, // 10% CTR, 50% CVR
          }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      // Only the sales campaign contributes — Traffic campaign's inflated CTR/CVR is excluded
      expect(result.matchedObjectiveCount).toBe(1);
      // CTR should reflect the sales campaign only (2%), NOT a blend with the 10% traffic CTR
      expect(result.blendedCtrPct).toBe(2);
      // CVR is never propagated by the rollup — always null. Industry CVR
      // is applied downstream in resolveCalibratedMetrics.
      expect(result.blendedCvrPct).toBeNull();
    });

    it("returns null blended metrics when no campaigns match the current objective", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({ objectiveRaw: "OUTCOME_LEADS" }),
          mockCampaign({ objectiveRaw: "OUTCOME_TRAFFIC" }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      expect(result.matchedObjectiveCount).toBe(0);
      // ALL blended metrics return null because no campaigns match — calibration
      // is objective-specific and there's no usable signal here.
      expect(result.matchedCostPerResultCents).toBeNull();
      expect(result.blendedCpmCents).toBeNull();
      expect(result.blendedCtrPct).toBeNull();
      expect(result.blendedCvrPct).toBeNull();
    });

    it("preserves non-matching campaigns in perCampaign for UI display (with weight 0)", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({ id: "sales1", objectiveRaw: "OUTCOME_SALES" }),
          mockCampaign({ id: "leads1", objectiveRaw: "OUTCOME_LEADS" }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      // Both visible in the breakdown
      expect(result.perCampaign).toHaveLength(2);
      // Sales gets full weight (only matching campaign), Leads gets 0
      const sales = result.perCampaign.find((p) => p.id === "sales1");
      const leads = result.perCampaign.find((p) => p.id === "leads1");
      expect(sales.weight).toBe(1);
      expect(leads.weight).toBe(0);
      expect(sales.matchesObjective).toBe(true);
      expect(leads.matchesObjective).toBe(false);
    });

    it("returns the current objective in the result", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [mockCampaign()],
        currentObjective: "OUTCOME_SALES",
      });
      expect(result.objective).toBe("OUTCOME_SALES");
    });
  });

  describe("range and spread detection", () => {
    it("returns the CPA range across selections", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({ id: "a", costPerResultCents: 2000 }),
          mockCampaign({ id: "b", costPerResultCents: 3500 }),
          mockCampaign({ id: "c", costPerResultCents: 2800 }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      expect(result.rangeCostPerResult).toEqual({ low: 2000, high: 3500 });
    });

    it("flags wide spread (>50% of midpoint)", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({ id: "a", costPerResultCents: 1500 }),
          mockCampaign({ id: "b", costPerResultCents: 5000 }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      expect(result.wideSpread).toBe(true);
    });

    it("does not flag narrow spread", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({ id: "a", costPerResultCents: 3000 }),
          mockCampaign({ id: "b", costPerResultCents: 3200 }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      expect(result.wideSpread).toBe(false);
    });

    it("returns null range with single campaign", () => {
      const result = rollupMetricsFromCampaigns({
        campaigns: [mockCampaign()],
        currentObjective: "OUTCOME_SALES",
      });
      expect(result.rangeCostPerResult).toBeNull();
    });
  });

  describe("recency decay", () => {
    it("a 30-day-old campaign weighs more than a 200-day-old campaign", () => {
      // Equal spend, different ages
      const result = rollupMetricsFromCampaigns({
        campaigns: [
          mockCampaign({ id: "recent", daysAgo: 15, spendCents: 100000 }),
          mockCampaign({ id: "old", daysAgo: 200, spendCents: 100000 }),
        ],
        currentObjective: "OUTCOME_SALES",
      });
      const recent = result.perCampaign.find((p) => p.id === "recent");
      const old = result.perCampaign.find((p) => p.id === "old");
      expect(recent.weight).toBeGreaterThan(old.weight);
    });
  });
});
