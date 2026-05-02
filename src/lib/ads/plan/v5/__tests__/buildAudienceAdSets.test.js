import { describe, it, expect } from "vitest";
import { buildAudienceAdSets } from "../buildAudienceAdSets";

const AUDIENCES = {
  past_customers_audience_id: "aud_past",
  lookalike_audience_id: "aud_lal",
  list_name: "Customers",
};
const GEO = { countries: ["US"], states: [] };
const BANDS = [{ stage: "click", low_pct: 1.2, high_pct: 1.8 }];

describe("buildAudienceAdSets", () => {
  it("single ad set when count === 1", () => {
    const sets = buildAudienceAdSets({ adSetCount: 1, dailyBudgetCents: 5000, geo: GEO, customerListAudiences: AUDIENCES, expectedFunnelBands: BANDS });
    expect(sets).toHaveLength(1);
    expect(sets[0].role).toBe("prospecting");
    expect(sets[0].budget_split_pct).toBe(100);
  });

  it("prospecting has Advantage+ ON, LAL signal in custom_audiences, past-customers excluded, age 18-65", () => {
    const sets = buildAudienceAdSets({ adSetCount: 1, dailyBudgetCents: 5000, geo: GEO, customerListAudiences: AUDIENCES, expectedFunnelBands: BANDS });
    const s = sets[0];
    expect(s.targeting.advantage_plus_audience).toBe(true);
    expect(s.targeting.age_range).toEqual({ min: 18, max: 65 });
    expect(s.targeting.custom_audiences.some((a) => a.role === "lookalike_1pct")).toBe(true);
    expect(s.targeting.excluded_custom_audiences.some((a) => a.role === "past_customers")).toBe(true);
  });

  it("retention added when adSetCount === 2 + past_customers_audience_id present", () => {
    const sets = buildAudienceAdSets({ adSetCount: 2, dailyBudgetCents: 10000, geo: GEO, customerListAudiences: AUDIENCES, expectedFunnelBands: BANDS });
    expect(sets).toHaveLength(2);
    expect(sets[0].role).toBe("prospecting");
    expect(sets[1].role).toBe("retention");
    expect(sets[1].targeting.advantage_plus_audience).toBe(false);
    expect(sets[1].targeting.custom_audiences.some((a) => a.role === "past_customers")).toBe(true);
  });

  it("retention drops back to single ad set when no past-customers audience", () => {
    const sets = buildAudienceAdSets({ adSetCount: 2, dailyBudgetCents: 10000, geo: GEO, customerListAudiences: null, expectedFunnelBands: BANDS });
    expect(sets).toHaveLength(1);
  });

  it("budget_split_pct sums to 100 when retention added", () => {
    const sets = buildAudienceAdSets({ adSetCount: 2, dailyBudgetCents: 10000, geo: GEO, customerListAudiences: AUDIENCES, expectedFunnelBands: BANDS });
    const sum = sets.reduce((s, x) => s + x.budget_split_pct, 0);
    expect(Math.abs(sum - 100)).toBeLessThanOrEqual(1); // rounding
  });

  it("optimization_event + source recorded on every ad set", () => {
    const sets = buildAudienceAdSets({ adSetCount: 2, dailyBudgetCents: 10000, geo: GEO, customerListAudiences: AUDIENCES, optimizationEvent: "PURCHASE", expectedFunnelBands: BANDS });
    for (const s of sets) {
      expect(s.optimization_event).toBe("PURCHASE");
      expect(s.optimization_event_source).toBe("computeOptimizationEventCascade");
    }
  });

  it("expected_funnel_bands attached to every ad set", () => {
    const sets = buildAudienceAdSets({ adSetCount: 2, dailyBudgetCents: 10000, geo: GEO, customerListAudiences: AUDIENCES, expectedFunnelBands: BANDS });
    for (const s of sets) expect(s.expected_funnel_bands).toEqual(BANDS);
  });

  it("SAC regime strips lookalikes + forces Advantage+", () => {
    const sets = buildAudienceAdSets({ adSetCount: 1, dailyBudgetCents: 5000, geo: GEO, customerListAudiences: AUDIENCES, expectedFunnelBands: BANDS, constraintRegime: "SPECIAL_AD_CATEGORY" });
    const s = sets[0];
    expect(s.targeting.custom_audiences.some((a) => a.role === "lookalike_1pct")).toBe(false);
    expect(s.targeting.advantage_plus_audience).toBe(true);
    expect(s.targeting.age_range.min).toBe(18);
    expect(s.targeting.age_range.max).toBe(65);
  });

  // Per-ad-set band differentiation (master §7).
  describe("buildBandsForRole callback (per-ad-set bands)", () => {
    it("invokes the builder with each ad set's role", () => {
      const seen = [];
      buildAudienceAdSets({
        adSetCount: 2, dailyBudgetCents: 10000, geo: GEO, customerListAudiences: AUDIENCES,
        buildBandsForRole: (role) => {
          seen.push(role);
          return [{ stage: "click", low_pct: role === "retargeting" ? 1.92 : 1.2, high_pct: 2.4 }];
        },
      });
      expect(seen).toContain("prospecting");
      expect(seen).toContain("retargeting");
    });

    it("attaches role-specific bands to each ad set", () => {
      const sets = buildAudienceAdSets({
        adSetCount: 2, dailyBudgetCents: 10000, geo: GEO, customerListAudiences: AUDIENCES,
        buildBandsForRole: (role) => [{ stage: "click", role_marker: role }],
      });
      const prospecting = sets.find((s) => s.role === "prospecting");
      const retention = sets.find((s) => s.role === "retention");
      expect(prospecting.expected_funnel_bands[0].role_marker).toBe("prospecting");
      expect(retention.expected_funnel_bands[0].role_marker).toBe("retargeting");
    });

    it("falls back to legacy expectedFunnelBands when callback omitted", () => {
      const sets = buildAudienceAdSets({
        adSetCount: 2, dailyBudgetCents: 10000, geo: GEO, customerListAudiences: AUDIENCES,
        expectedFunnelBands: BANDS,
      });
      for (const s of sets) expect(s.expected_funnel_bands).toEqual(BANDS);
    });

    it("falls back to legacy bands if callback returns non-array", () => {
      const sets = buildAudienceAdSets({
        adSetCount: 2, dailyBudgetCents: 10000, geo: GEO, customerListAudiences: AUDIENCES,
        expectedFunnelBands: BANDS,
        buildBandsForRole: () => null,
      });
      for (const s of sets) expect(s.expected_funnel_bands).toEqual(BANDS);
    });
  });
});
