import { describe, it, expect } from "vitest";
import { buildMultiCampaignStructure } from "./buildMultiCampaignStructure";
import { getCampaignsFromPlan } from "./getCampaignsFromPlan";

describe("buildMultiCampaignStructure", () => {
  const baseParams = {
    objective: "OUTCOME_SALES",
    businessProfile: {},
    audienceConfig: null,
    brandKit: { industry: "Retail & E-commerce" },
    isFirstCampaign: false,
    hasEndDate: false,
  };

  // ── Structure selection by budget ──

  it("$50/day → DCO single campaign", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 5000 });
    expect(result.campaigns).toHaveLength(1);
    expect(result.campaigns[0].structure_type).toBe("DCO");
    expect(result.campaigns[0].purpose).toBe("combined");
    expect(result.campaigns[0].creative_format).toBe("components");
    expect(result.campaigns[0].budget_pct).toBe(100);
  });

  it("$5/day → DCO (minimum budget still gets DCO)", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 500 });
    expect(result.campaigns).toHaveLength(1);
    expect(result.campaigns[0].structure_type).toBe("DCO");
  });

  it("$99/day → DCO (just under ABO threshold)", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 9900 });
    expect(result.campaigns).toHaveLength(1);
    expect(result.campaigns[0].structure_type).toBe("DCO");
  });

  it("$100/day → ABO+CBO (two campaigns)", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 10000 });
    expect(result.campaigns).toHaveLength(2);
    expect(result.campaigns[0].structure_type).toBe("ABO");
    expect(result.campaigns[0].purpose).toBe("test");
    expect(result.campaigns[1].structure_type).toBe("CBO");
    expect(result.campaigns[1].purpose).toBe("scale");
  });

  it("$150/day → ABO+CBO with 15/85 split", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 15000 });
    expect(result.campaigns).toHaveLength(2);
    expect(result.campaigns[0].budget_pct).toBe(15);
    expect(result.campaigns[1].budget_pct).toBe(85);
    expect(result.campaigns[0].budget_cents + result.campaigns[1].budget_cents).toBe(15000);
  });

  it("$400/day → ABO+CBO large variant", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 40000 });
    expect(result.campaigns).toHaveLength(2);
    expect(result.campaigns[0].structure_type).toBe("ABO");
    expect(result.campaigns[1].structure_type).toBe("CBO");
  });

  // ── Audience distribution ──

  it("ABO test campaign gets broad-only (no lookalike)", () => {
    const result = buildMultiCampaignStructure({
      ...baseParams,
      budgetCents: 15000,
      audienceConfig: {
        geo: { country: "US" },
        lookalike: { viable: true, tier: "useful" },
        customerListAudienceId: "123",
      },
    });
    const testCampaign = result.campaigns[0];
    expect(testCampaign.ad_sets).toHaveLength(1);
    expect(testCampaign.ad_sets[0].audience_type).toBe("cold");
  });

  it("CBO scale campaign gets all audience types", () => {
    const result = buildMultiCampaignStructure({
      ...baseParams,
      budgetCents: 50000, // large budget so splits aren't gated
      audienceConfig: {
        geo: { country: "US" },
        lookalike: { viable: true, tier: "useful" },
        customerListAudienceId: "123",
        excludeExistingCustomers: false,
      },
    });
    const scaleCampaign = result.campaigns[1];
    const types = scaleCampaign.ad_sets.map((a) => a.audience_type);
    expect(types).toContain("cold");
    expect(types).toContain("lookalike");
  });

  // ── Budget level ──

  it("ABO campaign has budget_level=adset", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 15000 });
    expect(result.campaigns[0].budget_level).toBe("adset");
  });

  it("CBO campaign has budget_level=campaign", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 15000 });
    expect(result.campaigns[1].budget_level).toBe("campaign");
  });

  it("DCO single campaign has budget_level=adset", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 5000 });
    expect(result.campaigns[0].budget_level).toBe("adset");
  });

  // ── Fixed creative override ──

  it("DCO with 2 fixed creatives → downgrades to ADVANTAGE_PLUS", () => {
    const result = buildMultiCampaignStructure({
      ...baseParams, budgetCents: 5000, fixedCreativeCount: 2,
    });
    expect(result.campaigns).toHaveLength(1);
    expect(result.campaigns[0].structure_type).toBe("ADVANTAGE_PLUS");
  });

  it("DCO with 5 fixed creatives → stays DCO", () => {
    const result = buildMultiCampaignStructure({
      ...baseParams, budgetCents: 5000, fixedCreativeCount: 5,
    });
    expect(result.campaigns[0].structure_type).toBe("DCO");
  });

  // ── Budget type ──

  it("first campaign → lifetime budget", () => {
    const result = buildMultiCampaignStructure({
      ...baseParams, budgetCents: 5000, isFirstCampaign: true,
    });
    expect(result.budget_type.type).toBe("lifetime");
  });

  it("ABO+CBO (testing) → lifetime budget", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 15000 });
    expect(result.budget_type.type).toBe("lifetime");
  });

  // ── Backward compat ──

  it("ad_sets_flat is union of all campaigns", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 15000 });
    const totalAdSets = result.campaigns.reduce((s, c) => s + c.ad_sets.length, 0);
    expect(result.ad_sets_flat).toHaveLength(totalAdSets);
  });

  it("structure_decision has structure and reasoning", () => {
    const result = buildMultiCampaignStructure({ ...baseParams, budgetCents: 5000 });
    expect(result.structure_decision.structure).toBeDefined();
    expect(result.structure_decision.reasoning).toBeDefined();
  });
});

describe("getCampaignsFromPlan", () => {
  it("returns campaigns array when present", () => {
    const plan = { campaigns: [{ purpose: "test" }, { purpose: "scale" }] };
    expect(getCampaignsFromPlan(plan)).toHaveLength(2);
  });

  it("synthesizes single campaign from legacy ad_sets", () => {
    const plan = { ad_sets: [{ audience_type: "cold" }], budget_cents: 5000 };
    const result = getCampaignsFromPlan(plan);
    expect(result).toHaveLength(1);
    expect(result[0].purpose).toBe("combined");
    expect(result[0].ad_sets).toHaveLength(1);
    expect(result[0].budget_cents).toBe(5000);
  });

  it("returns empty array for null input", () => {
    expect(getCampaignsFromPlan(null)).toEqual([]);
    expect(getCampaignsFromPlan(undefined)).toEqual([]);
  });

  it("defaults budget_cents to 0 for missing plan data", () => {
    const result = getCampaignsFromPlan({});
    expect(result[0].budget_cents).toBe(0);
  });
});
