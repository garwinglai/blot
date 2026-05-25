import { describe, it, expect } from "vitest";
import { getAdAndAngleCounts } from "../getAdAndAngleCounts";

describe("getAdAndAngleCounts", () => {
  it("returns zeros when plan_data is empty", () => {
    expect(getAdAndAngleCounts(null)).toEqual({ adCount: 0, angleCount: 0 });
    expect(getAdAndAngleCounts({})).toEqual({ adCount: 0, angleCount: 0 });
  });

  it("prefers v5 test_structure when present", () => {
    const pd = {
      test_structure: { ad_count: 12, angles_planned: 6 },
      ad_sets: [{ ads_per_ad_set: 999 }], // should be ignored
      creative_capacity: { total_creatives: 999, suggested_angles: 999 },
    };
    expect(getAdAndAngleCounts(pd)).toEqual({ adCount: 12, angleCount: 6 });
  });

  it("falls back to v4 ads_per_ad_set when v5 missing", () => {
    const pd = {
      ad_sets: [
        { ads_per_ad_set: 3 },
        { ads_per_ad_set: 2 },
      ],
      creative_capacity: { suggested_angles: 4 },
    };
    expect(getAdAndAngleCounts(pd)).toEqual({ adCount: 5, angleCount: 4 });
  });

  it("falls back to ad_set.creative_brief.ad_count when ads_per_ad_set missing", () => {
    // Real-world v4 shape from approved plans — ads_per_ad_set isn't set,
    // but creative_brief.ad_count is. Prior helper returned 0 here, causing
    // StrategyParagraph to fabricate a phantom count.
    const pd = {
      ad_sets: [
        { creative_brief: { ad_count: 8 } },
      ],
      creative_capacity: { suggested_angles: 4, total_creatives: 8 },
    };
    expect(getAdAndAngleCounts(pd)).toEqual({ adCount: 8, angleCount: 4 });
  });

  it("falls back to creative_capacity.total_creatives when ad_sets path empty", () => {
    const pd = {
      ad_sets: [{}],
      creative_capacity: { total_creatives: 6, suggested_angles: 3 },
    };
    expect(getAdAndAngleCounts(pd)).toEqual({ adCount: 6, angleCount: 3 });
  });

  it("derives angles from v4 creative_capacity.suggested_angles", () => {
    const pd = { creative_capacity: { suggested_angles: 5 } };
    expect(getAdAndAngleCounts(pd).angleCount).toBe(5);
  });

  it("sums ads_per_ad_set across multiple ad_sets", () => {
    const pd = {
      ad_sets: [
        { ads_per_ad_set: 4 },
        { ads_per_ad_set: 4 },
        { ads_per_ad_set: 2 },
      ],
    };
    expect(getAdAndAngleCounts(pd).adCount).toBe(10);
  });

  it("treats invalid values as 0 and falls through to next path", () => {
    const pd = {
      test_structure: { ad_count: "not a number" },
      ad_sets: [{ ads_per_ad_set: null }],
      creative_capacity: { total_creatives: 4 },
    };
    expect(getAdAndAngleCounts(pd).adCount).toBe(4);
  });
});
