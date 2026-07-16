import { describe, it, expect } from "vitest";
import {
  getAdSets, replaceAdSets, updateAdSetAt, getAdSetDestination,
  getAdSetLeadFormId, getAdSetLandingUrl, hasMultipleAdSets, getCreativeAdSetIndex,
} from "../adSetAccessors";

describe("getCreativeAdSetIndex", () => {
  const twoSets = { ad_sets: [{ role: "prospecting" }, { role: "retention" }] };

  it("prefers the creative's own ad_set_index, clamped to a real ad set", () => {
    expect(getCreativeAdSetIndex({ ad_set_index: 1 }, twoSets)).toBe(1);
    expect(getCreativeAdSetIndex({ ad_set_index: 9 }, twoSets)).toBe(1); // clamped
    expect(getCreativeAdSetIndex({ ad_set_index: -3 }, twoSets)).toBe(0); // clamped
  });

  it("defaults to 0 on a single consolidated ad set", () => {
    expect(getCreativeAdSetIndex({ ad_set_role: "retargeting" }, { ad_sets: [{ role: "prospecting" }] })).toBe(0);
  });

  it("falls back by role for older drafts with no ad_set_index", () => {
    expect(getCreativeAdSetIndex({ ad_set_role: "retargeting" }, twoSets)).toBe(1);
    expect(getCreativeAdSetIndex({ ad_set_role: "cold" }, twoSets)).toBe(0);
  });
});

const flat = (adSets, extra = {}) => ({ ad_sets: adSets, ...extra });
const v5 = (adSets, extra = {}) => ({ campaigns: [{ ad_sets: adSets }], ...extra });
const audienceShape = (adSets, extra = {}) => ({ audience: { ad_sets: adSets }, ...extra });

describe("getAdSets — reads every persisted shape", () => {
  it("reads flat ad_sets[]", () => {
    expect(getAdSets(flat([{ name: "A" }]))).toHaveLength(1);
  });
  it("reads v5 campaigns[0].ad_sets[]", () => {
    expect(getAdSets(v5([{ name: "A" }, { name: "B" }]))).toHaveLength(2);
  });
  it("reads audience.ad_sets[]", () => {
    expect(getAdSets(audienceShape([{ name: "A" }]))[0].name).toBe("A");
  });
  it("returns [] when there are no ad sets", () => {
    expect(getAdSets(null)).toEqual([]);
    expect(getAdSets({})).toEqual([]);
  });
});

describe("replaceAdSets / updateAdSetAt — writes back into the right shape", () => {
  it("patches an ad set in the v5 shape without touching the container", () => {
    const plan = v5([{ name: "A" }, { name: "B" }], { objective: "OUTCOME_LEADS" });
    const next = updateAdSetAt(plan, 1, { conversion_location: "WEBSITE" });
    expect(next.campaigns[0].ad_sets[1].conversion_location).toBe("WEBSITE");
    expect(next.campaigns[0].ad_sets[0].conversion_location).toBeUndefined();
    expect(next.objective).toBe("OUTCOME_LEADS");
  });
  it("patches the flat shape", () => {
    const next = updateAdSetAt(flat([{ name: "A" }]), 0, { daily_budget: 5000 });
    expect(next.ad_sets[0].daily_budget).toBe(5000);
  });
  it("patches the audience shape", () => {
    const next = updateAdSetAt(audienceShape([{ name: "A" }]), 0, { landing_url: "https://x.com/lp" });
    expect(next.audience.ad_sets[0].landing_url).toBe("https://x.com/lp");
  });
  it("is a no-op for an out-of-range index", () => {
    const plan = flat([{ name: "A" }]);
    expect(updateAdSetAt(plan, 3, { x: 1 })).toBe(plan);
  });
  it("does not mutate the input plan", () => {
    const plan = flat([{ name: "A" }]);
    updateAdSetAt(plan, 0, { name: "Z" });
    expect(plan.ad_sets[0].name).toBe("A");
  });
});

describe("getAdSetDestination — per-ad-set with plan-level fallback", () => {
  it("honors the ad set's explicit conversion_location", () => {
    const plan = flat([{ conversion_location: "WEBSITE" }], { lead_conversion_location: "INSTANT_FORM" });
    expect(getAdSetDestination(plan, plan.ad_sets[0])).toBe("WEBSITE");
  });
  it("lets two ad sets in one plan differ", () => {
    const plan = flat([{ conversion_location: "INSTANT_FORM" }, { conversion_location: "WEBSITE" }]);
    expect(getAdSetDestination(plan, plan.ad_sets[0])).toBe("INSTANT_FORM");
    expect(getAdSetDestination(plan, plan.ad_sets[1])).toBe("WEBSITE");
  });
  it("infers from the ad set's optimization goal", () => {
    expect(getAdSetDestination({}, { optimization_goal: "LEAD_GENERATION" })).toBe("INSTANT_FORM");
    expect(getAdSetDestination({}, { optimization_goal: "OFFSITE_CONVERSIONS" })).toBe("WEBSITE");
  });
  it("falls back to the plan-level destination when the ad set says nothing", () => {
    const plan = flat([{ name: "A" }], { lead_conversion_location: "WEBSITE" });
    expect(getAdSetDestination(plan, plan.ad_sets[0])).toBe("WEBSITE");
  });
});

describe("form id + landing url + multiplicity", () => {
  it("prefers the ad set's own lead form, else the plan pin", () => {
    expect(getAdSetLeadFormId({ lead_form_id: "plan1" }, { lead_form_id: "as1" })).toBe("as1");
    expect(getAdSetLeadFormId({ lead_form_id: "plan1" }, {})).toBe("plan1");
    expect(getAdSetLeadFormId({}, {})).toBeNull();
  });
  it("returns the ad set's landing url override or null", () => {
    expect(getAdSetLandingUrl({ landing_url: "https://x.com/lp" })).toBe("https://x.com/lp");
    expect(getAdSetLandingUrl({})).toBeNull();
  });
  it("detects multiple ad sets", () => {
    expect(hasMultipleAdSets(flat([{}, {}]))).toBe(true);
    expect(hasMultipleAdSets(flat([{}]))).toBe(false);
  });
});
