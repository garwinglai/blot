import { describe, it, expect, vi, beforeEach } from "vitest";

// Capture every Meta API request so we can assert on the body shape that
// hits Meta — the goal of these tests is "prove the right flags reach Meta",
// not exercise the HTTP layer.
const requestMock = vi.fn();

vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: () => ({ request: requestMock }),
}));
vi.mock("../read", () => ({ getAdSets: vi.fn() }));

import { createAdSet } from "../write";

beforeEach(() => {
  requestMock.mockReset();
  requestMock.mockResolvedValue({ id: "as_test_123" });
});

function lastTargeting() {
  const call = requestMock.mock.calls.at(-1);
  const body = call?.[1]?.body;
  return body?.targeting ? JSON.parse(body.targeting) : null;
}

describe("createAdSet — Advantage+ Audience flag", () => {
  it("does NOT set targeting_automation when advantageAudience is omitted", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: { geo_locations: { countries: ["US"] } },
    });
    expect(lastTargeting().targeting_automation).toBeUndefined();
  });

  it("sets advantage_audience: 0 when advantageAudience is false, so a bound audience stays bound", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: { geo_locations: { countries: ["US"] }, flexible_spec: [{ interests: [{ id: "6003", name: "Yoga" }] }] },
      advantageAudience: false,
    });
    // Unsent, Meta applies the account default and the named interests may not hold delivery.
    expect(lastTargeting().targeting_automation).toEqual({ advantage_audience: 0 });
  });

  it("sets targeting_automation.advantage_audience: 1 when advantageAudience is true", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: { geo_locations: { countries: ["US"] } },
      advantageAudience: true,
    });
    expect(lastTargeting().targeting_automation).toEqual({ advantage_audience: 1 });
  });

  it("preserves existing targeting_automation fields when adding advantage_audience", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: { geo_locations: { countries: ["US"] }, targeting_automation: { other_field: "keep" } },
      advantageAudience: true,
    });
    expect(lastTargeting().targeting_automation).toEqual({ other_field: "keep", advantage_audience: 1 });
  });
});

describe("createAdSet — excluded_custom_audiences", () => {
  it("merges excludedCustomAudiences into targeting.excluded_custom_audiences", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: { geo_locations: { countries: ["US"] } },
      excludedCustomAudiences: [{ id: "aud_past_buyers" }],
    });
    expect(lastTargeting().excluded_custom_audiences).toEqual([{ id: "aud_past_buyers" }]);
  });

  it("merges with existing excluded_custom_audiences without duplicates", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: {
        geo_locations: { countries: ["US"] },
        excluded_custom_audiences: [{ id: "aud_existing" }, { id: "aud_dupe" }],
      },
      excludedCustomAudiences: [{ id: "aud_dupe" }, { id: "aud_new" }],
    });
    const exc = lastTargeting().excluded_custom_audiences.map((a) => a.id);
    expect(exc).toEqual(["aud_existing", "aud_dupe", "aud_new"]);
  });

  it("accepts excludedCustomAudiences as bare strings", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: { geo_locations: { countries: ["US"] } },
      excludedCustomAudiences: ["aud_string_id"],
    });
    expect(lastTargeting().excluded_custom_audiences).toEqual([{ id: "aud_string_id" }]);
  });

  it("does NOT set excluded_custom_audiences when empty array passed", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: { geo_locations: { countries: ["US"] } },
      excludedCustomAudiences: [],
    });
    expect(lastTargeting().excluded_custom_audiences).toBeUndefined();
  });

  it("does NOT set excluded_custom_audiences when param omitted", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: { geo_locations: { countries: ["US"] } },
    });
    expect(lastTargeting().excluded_custom_audiences).toBeUndefined();
  });
});

describe("createAdSet — custom_audiences (include)", () => {
  it("merges customAudiences into targeting.custom_audiences", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: { geo_locations: { countries: ["US"] } },
      customAudiences: [{ id: "aud_lookalike" }],
    });
    expect(lastTargeting().custom_audiences).toEqual([{ id: "aud_lookalike" }]);
  });

  it("merges with existing custom_audiences without duplicates", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: {
        geo_locations: { countries: ["US"] },
        custom_audiences: [{ id: "aud_existing" }, { id: "aud_dupe" }],
      },
      customAudiences: [{ id: "aud_dupe" }, { id: "aud_new" }],
    });
    const inc = lastTargeting().custom_audiences.map((a) => a.id);
    expect(inc).toEqual(["aud_existing", "aud_dupe", "aud_new"]);
  });

  it("does NOT set custom_audiences when empty array or omitted", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: { geo_locations: { countries: ["US"] } },
      customAudiences: [],
    });
    expect(lastTargeting().custom_audiences).toBeUndefined();
  });
});

describe("createAdSet — targeting normalization", () => {
  it("accepts targeting as a plain object", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: { geo_locations: { countries: ["US"] }, age_min: 18 },
      advantageAudience: true,
    });
    expect(lastTargeting()).toMatchObject({
      geo_locations: { countries: ["US"] },
      age_min: 18,
      targeting_automation: { advantage_audience: 1 },
    });
  });

  it("accepts targeting as a JSON string and parses it", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: JSON.stringify({ geo_locations: { countries: ["US"] }, age_max: 65 }),
      advantageAudience: true,
    });
    expect(lastTargeting()).toMatchObject({
      geo_locations: { countries: ["US"] },
      age_max: 65,
      targeting_automation: { advantage_audience: 1 },
    });
  });

  it("falls back to default targeting when missing", async () => {
    await createAdSet("token", "act_1", { name: "X", campaignId: "c1" });
    expect(lastTargeting()).toEqual({ geo_locations: { countries: [] } });
  });

  it("falls back to default when targeting is unparseable string", async () => {
    await createAdSet("token", "act_1", {
      name: "X", campaignId: "c1",
      targeting: "{not valid json",
      advantageAudience: true,
    });
    expect(lastTargeting()).toEqual({
      geo_locations: { countries: [] },
      targeting_automation: { advantage_audience: 1 },
    });
  });
});

describe("createAdSet — existing behavior preserved", () => {
  it("passes through name, campaign_id, status, budgets, optimization, billing", async () => {
    await createAdSet("token", "act_1", {
      name: "Test Ad Set",
      campaignId: "c_42",
      status: "PAUSED",
      dailyBudget: 5000,
      optimizationGoal: "OFFSITE_CONVERSIONS",
      billingEvent: "IMPRESSIONS",
      promotedObject: { pixel_id: "pix_1", custom_event_type: "PURCHASE" },
      targeting: { geo_locations: { countries: ["US"] } },
    });
    const body = requestMock.mock.calls[0][1].body;
    expect(body.name).toBe("Test Ad Set");
    expect(body.campaign_id).toBe("c_42");
    expect(body.status).toBe("PAUSED");
    expect(body.daily_budget).toBe("5000");
    expect(body.optimization_goal).toBe("OFFSITE_CONVERSIONS");
    expect(body.billing_event).toBe("IMPRESSIONS");
    expect(body.bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
    expect(JSON.parse(body.promoted_object)).toEqual({ pixel_id: "pix_1", custom_event_type: "PURCHASE" });
  });
});
