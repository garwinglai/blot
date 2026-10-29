/**
 * A new-angle ad set copies who the source reaches and how it counts results, and takes its
 * budget from how the campaign is set up, never from the source.
 */
import { describe, it, expect } from "vitest";
import { adSetLikeParams, withAges } from "../createAdSetLike";

const NOW = Date.parse("2026-10-28T12:00:00Z");
const source = {
  campaignId: "C1",
  targeting: { raw: { geo_locations: { countries: ["US"] }, age_min: 25 } },
  optimizationGoal: "OFFSITE_CONVERSIONS",
  billingEvent: "IMPRESSIONS",
  promotedObject: { pixel_id: "P1", custom_event_type: "PURCHASE" },
  destinationType: "WEBSITE",
  attributionSpec: [{ event_type: "CLICK_THROUGH", window_days: 7 }],
  bidStrategy: "COST_CAP",
  bidAmount: 2500,
  dailyBudget: 9000,
  endTime: null,
};

describe("adSetLikeParams", () => {
  it("copies audience, goal, event and attribution into a paused ad set in the same campaign", () => {
    const p = adSetLikeParams(source, { name: "Broad | Before-after", campaignHoldsBudget: true, now: NOW });
    expect(p).toMatchObject({
      name: "Broad | Before-after", campaignId: "C1", status: "PAUSED",
      targeting: source.targeting.raw, optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS",
      promotedObject: source.promotedObject, destinationType: "WEBSITE", attributionSpec: source.attributionSpec,
    });
  });

  it("sends no budget or bid when the campaign holds the budget", () => {
    const p = adSetLikeParams(source, { name: "x", campaignHoldsBudget: true, now: NOW });
    expect(p.dailyBudget).toBeUndefined();
    expect(p.bidStrategy).toBeNull();
  });

  it("uses the approved budget, not the source's, when budgets sit on the ad sets", () => {
    const p = adSetLikeParams(source, { name: "x", campaignHoldsBudget: false, dailyBudgetCents: 5000, now: NOW });
    expect(p.dailyBudget).toBe(5000);
    expect(p.bidStrategy).toBe("COST_CAP");
    expect(p.bidAmount).toBe(2500);
  });

  it("refuses an ad set budget campaign with no approved budget", () => {
    expect(() => adSetLikeParams(source, { name: "x", campaignHoldsBudget: false, now: NOW })).toThrow(/daily budget/);
  });

  it("leaves attribution off a goal that is not a conversion", () => {
    const p = adSetLikeParams({ ...source, optimizationGoal: "LINK_CLICKS" }, { name: "x", campaignHoldsBudget: true, now: NOW });
    expect(p.attributionSpec).toBeUndefined();
  });

  it("keeps an end date only while it is still ahead", () => {
    const later = adSetLikeParams({ ...source, endTime: "2026-11-30T00:00:00Z" }, { name: "x", campaignHoldsBudget: true, now: NOW });
    const past = adSetLikeParams({ ...source, endTime: "2026-10-01T00:00:00Z" }, { name: "x", campaignHoldsBudget: true, now: NOW });
    expect(later.endTime).toBe("2026-11-30T00:00:00Z");
    expect(past.endTime).toBeUndefined();
  });
});

describe("withAges — the audience Blot decided", () => {
  it("is the source's targeting exactly when no age changes", () => {
    const t = { age_min: 18, geo_locations: {} };
    expect(withAges(t, null, null)).toBe(t);
  });

  it("sets both ages on a hard audience", () => {
    expect(withAges({ age_min: 18, age_max: 65 }, 25, 44)).toMatchObject({ age_min: 25, age_max: 44 });
  });

  it("keeps only a minimum of 25 or less under Advantage+ audience", () => {
    const out = withAges({ age_min: 18, targeting_automation: { advantage_audience: 1 } }, 35, 44);
    expect(out.age_min).toBe(25);
    expect(out.age_max).toBeUndefined();
  });
});
