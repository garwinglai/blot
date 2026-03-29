import { describe, it, expect } from "vitest";
import { scoreBreakEven } from "../scoring/scoreBreakEven";
import { scoreTrajectory } from "../scoring/scoreTrajectory";
import { scoreFunnel } from "../scoring/scoreFunnel";
import { scoreSegment } from "../scoring/scoreSegment";
import { scoreCreative } from "../scoring/scoreCreative";
import { computeCompositeHealth } from "../scoring/computeHealth";

describe("scoreBreakEven", () => {
  it("returns above when ROAS > 1.1x break-even", () => {
    expect(scoreBreakEven(3.0, 2.5).status).toBe("above");
  });
  it("returns near when ROAS within 10%", () => {
    expect(scoreBreakEven(2.4, 2.5).status).toBe("near");
  });
  it("returns below when ROAS < 0.9x break-even", () => {
    expect(scoreBreakEven(1.5, 2.5).status).toBe("below");
  });
  it("returns insufficient_data when breakEvenROAS is 0", () => {
    expect(scoreBreakEven(3.0, 0).status).toBe("insufficient_data");
  });
  it("returns insufficient_data when breakEvenROAS is null", () => {
    expect(scoreBreakEven(3.0, null).status).toBe("insufficient_data");
  });
});

describe("scoreTrajectory", () => {
  const makeDays = (count, roas) => Array.from({ length: count }, (_, i) => ({ date: `2026-03-${i + 1}`, roas }));

  it("returns improving when recent avg > prior + 5%", () => {
    const data = [...makeDays(7, 2.0), ...makeDays(7, 2.5)];
    expect(scoreTrajectory(data).status).toBe("improving");
  });
  it("returns declining when recent avg < prior - 5%", () => {
    const data = [...makeDays(7, 3.0), ...makeDays(7, 2.0)];
    expect(scoreTrajectory(data).status).toBe("declining");
  });
  it("returns flat when within +/-5%", () => {
    const data = [...makeDays(7, 2.0), ...makeDays(7, 2.05)];
    expect(scoreTrajectory(data).status).toBe("flat");
  });
  it("returns insufficient_data with < 14 days", () => {
    expect(scoreTrajectory(makeDays(10, 2.0)).status).toBe("insufficient_data");
  });
  it("returns insufficient_data when prior avg is 0", () => {
    const data = [...makeDays(7, 0), ...makeDays(7, 2.0)];
    expect(scoreTrajectory(data).status).toBe("insufficient_data");
  });
});

describe("scoreFunnel", () => {
  const funnelRow = { impressions: 10000, link_clicks: 200, landing_page_views: 150, add_to_carts: 20, initiate_checkouts: 10, purchases: 5 };

  it("returns healthy when metrics above benchmark", () => {
    // Pets & Animals: ctr 2.5%, purchase_rate 2.8%. This row has CTR 3% and purchase_rate 3%.
    const goodRow = { impressions: 10000, link_clicks: 300, landing_page_views: 250, add_to_carts: 50, initiate_checkouts: 35, purchases: 300 };
    const result = scoreFunnel([goodRow], "Pets & Animals");
    expect(result.status).toBe("healthy");
  });
  it("returns insufficient_data with empty funnel", () => {
    expect(scoreFunnel([], "Retail & E-commerce").status).toBe("insufficient_data");
  });
  it("handles unknown industry gracefully", () => {
    const result = scoreFunnel([funnelRow], "Unknown Industry");
    expect(["healthy", "bottleneck", "insufficient_data"]).toContain(result.status);
  });
});

describe("scoreSegment", () => {
  it("returns insufficient_data with no breakdowns", () => {
    expect(scoreSegment([], 5000, 3000).status).toBe("insufficient_data");
  });
  it("returns insufficient_data when referenceCPA is 0", () => {
    const rows = [{ breakdown_type: "age", breakdown_value: "25-34", spend_cents: 100, impressions: 6000, conversions: 60 }];
    expect(scoreSegment(rows, 0, 0).status).toBe("insufficient_data");
  });
});

describe("scoreCreative", () => {
  it("returns insufficient_data with < 2 ads", () => {
    expect(scoreCreative([{ impressions: 1000, conversions: 10 }]).status).toBe("insufficient_data");
  });
  it("returns insufficient_data when ads have < 500 impressions", () => {
    const ads = [{ impressions: 300, conversions: 5 }, { impressions: 200, conversions: 3 }];
    expect(scoreCreative(ads).status).toBe("insufficient_data");
  });
});

describe("computeCompositeHealth", () => {
  const sig = (status) => ({ status });
  it("returns healthy with no bad signals", () => {
    expect(computeCompositeHealth({ breakEven: sig("above"), benchmark: sig("above"), trajectory: sig("improving"), funnel: sig("healthy"), segment: sig("efficient"), creative: sig("uniform") })).toBe("healthy");
  });
  it("returns critical when break_even=below AND trajectory=declining", () => {
    expect(computeCompositeHealth({ breakEven: sig("below"), benchmark: sig("at"), trajectory: sig("declining"), funnel: sig("healthy"), segment: sig("efficient"), creative: sig("uniform") })).toBe("critical");
  });
  it("returns warning when break_even=below alone", () => {
    expect(computeCompositeHealth({ breakEven: sig("below"), benchmark: sig("at"), trajectory: sig("flat"), funnel: sig("healthy"), segment: sig("efficient"), creative: sig("uniform") })).toBe("warning");
  });
  it("returns watch with 1 bad signal", () => {
    expect(computeCompositeHealth({ breakEven: sig("above"), benchmark: sig("at"), trajectory: sig("declining"), funnel: sig("healthy"), segment: sig("efficient"), creative: sig("uniform") })).toBe("watch");
  });
  it("returns unknown when all signals are insufficient", () => {
    expect(computeCompositeHealth({ breakEven: sig("insufficient_data"), benchmark: sig("insufficient_data"), trajectory: sig("insufficient_data"), funnel: sig("insufficient_data"), segment: sig("insufficient_data"), creative: sig("insufficient_data") })).toBe("unknown");
  });
});
