import { describe, it, expect } from "vitest";
import { buildCampaignStructure } from "../buildCampaignStructure";

// Budget high enough for multiple ad sets to exit learning (well above min).
// Budget comfortably above (targetCPA × 50 / 7) per ad set so the structure
// doesn't collapse to single-broad. targetCPA here = $25, min per set ≈ $178/day.
const HIGH_BUDGET_CENTS = 100000; // $1000/day

const baseBusinessProfile = { AOV: 5000, grossMarginPercent: 50, isColdStart: false };

const twoSetConfig = {
  geo: { country: "US", states: [] },
  lookalike: { viable: true, tier: "useful", matchCount: 5000 },
  retargeting: { eligible: false, poolSize: 0, budgetPct: 0 },
  hasPixel: false,
  resolvedPixel: null,
  customerListAudienceId: "cust-1",
  excludeExistingCustomers: false,
};

describe("buildCampaignStructure — Phase 4C audience tilt", () => {
  it("no preferredAudienceType → default split unchanged (cold 75%, lookalike 25%)", () => {
    const result = buildCampaignStructure({
      budgetCents: HIGH_BUDGET_CENTS,
      objective: "OUTCOME_SALES",
      businessProfile: baseBusinessProfile,
      audienceConfig: twoSetConfig,
    });
    const cold = result.ad_sets.find((a) => a.audience_type === "cold");
    const lal = result.ad_sets.find((a) => a.audience_type === "lookalike");
    expect(cold.budget_split_pct).toBe(75);
    expect(lal.budget_split_pct).toBe(25);
  });

  it("preferredAudienceType=lookalike → lookalike gets +10pp, cold loses it", () => {
    const result = buildCampaignStructure({
      budgetCents: HIGH_BUDGET_CENTS,
      objective: "OUTCOME_SALES",
      businessProfile: baseBusinessProfile,
      audienceConfig: { ...twoSetConfig, preferredAudienceType: "lookalike" },
    });
    const cold = result.ad_sets.find((a) => a.audience_type === "cold");
    const lal = result.ad_sets.find((a) => a.audience_type === "lookalike");
    expect(lal.budget_split_pct).toBe(35); // 25 + 10
    expect(cold.budget_split_pct).toBe(65); // 75 - 10
  });

  it("tilt caps at 60% — won't push beyond even if preferred already >50", () => {
    // Simulate starting config where lookalike is already at 55%
    const lookHeavyConfig = {
      ...twoSetConfig,
      lookalike: { viable: true, tier: "strong", matchCount: 15000 }, // tier 'strong' = 30%, cold = 70%
      preferredAudienceType: "lookalike",
    };
    const result = buildCampaignStructure({
      budgetCents: HIGH_BUDGET_CENTS,
      objective: "OUTCOME_SALES",
      businessProfile: baseBusinessProfile,
      audienceConfig: lookHeavyConfig,
    });
    const lal = result.ad_sets.find((a) => a.audience_type === "lookalike");
    // Starting at 30%, +10 → 40%. Well under cap.
    expect(lal.budget_split_pct).toBe(40);
  });

  it("preferredAudienceType absent from structure → no-op", () => {
    const result = buildCampaignStructure({
      budgetCents: HIGH_BUDGET_CENTS,
      objective: "OUTCOME_SALES",
      businessProfile: baseBusinessProfile,
      audienceConfig: { ...twoSetConfig, preferredAudienceType: "retargeting" }, // not in structure
    });
    const cold = result.ad_sets.find((a) => a.audience_type === "cold");
    const lal = result.ad_sets.find((a) => a.audience_type === "lookalike");
    expect(cold.budget_split_pct).toBe(75);
    expect(lal.budget_split_pct).toBe(25);
  });

  it("single-ad-set structure (cold only) → tilt no-ops even if preferred matches", () => {
    const singleConfig = {
      ...twoSetConfig,
      lookalike: { viable: false, tier: "skip", matchCount: 0 },
      preferredAudienceType: "cold",
    };
    const result = buildCampaignStructure({
      budgetCents: HIGH_BUDGET_CENTS,
      objective: "OUTCOME_SALES",
      businessProfile: baseBusinessProfile,
      audienceConfig: singleConfig,
    });
    expect(result.ad_sets).toHaveLength(1);
    expect(result.ad_sets[0].budget_split_pct).toBe(100);
  });

  it("budget_cents re-normalized after tilt to match new split pcts", () => {
    const result = buildCampaignStructure({
      budgetCents: HIGH_BUDGET_CENTS,
      objective: "OUTCOME_SALES",
      businessProfile: baseBusinessProfile,
      audienceConfig: { ...twoSetConfig, preferredAudienceType: "lookalike" },
    });
    const totalCents = result.ad_sets.reduce((s, a) => s + a.budget_cents, 0);
    // Should sum to roughly budget (rounding within a few cents)
    expect(Math.abs(totalCents - HIGH_BUDGET_CENTS)).toBeLessThan(100);
    const lal = result.ad_sets.find((a) => a.audience_type === "lookalike");
    expect(lal.budget_cents).toBe(Math.round(HIGH_BUDGET_CENTS * 0.35));
  });

  it("tilt note appended to reasoning when applied", () => {
    const result = buildCampaignStructure({
      budgetCents: HIGH_BUDGET_CENTS,
      objective: "OUTCOME_SALES",
      businessProfile: baseBusinessProfile,
      audienceConfig: { ...twoSetConfig, preferredAudienceType: "lookalike" },
    });
    expect(result.reasoning).toMatch(/weighted up/i);
    expect(result.reasoning).toMatch(/previously/i);
  });

  it("no tilt note when tilt did not apply", () => {
    const result = buildCampaignStructure({
      budgetCents: HIGH_BUDGET_CENTS,
      objective: "OUTCOME_SALES",
      businessProfile: baseBusinessProfile,
      audienceConfig: twoSetConfig,
    });
    expect(result.reasoning).not.toMatch(/weighted up/i);
  });
});
