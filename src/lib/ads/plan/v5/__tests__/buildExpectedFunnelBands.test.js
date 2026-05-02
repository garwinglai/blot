import { describe, it, expect } from "vitest";
import { buildExpectedFunnelBands } from "../buildExpectedFunnelBands";

// Phase E shapes — resolved with structured layer + perMetric payload
const RESOLVED_L3 = {
  source: "blot_platform", layer: "L3", layerName: "blot_platform_exact",
  confidence: "high",
  ctrPct: 1.5, cvrPct: 1.8,
  perMetric: {
    ctr_pct:              { point: 1.5, p25: 1.2, p75: 1.8 },
    cvr_pct:              { point: 1.8, p25: 1.5, p75: 2.2 },
    lpv_rate_pct:         { point: 60,  p25: 50,  p75: 70 },
    atc_per_lpv_pct:      { point: 12,  p25: 9,   p75: 15 },
    purchase_per_atc_pct: { point: 25,  p25: 20,  p75: 30 },
  },
  dataVolume: { campaigns: 47, events: null },
  attributionText: "Based on 47 similar Blot campaigns",
  evidenceLink: null,
};

const RESOLVED_L5 = {
  source: "industry_objective", layer: "L5", layerName: "industry_objective_curated",
  confidence: "moderate",
  ctrPct: 1.6, cvrPct: 1.4,
  perMetric: {
    ctr_pct: { point: 1.6, p25: null, p75: null },
    cvr_pct: { point: 1.4, p25: null, p75: null },
  },
  dataVolume: { campaigns: null, events: null },
  attributionText: "Based on industry-objective data",
};

const RESOLVED_L7 = {
  source: "industry_cross_industry", layer: "L7", layerName: "cross_industry_medians",
  confidence: "low",
  ctrPct: 1.2, cvrPct: null,
  perMetric: {
    ctr_pct: { point: 1.2, p25: null, p75: null },
    cvr_pct: { point: null, p25: null, p75: null },
  },
  dataVolume: { campaigns: null, events: null },
  attributionText: "Cross-industry baseline — limited confidence",
};

const RESOLVED_L1 = {
  source: "this_product_history", layer: "L1", layerName: "this_product_history",
  confidence: "high",
  perMetric: {
    ctr_pct:              { point: 2.0, p25: 1.7, p75: 2.4 },
    cvr_pct:              { point: 2.5, p25: 2.0, p75: 3.0 },
    lpv_rate_pct:         { point: 65,  p25: 55,  p75: 75 },
    atc_per_lpv_pct:      { point: 15,  p25: 11,  p75: 18 },
    purchase_per_atc_pct: { point: 30,  p25: 25,  p75: 35 },
  },
  dataVolume: { campaigns: 3, events: 150 },
  attributionText: "Based on your 3 past campaigns for this product",
};

describe("buildExpectedFunnelBands — taxonomy", () => {
  it("emits 6 stages for video (mixed defaults to video shape)", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L5, industry: "Fashion & Apparel" });
    expect(bands.map((b) => b.stage)).toEqual(["impression", "hook", "click", "lpv", "atc", "purchase"]);
  });

  it("emits 5 stages for static_only (hook stage skipped)", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L5, industry: "Fashion & Apparel", creativeMix: "static_only" });
    expect(bands.map((b) => b.stage)).toEqual(["impression", "click", "lpv", "atc", "purchase"]);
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

  it("hook stage carries cross-industry rate band (creative-driven, v2 playbook)", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L3, industry: "Fashion & Apparel" });
    const hook = bands.find((b) => b.stage === "hook");
    expect(hook.low_pct).toBeGreaterThan(0);
    expect(hook.high_pct).toBeGreaterThan(hook.low_pct);
    expect(hook.source.layer_name).toBe("cross_industry_hook_rate");
  });

  it("impression stage carries count band when budget + duration provided", () => {
    const bands = buildExpectedFunnelBands({
      resolvedBenchmarks: RESOLVED_L3, industry: "Fashion & Apparel",
      dailyBudgetCents: 5000, durationDays: 7,
    });
    const imp = bands.find((b) => b.stage === "impression");
    expect(imp.value_kind).toBe("count");
    expect(imp.low_count).toBeGreaterThan(0);
    expect(imp.high_count).toBeGreaterThan(imp.low_count);
    expect(imp.low_pct).toBeNull();
  });

  it("impression stage stays unmeasured when no budget", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L3, industry: "Fashion & Apparel" });
    const imp = bands.find((b) => b.stage === "impression");
    expect(imp.low_pct).toBeNull();
    expect(imp.low_count).toBeUndefined();
  });
});

describe("buildExpectedFunnelBands — real p25/p75 spread (Phase E)", () => {
  it("L3 click band uses real p25/p75 (not synthetic envelope)", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L3, industry: "Fashion & Apparel" });
    const click = bands.find((b) => b.stage === "click");
    expect(click.low_pct).toBe(1.2);   // real p25
    expect(click.high_pct).toBe(1.8);  // real p75
    expect(click.confidence).toBe("high");
  });

  it("L1 purchase band uses real p25/p75", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L1, industry: "Fashion & Apparel" });
    const purchase = bands.find((b) => b.stage === "purchase");
    expect(purchase.low_pct).toBe(25);
    expect(purchase.high_pct).toBe(35);
    expect(purchase.source.layer).toBe("L1");
    expect(purchase.confidence).toBe("high");
  });

  it("L5 click band falls back to synthetic ±15% (no p25/p75) and downgrades confidence", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L5, industry: "Fashion & Apparel" });
    const click = bands.find((b) => b.stage === "click");
    // 1.6 * 0.85 = 1.36; 1.6 * 1.15 = 1.84
    expect(click.low_pct).toBeCloseTo(1.36, 1);
    expect(click.high_pct).toBeCloseTo(1.84, 1);
    // L5 base = moderate; synthetic downgrades to low
    expect(click.confidence).toBe("low");
  });

  it("L7 click band has confidence: low (already at floor, no further downgrade)", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L7, industry: null });
    const click = bands.find((b) => b.stage === "click");
    expect(click.source.layer).toBe("L7");
    expect(click.confidence).toBe("low");
  });
});

describe("buildExpectedFunnelBands — source attribution", () => {
  it("each band has structured source object with all 4 keys", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L3, industry: "Fashion & Apparel" });
    for (const b of bands) {
      expect(b.source).toMatchObject({
        layer: expect.stringMatching(/^L[1-7]$/),
        layer_name: expect.any(String),
        attribution_text: expect.any(String),
      });
      expect(b.source).toHaveProperty("evidence_link");
    }
  });

  it("attribution text comes from resolved.attributionText (master §6 wording)", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L1, industry: "Fashion & Apparel" });
    const click = bands.find((b) => b.stage === "click");
    expect(click.source.attribution_text).toContain("Based on your 3 past campaigns");
  });

  it("L1 source maps to confidence: high", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L1, industry: "Fashion & Apparel" });
    const click = bands.find((b) => b.stage === "click");
    expect(click.source.layer).toBe("L1");
    expect(click.confidence).toBe("high");
  });

  it("L7 source maps to confidence: low", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L7, industry: null });
    const click = bands.find((b) => b.stage === "click");
    expect(click.source.layer).toBe("L7");
    expect(click.confidence).toBe("low");
  });
});

describe("buildExpectedFunnelBands — per-ad-set variant", () => {
  it("audienceRole: prospecting tagged into attribution_text", () => {
    const bands = buildExpectedFunnelBands({
      resolvedBenchmarks: RESOLVED_L3, industry: "Fashion & Apparel",
      audienceRole: "prospecting",
    });
    const click = bands.find((b) => b.stage === "click");
    expect(click.source.attribution_text).toContain("prospecting");
  });

  it("audienceRole: retention tagged distinctly from prospecting", () => {
    const prospecting = buildExpectedFunnelBands({
      resolvedBenchmarks: RESOLVED_L3, industry: "Fashion", audienceRole: "prospecting",
    }).find((b) => b.stage === "click");
    const retention = buildExpectedFunnelBands({
      resolvedBenchmarks: RESOLVED_L3, industry: "Fashion", audienceRole: "retention",
    }).find((b) => b.stage === "click");
    expect(prospecting.source.attribution_text).toContain("prospecting");
    expect(retention.source.attribution_text).toContain("retention");
  });

  it("no audienceRole → no role suffix in attribution", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L3, industry: "Fashion & Apparel" });
    const click = bands.find((b) => b.stage === "click");
    expect(click.source.attribution_text).not.toContain("prospecting");
    expect(click.source.attribution_text).not.toContain("retention");
  });
});

describe("buildExpectedFunnelBands — degenerate inputs", () => {
  it("missing waterfall + missing industry falls back to cross-industry baseline", () => {
    const bands = buildExpectedFunnelBands({});
    expect(bands).toHaveLength(6);
    const click = bands.find((b) => b.stage === "click");
    // v2 playbook: no waterfall + no industry → cross-industry baseline (LOW confidence)
    expect(click.low_pct).toBeGreaterThan(0);
    expect(click.high_pct).toBeGreaterThan(click.low_pct);
    expect(click.confidence).toBe("low");
    expect(click.source.layer).toBe("L7");
  });

  it("dataVolume passed through onto each band", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L1, industry: "Fashion & Apparel" });
    const click = bands.find((b) => b.stage === "click");
    expect(click.data_volume).toEqual({ campaigns: 3, events: 150 });
  });

  it("LPV/ATC fall back to L7 cross-industry baseline when waterfall has no rate data", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L5, industry: "Fashion & Apparel" });
    const lpv = bands.find((b) => b.stage === "lpv");
    // L5 has no lpv_rate_pct — v2 playbook: cross-industry baseline (no per-industry mid-funnel sources exist)
    expect(lpv.source.layer).toBe("L7");
    expect(lpv.source.layer_name).toBe("cross_industry_medians");
    expect(lpv.confidence).toBe("low");
  });

  it("LPV/ATC stay confidence: high when waterfall provides real p25/p75", () => {
    const bands = buildExpectedFunnelBands({ resolvedBenchmarks: RESOLVED_L3, industry: "Fashion" });
    const lpv = bands.find((b) => b.stage === "lpv");
    expect(lpv.low_pct).toBe(50);
    expect(lpv.high_pct).toBe(70);
    expect(lpv.confidence).toBe("high");
  });
});
