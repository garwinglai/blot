import { describe, it, expect } from "vitest";
import { generateCampaignStructure } from "../structureGenerator";
import { validateCampaignStructure } from "../structureValidator";

describe("generateCampaignStructure", () => {
  it("splits budget 30/70 between testing and scaling", () => {
    const result = generateCampaignStructure({ totalDailyCents: 10000 });
    expect(result.testingCampaign.dailyBudgetCents).toBe(3000);
    expect(result.scalingCampaign.dailyBudgetCents).toBe(7000);
  });

  it("assigns ABO type to testing, ADVANTAGE_PLUS to scaling", () => {
    const result = generateCampaignStructure({ totalDailyCents: 5000 });
    expect(result.testingCampaign.type).toBe("ABO");
    expect(result.scalingCampaign.type).toBe("ADVANTAGE_PLUS");
  });

  it("creates one ad set per creative in testing campaign", () => {
    const creatives = [
      { id: "c1", angle: "benefit" },
      { id: "c2", angle: "social_proof" },
      { id: "c3", angle: "curiosity" },
    ];
    const result = generateCampaignStructure({ totalDailyCents: 6000, existingCreatives: creatives });
    expect(result.testingCampaign.adSets).toHaveLength(3);
    expect(result.testingCampaign.adSets[0].creativeId).toBe("c1");
  });

  it("returns null campaigns for zero budget", () => {
    const result = generateCampaignStructure({ totalDailyCents: 0 });
    expect(result.testingCampaign).toBeNull();
    expect(result.scalingCampaign).toBeNull();
  });

  it("returns null campaigns for negative budget", () => {
    const result = generateCampaignStructure({ totalDailyCents: -100 });
    expect(result.testingCampaign).toBeNull();
  });

  it("warns when test budget is below minimum for variations", () => {
    const result = generateCampaignStructure({
      totalDailyCents: 1000, // $10/day → $3 testing, but need $20+ per variation
      profileData: { breakEvenCPA: 1000 }, // $10 CPA → $20/variation minimum
      existingCreatives: [{ id: "c1" }, { id: "c2" }],
    });
    expect(result.reasoning).toContain("Note:");
  });

  it("scaling campaign starts with empty ad sets", () => {
    const result = generateCampaignStructure({ totalDailyCents: 5000 });
    expect(result.scalingCampaign.adSets).toEqual([]);
  });
});

describe("validateCampaignStructure", () => {
  const validCampaigns = [
    { id: "c1", buying_type: "AUCTION", is_advantage_plus: false, daily_budget: 3000 },
    { id: "c2", buying_type: "AUCTION", is_advantage_plus: true, daily_budget: 7000 },
  ];
  const validAdSets = [
    { id: "as1", campaign_id: "c1", ads: [{ id: "ad1" }] },
    { id: "as2", campaign_id: "c1", ads: [{ id: "ad2" }] },
  ];

  it("validates a correct 2-campaign structure", () => {
    const result = validateCampaignStructure(validCampaigns, validAdSets);
    expect(result.isValid).toBe(true);
    expect(result.deviations).toHaveLength(0);
  });

  it("flags missing ABO testing campaign", () => {
    const campaigns = [{ id: "c2", buying_type: "AUCTION", is_advantage_plus: true, daily_budget: 10000 }];
    const result = validateCampaignStructure(campaigns, []);
    expect(result.isValid).toBe(false);
    expect(result.deviations.some((d) => d.type === "missing_testing")).toBe(true);
  });

  it("flags wrong budget split", () => {
    const campaigns = [
      { id: "c1", buying_type: "AUCTION", is_advantage_plus: false, daily_budget: 8000 },
      { id: "c2", buying_type: "AUCTION", is_advantage_plus: true, daily_budget: 2000 },
    ];
    const result = validateCampaignStructure(campaigns, []);
    expect(result.deviations.some((d) => d.type === "budget_split")).toBe(true);
  });

  it("flags multiple creatives per test ad set", () => {
    const adSets = [{ id: "as1", campaign_id: "c1", ads: [{ id: "ad1" }, { id: "ad2" }] }];
    const result = validateCampaignStructure(validCampaigns, adSets);
    expect(result.deviations.some((d) => d.type === "multi_creative_test")).toBe(true);
  });
});
