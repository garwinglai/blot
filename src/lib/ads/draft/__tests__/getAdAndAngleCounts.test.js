import { describe, it, expect } from "vitest";
import { getAdAndAngleCounts } from "../getAdAndAngleCounts";

describe("getAdAndAngleCounts", () => {
  it("returns zeros when plan_data is empty", () => {
    expect(getAdAndAngleCounts(null)).toEqual({ adCount: 0, angleCount: 0, adsPerAngle: 0 });
    expect(getAdAndAngleCounts({})).toEqual({ adCount: 0, angleCount: 0, adsPerAngle: 0 });
  });

  it("prefers v5 test_structure when present", () => {
    const pd = {
      test_structure: { ad_count: 12, angles_planned: 6, ads_per_angle: 2 },
      ad_sets: [{ ads_per_ad_set: 999 }], // should be ignored
      creative_capacity: { total_creatives: 999, suggested_angles: 999, variants_per_angle: 999 },
    };
    expect(getAdAndAngleCounts(pd)).toEqual({ adCount: 12, angleCount: 6, adsPerAngle: 2 });
  });

  it("falls back to v4 ads_per_ad_set when v5 missing", () => {
    const pd = {
      ad_sets: [
        { ads_per_ad_set: 3 },
        { ads_per_ad_set: 2 },
      ],
      creative_capacity: { suggested_angles: 4, variants_per_angle: 2 },
    };
    expect(getAdAndAngleCounts(pd)).toEqual({ adCount: 5, angleCount: 4, adsPerAngle: 2 });
  });

  it("falls back to ad_set.creative_brief.ad_count when ads_per_ad_set missing", () => {
    // Real-world v4 shape from approved plans — ads_per_ad_set isn't set,
    // but creative_brief.ad_count is. Prior helper returned 0 here, causing
    // StrategyParagraph to fabricate a phantom count.
    const pd = {
      ad_sets: [
        { creative_brief: { ad_count: 8 } },
      ],
      creative_capacity: { suggested_angles: 4, total_creatives: 8, variants_per_angle: 2 },
    };
    expect(getAdAndAngleCounts(pd)).toEqual({ adCount: 8, angleCount: 4, adsPerAngle: 2 });
  });

  it("falls back to creative_capacity.total_creatives when ad_sets path empty", () => {
    const pd = {
      ad_sets: [{}],
      creative_capacity: { total_creatives: 6, suggested_angles: 3, variants_per_angle: 2 },
    };
    expect(getAdAndAngleCounts(pd)).toEqual({ adCount: 6, angleCount: 3, adsPerAngle: 2 });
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

  // ── ads_per_angle cascade ────────────────────────────────────────────
  // Surfaced separately so the Phase 1 prompt can quote a recommended split
  // ("X ads per angle so each direction gets a fair test") instead of just
  // raw totals. Cascade mirrors the adCount/angleCount priority order.

  it("prefers v5 test_structure.ads_per_angle for adsPerAngle", () => {
    const pd = {
      test_structure: { ad_count: 8, angles_planned: 4, ads_per_angle: 2 },
      creative_capacity: { variants_per_angle: 999 }, // should be ignored
    };
    expect(getAdAndAngleCounts(pd).adsPerAngle).toBe(2);
  });

  it("falls back to v4 creative_capacity.variants_per_angle when v5 missing", () => {
    const pd = {
      ad_sets: [{ creative_brief: { ad_count: 8 } }],
      creative_capacity: { variants_per_angle: 2, suggested_angles: 4 },
    };
    expect(getAdAndAngleCounts(pd).adsPerAngle).toBe(2);
  });

  it("derives adsPerAngle from adCount / angleCount when neither v5 nor v4 has it", () => {
    const pd = {
      ad_sets: [{ ads_per_ad_set: 8 }],
      creative_capacity: { suggested_angles: 4 },
    };
    // 8 ads / 4 angles = 2 ads per angle
    expect(getAdAndAngleCounts(pd).adsPerAngle).toBe(2);
  });

  it("ceils the derived adsPerAngle when ad_count doesn't divide evenly", () => {
    // 9 ads / 4 angles = ceil(2.25) = 3 — caller distributes remainder
    const pd = {
      test_structure: { ad_count: 9, angles_planned: 4 },
    };
    expect(getAdAndAngleCounts(pd).adsPerAngle).toBe(3);
  });

  it("returns adsPerAngle: 0 when neither ad_count nor angle_count is known", () => {
    expect(getAdAndAngleCounts({}).adsPerAngle).toBe(0);
  });

  // ── angles ≤ ads invariant ───────────────────────────────────────────
  // ad_count and angle_count come from different stored fields fed by two
  // different calculators (computeAdsPerAdSet vs computeCreativeCapacity) that
  // can disagree. You can't test more angles than ads — clamp so the brief
  // never shows the impossible "4 angles, 3 ads".

  it("clamps angle_count to ad_count when angles exceed ads", () => {
    const pd = {
      ad_sets: [{ creative_brief: { ad_count: 3 } }],
      creative_capacity: { suggested_angles: 4 },
    };
    const r = getAdAndAngleCounts(pd);
    expect(r.adCount).toBe(3);
    expect(r.angleCount).toBe(3); // clamped from 4
    expect(r.adsPerAngle).toBe(1); // re-derived: ceil(3/3)
  });

  it("clamps the v5 test_structure shape too", () => {
    const pd = { test_structure: { ad_count: 3, angles_planned: 4 } };
    expect(getAdAndAngleCounts(pd)).toMatchObject({ adCount: 3, angleCount: 3, adsPerAngle: 1 });
  });

  it("leaves angle_count alone when it's already ≤ ad_count", () => {
    const pd = { test_structure: { ad_count: 8, angles_planned: 4 } };
    expect(getAdAndAngleCounts(pd)).toMatchObject({ adCount: 8, angleCount: 4, adsPerAngle: 2 });
  });
});
