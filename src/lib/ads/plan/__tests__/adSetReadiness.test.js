import { describe, it, expect } from "vitest";
import { getAdSetCoverage } from "../adSetReadiness";

// A "complete" creative needs angle + asset + cta + copy (deriveStatus).
const completeAd = (ad_set_index) => ({
  ad_index: ad_set_index * 10,
  ad_set_index,
  angle: { label: "Angle" },
  asset_id: "11111111-1111-1111-1111-111111111111",
  cta: "SHOP_NOW",
  copy: { primary_texts: [{ text: "hi" }], headlines: [{ text: "yo" }] },
});
const emptyAd = (ad_set_index) => ({ ad_index: ad_set_index * 10 + 1, ad_set_index, angle: null });

const plan = (n) => ({ ad_sets: Array.from({ length: n }, (_, i) => ({ role: i === 0 ? "prospecting" : "prospecting", targeting_core: { geo_locations: { countries: ["US"] } } })) });

describe("getAdSetCoverage", () => {
  it("no ad sets → not covered (nothing to launch)", () => {
    const r = getAdSetCoverage(plan(0), []);
    expect(r.allCovered).toBe(false);
    expect(r.total).toBe(0);
  });

  it("single set with a complete ad → covered", () => {
    const r = getAdSetCoverage(plan(1), [completeAd(0)]);
    expect(r.allCovered).toBe(true);
    expect(r.uncovered).toEqual([]);
  });

  it("flags a second ad set that has no complete ad", () => {
    // Set 0 has a complete ad; set 1 has only an empty box.
    const r = getAdSetCoverage(plan(2), [completeAd(0), emptyAd(1)]);
    expect(r.allCovered).toBe(false);
    expect(r.coveredCount).toBe(1);
    expect(r.uncovered).toHaveLength(1);
    expect(r.uncovered[0].index).toBe(1);
    expect(r.uncovered[0].name).toBe("Broad | US");
  });

  it("covered once every set has at least one complete ad", () => {
    const r = getAdSetCoverage(plan(2), [completeAd(0), completeAd(1)]);
    expect(r.allCovered).toBe(true);
  });

  it("a retention set with no ads is covered (it reuses the shared pool)", () => {
    // Prospecting (0) has ads; retention (1) has none but reuses the pool → not flagged.
    const retentionPlan = {
      ad_sets: [
        { role: "prospecting", targeting_core: { geo_locations: { countries: ["US"] } } },
        { role: "retention", targeting_core: { geo_locations: { countries: ["US"] } } },
      ],
    };
    const r = getAdSetCoverage(retentionPlan, [completeAd(0)]);
    expect(r.allCovered).toBe(true);
    expect(r.uncovered).toEqual([]);
  });
});
