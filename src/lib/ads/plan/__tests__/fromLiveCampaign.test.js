import { describe, it, expect } from "vitest";
import {
  planShapeFromLive, adSetFromLive, targetingFromLive, attributionKeyFromSpec, daypartingFromSchedule,
} from "../fromLiveCampaign";
import { regionSummary, interestsSummary, placementsSummary, minimumAgeSummary, spendLimitsSummary, budgetSummary } from "../adSetSummaries";
import { customAudiencesSummary } from "../customAudienceOptions";

const RAW_TARGETING = {
  geo_locations: { countries: ["US"], regions: [], custom_locations: [] },
  age_min: 25,
  age_max: 54,
  genders: [2],
  publisher_platforms: ["facebook", "instagram"],
  locales: [6],
  custom_audiences: [{ id: "111" }],
  excluded_custom_audiences: [{ id: "222" }],
  flexible_spec: [{ interests: [{ id: "1", name: "Yoga" }] }],
  targeting_automation: { advantage_audience: 0 },
};

const LIVE_ADSET = {
  id: "as1",
  name: "Broad | US",
  dailyBudget: 6000,
  dailyMinSpendTarget: null,
  dailySpendCap: null,
  optimizationGoal: "OFFSITE_CONVERSIONS",
  destinationType: "WEBSITE",
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  promotedObject: { pixel_id: "px1", custom_event_type: "PURCHASE" },
  attributionSpec: [{ event_type: "CLICK_THROUGH", window_days: 7 }, { event_type: "VIEW_THROUGH", window_days: 1 }],
  targeting: { raw: RAW_TARGETING },
};

const LIVE_CAMPAIGN = {
  id: "c1",
  accountId: "act_9",
  name: "Lead Gen",
  objective: "Leads",
  objectiveRaw: "OUTCOME_LEADS",
  specialAdCategories: [],
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  spendCap: 500000,
  startTime: "2026-08-01T00:00:00+0000",
  endTime: null,
};

describe("the summaries the draft renders read a converted ad set correctly", () => {
  const plan = adSetFromLive(LIVE_ADSET);

  it("locations, because a country list and a radius are different sentences", () => {
    expect(regionSummary(plan)).toBe("US");
    const local = adSetFromLive({
      ...LIVE_ADSET,
      targeting: { raw: { geo_locations: { custom_locations: [{ latitude: 1, longitude: 2, radius: 10, distance_unit: "mile", address_string: "Austin, TX" }] } } },
    });
    expect(regionSummary(local)).toMatch(/10mi/);
  });

  it("interests, pulled out of flexible_spec where Meta actually keeps them", () => {
    expect(interestsSummary(plan)).toBe("Yoga");
  });

  it("placements", () => {
    expect(placementsSummary(plan)).toBe("Facebook, Instagram");
    const auto = adSetFromLive({ ...LIVE_ADSET, targeting: { raw: { geo_locations: { countries: ["US"] } } } });
    expect(placementsSummary(auto)).toMatch(/Advantage\+/);
  });

  it("custom audiences, both directions", () => {
    expect(customAudiencesSummary(plan)).toBe("1 targeted · 1 excluded");
  });

  it("the budget, from the level that actually holds it", () => {
    expect(budgetSummary(plan, { budgetLevel: "adset", planDailyCents: 0 })).toBe("$60.00 daily");
  });

  it("spending limits, with Meta's own 'None added' rather than a blank", () => {
    expect(spendLimitsSummary(plan)).toBe("None added");
    expect(spendLimitsSummary(adSetFromLive({ ...LIVE_ADSET, dailySpendCap: 8000 }))).toBe("Up to $80.00 a day");
  });
});

describe("targetingFromLive", () => {
  it("reads an absent advantage_audience as ON, which is Meta's default for a modern ad set", () => {
    expect(targetingFromLive({ geo_locations: {} }).advantage_audience).toBe(true);
    expect(targetingFromLive(RAW_TARGETING).advantage_audience).toBe(false);
  });

  it("never marks a live ad set's location unresolved — it is already spending", () => {
    // geo_unresolved is a draft concept. Left true it would put a "Needs your input" ring on
    // a campaign that is running.
    expect(targetingFromLive({ geo_locations: {} }).geo_unresolved).toBe(false);
  });

  it("names the common locales rather than showing a bare number", () => {
    expect(targetingFromLive({ locales: [6] }).locales).toEqual([{ key: 6, name: "English (US)" }]);
    expect(targetingFromLive({ locales: [9999] }).locales[0].name).toBe("Language 9999");
  });

  it("keeps a platform's position restriction so the summary can flag it", () => {
    const t = targetingFromLive({ publisher_platforms: ["instagram"], instagram_positions: ["stream"] });
    expect(t.instagram_positions).toEqual(["stream"]);
    expect(placementsSummary({ targeting: t })).toMatch(/select positions/);
  });

  it("reopens a radius buy where it was, from the address Meta does keep", () => {
    const t = targetingFromLive({
      geo_locations: { custom_locations: [{ latitude: 30, longitude: -97, radius: 10, address_string: "Austin, TX" }] },
    });
    expect(t.local_address).toMatchObject({ lat: 30, lng: -97, formatted: "Austin, TX" });
  });
});

describe("attributionKeyFromSpec", () => {
  it("matches Meta's spec back to the preset regardless of the order it came in", () => {
    expect(attributionKeyFromSpec([
      { event_type: "VIEW_THROUGH", window_days: 1 }, { event_type: "CLICK_THROUGH", window_days: 7 },
    ])).toBe("7d_click_1d_view");
    expect(attributionKeyFromSpec([{ event_type: "CLICK_THROUGH", window_days: 1 }])).toBe("1d_click");
  });
  it("falls back to Meta's own default on an empty spec", () => {
    expect(attributionKeyFromSpec(null)).toBe("7d_click_1d_view");
  });
});

describe("daypartingSummary's input", () => {
  it("turns Meta's minute windows back into the day and hour window the editor shows", () => {
    expect(daypartingFromSchedule([{ days: [1, 2, 3, 4, 5], start_minute: 480, end_minute: 1380 }]))
      .toEqual({ days: [1, 2, 3, 4, 5], start_hour: 8, end_hour: 23 });
  });
  it("no schedule is running all the time, not an empty window", () => {
    expect(daypartingFromSchedule(null)).toBeNull();
    expect(daypartingFromSchedule([])).toBeNull();
  });
});

describe("planShapeFromLive — the budget level is read from where the money is", () => {
  it("a campaign carrying an amount is Advantage campaign budget", () => {
    const shape = planShapeFromLive({ ...LIVE_CAMPAIGN, dailyBudget: 11000 }, [LIVE_ADSET]);
    expect(shape.budget_level).toBe("campaign");
    expect(shape.budget_period).toBe("daily");
    expect(shape.daily_budget_cents).toBe(11000);
  });

  it("no campaign amount means each ad set holds its own, and the total is their sum", () => {
    const shape = planShapeFromLive(LIVE_CAMPAIGN, [LIVE_ADSET, { ...LIVE_ADSET, id: "as2", dailyBudget: 4000 }]);
    expect(shape.budget_level).toBe("adset");
    expect(shape.budget_cents).toBe(10000);
  });

  it("carries Meta's raw objective, so the objective row shows it rather than 'Not set'", () => {
    expect(planShapeFromLive(LIVE_CAMPAIGN, []).objective).toBe("OUTCOME_LEADS");
    expect(planShapeFromLive(LIVE_CAMPAIGN, []).campaigns[0].objective).toBe("OUTCOME_LEADS");
  });

  it("puts the ad sets where getAdSets finds them", () => {
    expect(planShapeFromLive(LIVE_CAMPAIGN, [LIVE_ADSET]).campaigns[0].ad_sets).toHaveLength(1);
  });

  it("keeps the Meta id on each ad set, since a save has to know what to write to", () => {
    expect(adSetFromLive(LIVE_ADSET).meta_adset_id).toBe("as1");
  });

  it("an Instant Form ad set reads as one, from Meta's ON_AD destination", () => {
    expect(adSetFromLive({ ...LIVE_ADSET, destinationType: "ON_AD" }).conversion_location).toBe("INSTANT_FORM");
  });

  it("survives a campaign with no ad sets rather than throwing on the render path", () => {
    expect(() => planShapeFromLive(null, [])).not.toThrow();
    expect(planShapeFromLive(null, []).campaigns[0].ad_sets).toEqual([]);
  });
});
