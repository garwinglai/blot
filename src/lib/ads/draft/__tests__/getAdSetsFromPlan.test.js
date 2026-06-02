import { describe, it, expect } from "vitest";
import { getAdSetsFromPlan } from "../getCampaignsFromPlan";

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
