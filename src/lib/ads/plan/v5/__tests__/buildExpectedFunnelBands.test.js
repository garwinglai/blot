import { describe, it, expect } from "vitest";
import { buildExpectedFunnelBands } from "../buildExpectedFunnelBands";

const RESOLVED_L3 = { source: "platform_exact", ctrPct: 1.5, cvrPct: 1.8 };
const RESOLVED_L5 = { source: "industry_objective", ctrPct: 1.6, cvrPct: 1.4 };
const RESOLVED_L7 = { source: "industry_cross_industry", ctrPct: 1.2, cvrPct: null };

describe("buildExpectedFunnelBands", () => {
  it("emits 6 stages for video (mixed defaults to video shape)", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L5, industry: "Fashion & Apparel" });
    expect(bands.map((b) => b.stage)).toEqual(["impression", "hook", "click", "lpv", "atc", "purchase"]);
  });

  it("emits 5 stages for static_only (hook stage skipped)", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L5, industry: "Fashion & Apparel", creativeMix: "static_only" });
    expect(bands.map((b) => b.stage)).toEqual(["impression", "click", "lpv", "atc", "purchase"]);
  });

  it("each stage has structured source object", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L5, industry: "Fashion & Apparel" });
    for (const b of bands) {
      expect(b.source).toMatchObject({
        layer: expect.stringMatching(/^L[3-7]$/),
        layer_name: expect.any(String),
        attribution_text: expect.any(String),
      });
      expect(b.source).toHaveProperty("evidence_link");
    }
  });

  it("requires field matches master Section 5 prereq table", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L5, industry: "Fashion & Apparel" });
    const map = Object.fromEntries(bands.map((b) => [b.stage, b.requires]));
    expect(map.impression).toEqual([]);
    expect(map.hook).toEqual([]);
    expect(map.click).toEqual([]);
    expect(map.lpv).toContain("pixel_installed");
    expect(map.atc).toContain("shopify_or_woo_connected");
    expect(map.purchase).toContain("capi_recommended");
  });

  it("L3 source maps to high confidence", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L3, industry: "Fashion & Apparel" });
    const click = bands.find((b) => b.stage === "click");
    expect(click.source.layer).toBe("L3");
    expect(click.confidence).toBe("high");
  });

  it("L7 source maps to low confidence", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L7, industry: null });
    const click = bands.find((b) => b.stage === "click");
    expect(click.source.layer).toBe("L7");
    expect(click.confidence).toBe("low");
  });

  it("hook and impression stages are unmeasured (null bands) at skeleton", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L5, industry: "Fashion & Apparel" });
    const hook = bands.find((b) => b.stage === "hook");
    const imp = bands.find((b) => b.stage === "impression");
    expect(hook.low_pct).toBeNull();
    expect(hook.high_pct).toBeNull();
    expect(imp.low_pct).toBeNull();
  });

  it("click band brackets the resolved CTR with ±20% envelope", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L5, industry: "Fashion & Apparel" });
    const click = bands.find((b) => b.stage === "click");
    // 1.6 × 0.8 = 1.28; 1.6 × 1.2 = 1.92
    expect(click.low_pct).toBeCloseTo(1.28, 1);
    expect(click.high_pct).toBeCloseTo(1.92, 1);
  });

  it("lpv/atc bands always carry low confidence (Blot internal estimate)", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L3, industry: "Fashion & Apparel" });
    expect(bands.find((b) => b.stage === "lpv").confidence).toBe("low");
    expect(bands.find((b) => b.stage === "atc").confidence).toBe("low");
  });

  it("missing benchmarks produce null bands without crashing", () => {
    const bands = buildExpectedFunnelBands({});
    expect(bands).toHaveLength(6);
    const click = bands.find((b) => b.stage === "click");
    expect(click.low_pct).toBeNull();
    expect(click.high_pct).toBeNull();
  });
});
