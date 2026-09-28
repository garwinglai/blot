import { describe, it, expect, vi, beforeEach } from "vitest";

const requestMock = vi.fn();

vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: () => ({ request: requestMock }),
}));

import { createCampaign } from "../write";

beforeEach(() => {
  requestMock.mockReset();
  requestMock.mockResolvedValue({ id: "camp_test_123" });
});

function lastBody() {
  const call = requestMock.mock.calls.at(-1);
  return call?.[1]?.body || null;
}

describe("createCampaign — Advantage+ Shopping (ASC) wiring", () => {
  it("does NOT set smart_promotion_type when deliveryType is omitted", async () => {
    await createCampaign("token", "act_1", {
      name: "Test", objective: "OUTCOME_SALES",
    });
    const body = lastBody();
    expect(body.smart_promotion_type).toBeUndefined();
    expect(body.promoted_object).toBeUndefined();
  });

  it("does NOT set smart_promotion_type for MANUAL_CBO_ADVANTAGE_AUDIENCE", async () => {
    await createCampaign("token", "act_1", {
      name: "Test", objective: "OUTCOME_SALES",
      deliveryType: "MANUAL_CBO_ADVANTAGE_AUDIENCE",
    });
    const body = lastBody();
    expect(body.smart_promotion_type).toBeUndefined();
    expect(body.promoted_object).toBeUndefined();
  });

  it("sets smart_promotion_type and promoted_object for ADVANTAGE_PLUS_SHOPPING", async () => {
    await createCampaign("token", "act_1", {
      name: "Test", objective: "OUTCOME_SALES",
      deliveryType: "ADVANTAGE_PLUS_SHOPPING",
      catalogId: "cat_xyz",
    });
    const body = lastBody();
    expect(body.smart_promotion_type).toBe("AUTOMATED_SHOPPING_ADS");
    expect(JSON.parse(body.promoted_object)).toEqual({ catalog_id: "cat_xyz" });
  });

  it("throws when ADVANTAGE_PLUS_SHOPPING is requested without a catalogId", async () => {
    await expect(
      createCampaign("token", "act_1", {
        name: "Test", objective: "OUTCOME_SALES",
        deliveryType: "ADVANTAGE_PLUS_SHOPPING",
      })
    ).rejects.toThrow(/catalogId/);
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("sends spend_cap in cents when spendCapCents is set", async () => {
    await createCampaign("token", "act_1", {
      name: "Test", objective: "OUTCOME_SALES", spendCapCents: 50000,
    });
    expect(lastBody().spend_cap).toBe("50000");
  });

  it("omits spend_cap when unset or zero", async () => {
    await createCampaign("token", "act_1", { name: "Test", objective: "OUTCOME_SALES" });
    expect(lastBody().spend_cap).toBeUndefined();
    await createCampaign("token", "act_1", { name: "Test", objective: "OUTCOME_SALES", spendCapCents: 0 });
    expect(lastBody().spend_cap).toBeUndefined();
  });

  it("preserves existing budget + special_ad_categories when ASC fields added", async () => {
    await createCampaign("token", "act_1", {
      name: "Test", objective: "OUTCOME_SALES",
      deliveryType: "ADVANTAGE_PLUS_SHOPPING",
      catalogId: "cat_xyz",
      dailyBudget: 5000,
      specialAdCategories: ["EMPLOYMENT"],
    });
    const body = lastBody();
    expect(body.daily_budget).toBe("5000");
    expect(body.special_ad_categories).toBe(JSON.stringify(["EMPLOYMENT"]));
    expect(body.smart_promotion_type).toBe("AUTOMATED_SHOPPING_ADS");
  });
});

// Meta requires the countries a declared category applies in, alongside the category.
describe("createCampaign — special ad category country", () => {
  it("sends the countries with a declared category, and nothing without one", async () => {
    await createCampaign("token", "act_1", {
      name: "Test", objective: "OUTCOME_LEADS", specialAdCategories: ["HOUSING"], specialAdCategoryCountry: ["US"],
    });
    expect(lastBody().special_ad_category_country).toBe(JSON.stringify(["US"]));
    await createCampaign("token", "act_1", { name: "Test", objective: "OUTCOME_LEADS", specialAdCategories: [] });
    expect(lastBody().special_ad_category_country).toBeUndefined();
  });
});
