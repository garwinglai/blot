import { describe, it, expect } from "vitest";
import { getAdSetsFromPlan, getAdSetAudienceRole } from "../getCampaignsFromPlan";

describe("getAdSetsFromPlan (canonical flat-ad_sets replacement, §14)", () => {
  it("flattens campaigns[].ad_sets when present (canonical shape)", () => {
    const pd = { campaigns: [{ ad_sets: [{ id: "a" }, { id: "b" }] }, { ad_sets: [{ id: "c" }] }] };
    expect(getAdSetsFromPlan(pd).map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("is behavior-preserving for legacy flat-shaped plans (returns the same ad_sets)", () => {
    const flat = [{ id: "x" }, { id: "y" }];
    const pd = { ad_sets: flat };
    expect(getAdSetsFromPlan(pd)).toEqual(flat);
  });

  it("falls back to v5 audience.ad_sets when neither campaigns nor flat present", () => {
    const pd = { audience: { ad_sets: [{ id: "v5a" }] } };
    expect(getAdSetsFromPlan(pd).map((s) => s.id)).toEqual(["v5a"]);
  });

  it("returns [] (never throws) for empty / null plan_data", () => {
    expect(getAdSetsFromPlan(null)).toEqual([]);
    expect(getAdSetsFromPlan({})).toEqual([]);
    expect(getAdSetsFromPlan({ campaigns: [] })).toEqual([]);
  });

  it("prefers canonical campaigns[] over a stale flat duplicate", () => {
    const pd = { campaigns: [{ ad_sets: [{ id: "canonical" }] }], ad_sets: [{ id: "stale" }] };
    expect(getAdSetsFromPlan(pd).map((s) => s.id)).toEqual(["canonical"]);
  });
});

describe("getAdSetAudienceRole (canonical audience reader, §14)", () => {
  it("returns canonical audience_role when present (AdSetSchema shape)", () => {
    expect(getAdSetAudienceRole({ audience_role: "lookalike" })).toBe("lookalike");
    expect(getAdSetAudienceRole({ audience_role: "retargeting" })).toBe("retargeting");
  });

  it("falls back to audience_type (buildCampaignStructure legacy shape, same vocab)", () => {
    expect(getAdSetAudienceRole({ audience_type: "retention" })).toBe("retention");
    expect(getAdSetAudienceRole({ audience_type: "cold" })).toBe("cold");
  });

  it("maps buildSalesPlan role → canonical vocab (prospecting → cold, retention → retention)", () => {
    expect(getAdSetAudienceRole({ role: "prospecting" })).toBe("cold");
    expect(getAdSetAudienceRole({ role: "retention" })).toBe("retention");
  });

  it("prefers audience_role over audience_type over role when several are present", () => {
    expect(getAdSetAudienceRole({ audience_role: "lookalike", audience_type: "cold", role: "prospecting" })).toBe("lookalike");
    expect(getAdSetAudienceRole({ audience_type: "retargeting", role: "prospecting" })).toBe("retargeting");
  });

  it("defaults to cold for null / empty / unknown ad sets", () => {
    expect(getAdSetAudienceRole(null)).toBe("cold");
    expect(getAdSetAudienceRole({})).toBe("cold");
    expect(getAdSetAudienceRole({ role: "something_else" })).toBe("cold");
  });
});
