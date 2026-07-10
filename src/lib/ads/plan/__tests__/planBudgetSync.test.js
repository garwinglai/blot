import { describe, it, expect } from "vitest";
import { syncCampaignBudget, syncAdSetBudget, planCampaignBudgetCents } from "../planBudgetSync";

describe("planCampaignBudgetCents", () => {
  it("reads the CBO campaign budget matched by meta id", () => {
    const pd = { campaigns: [{ meta_campaign_id: "c1", budget_cents: 5000 }] };
    expect(planCampaignBudgetCents(pd, "c1")).toBe(5000);
  });
  it("falls back to the legacy top-level budget on a single-campaign plan", () => {
    const pd = { campaigns: [{ meta_campaign_id: "c1" }], budget_cents: 4000 };
    expect(planCampaignBudgetCents(pd, "c1")).toBe(4000);
  });
  it("returns null when nothing matches", () => {
    expect(planCampaignBudgetCents({ campaigns: [{ meta_campaign_id: "c9" }] }, "c1")).toBeNull();
    expect(planCampaignBudgetCents({}, "c1")).toBeNull();
  });
});

describe("syncCampaignBudget", () => {
  it("mirrors the new budget into the matching campaign + legacy top-level", () => {
    const pd = { campaigns: [{ meta_campaign_id: "c1", budget_cents: 5000 }], budget_cents: 5000 };
    expect(syncCampaignBudget(pd, "c1", 8000)).toBe(true);
    expect(pd.campaigns[0].budget_cents).toBe(8000);
    expect(pd.budget_cents).toBe(8000);
  });
  it("does not touch the legacy top-level on a multi-campaign plan", () => {
    const pd = { campaigns: [{ meta_campaign_id: "c1", budget_cents: 5000 }, { meta_campaign_id: "c2", budget_cents: 3000 }], budget_cents: 5000 };
    syncCampaignBudget(pd, "c1", 8000);
    expect(pd.budget_cents).toBe(5000); // untouched
  });
});

describe("syncAdSetBudget", () => {
  it("mirrors into the nested and flat ad-set slots", () => {
    const pd = { campaigns: [{ ad_sets: [{ meta_adset_id: "s1", budget_cents: 2000 }] }], ad_sets: [{ meta_adset_id: "s1", budget_cents: 2000 }] };
    expect(syncAdSetBudget(pd, "s1", 3500)).toBe(true);
    expect(pd.campaigns[0].ad_sets[0].budget_cents).toBe(3500);
    expect(pd.ad_sets[0].budget_cents).toBe(3500);
  });
});
