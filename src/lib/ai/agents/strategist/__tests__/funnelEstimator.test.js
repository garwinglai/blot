import { describe, it, expect, vi, beforeEach } from "vitest";

const generateMock = vi.fn();
vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: (...args) => generateMock(...args),
}));

import {
  funnelEstimator,
  applyValidationRules,
  computeFunnelCacheKey,
  __test__,
} from "../funnelEstimator";

const PRODUCT = {
  name: "Hydrogen Snowboard",
  type: "physical_product",
  price_cents: 60000,
  aov_cents: 75000,
  margin_pct: 30,
  industry: "Sports & Fitness",
  landing_url: "https://shop.example.com/products/hydrogen",
};

const INTENT = {
  planned_audience_role: "cold",
  planned_geo: { countries: ["US"], regions: [], radius_miles: null },
  planned_optimization_event: "PURCHASE",
  planned_daily_budget_cents: 30000,
  current_iso_date: "2026-05-08",
};

function validRange({ low, mid, high, confidence = "moderate", sourceYear = 2025 } = {}) {
  return {
    low, mid, high, confidence,
    sources: [
      { name: "WordStream 2025 Sports benchmarks", year: sourceYear },
      { name: "Triple Whale Q1 2025 DTC report", year: 2025 },
    ],
  };
}

describe("computeFunnelCacheKey", () => {
  it("identical inputs produce identical keys", () => {
    const a = computeFunnelCacheKey({ product: PRODUCT, intent: INTENT, brand: { recognition_signal: "new" } });
    const b = computeFunnelCacheKey({ product: PRODUCT, intent: INTENT, brand: { recognition_signal: "new" } });
    expect(a).toBe(b);
  });

  it("different season produces different keys", () => {
    const may = computeFunnelCacheKey({ product: PRODUCT, intent: INTENT, brand: {} });
    const dec = computeFunnelCacheKey({ product: PRODUCT, intent: { ...INTENT, current_iso_date: "2026-12-15" }, brand: {} });
    expect(may).not.toBe(dec);
  });

  it("different price bracket produces different keys", () => {
    const high = computeFunnelCacheKey({ product: PRODUCT, intent: INTENT, brand: {} });
    const low = computeFunnelCacheKey({ product: { ...PRODUCT, price_cents: 1500 }, intent: INTENT, brand: {} });
    expect(high).not.toBe(low);
  });

  it("different audience role produces different keys", () => {
    const cold = computeFunnelCacheKey({ product: PRODUCT, intent: INTENT, brand: {} });
    const retention = computeFunnelCacheKey({ product: PRODUCT, intent: { ...INTENT, planned_audience_role: "retention" }, brand: {} });
    expect(cold).not.toBe(retention);
  });
});

describe("__test__ bucketers", () => {
  it("bucketPrice maps cents to brackets", () => {
    expect(__test__.bucketPrice(0)).toBe("unknown");
    expect(__test__.bucketPrice(2000)).toBe("0_25");
    expect(__test__.bucketPrice(5000)).toBe("25_75");
    expect(__test__.bucketPrice(15000)).toBe("75_200");
    expect(__test__.bucketPrice(60000)).toBe("200_1000");
    expect(__test__.bucketPrice(150000)).toBe("1000_plus");
  });

  it("seasonQuarter maps ISO date to Q1-Q4", () => {
    expect(__test__.seasonQuarter("2026-01-15")).toBe("Q1");
    expect(__test__.seasonQuarter("2026-04-15")).toBe("Q2");
    expect(__test__.seasonQuarter("2026-08-15")).toBe("Q3");
    expect(__test__.seasonQuarter("2026-12-15")).toBe("Q4");
    expect(__test__.seasonQuarter(null)).toBeNull();
    expect(__test__.seasonQuarter("not-a-date")).toBeNull();
  });
});

describe("applyValidationRules", () => {
  it("returns declined output unchanged", () => {
    const decline = { declined: true, decline_reason: "no data", cpm_cents: null, ctr_pct: null, cvr_pct: null, reasoning: "", caveats: [] };
    expect(applyValidationRules(decline)).toEqual(decline);
  });

  it("forces decline when all metrics null but declined=false", () => {
    const result = applyValidationRules({
      declined: false,
      cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: "shrug", caveats: [],
    });
    expect(result.declined).toBe(true);
  });

  it("widens narrow bands (high / low < 1.3)", () => {
    const out = applyValidationRules({
      declined: false,
      cpm_cents: validRange({ low: 1000, mid: 1100, high: 1200 }), // 1.2× spread → narrow
      ctr_pct: validRange({ low: 1.0, mid: 1.5, high: 2.0 }),       // 2.0× spread → fine
      cvr_pct: validRange({ low: 1.0, mid: 1.5, high: 2.0 }),
      reasoning: "x", caveats: [],
    });
    expect(out.cpm_cents.high).toBeGreaterThanOrEqual(1500); // 1000 * 1.5
    expect(out.caveats.some((c) => c.includes("cpm_cents"))).toBe(true);
    // CTR / CVR untouched
    expect(out.ctr_pct.high).toBe(2.0);
  });

  it("preserves confidence when all sources are 2025+", () => {
    const out = applyValidationRules({
      declined: false,
      cpm_cents: validRange({ low: 1000, mid: 1500, high: 2200, confidence: "high", sourceYear: 2025 }),
      ctr_pct: null, cvr_pct: null,
      reasoning: "x", caveats: [],
    });
    expect(out.cpm_cents.confidence).toBe("high");
  });

  it("downgrades confidence one notch when ANY source is 2024", () => {
    const out = applyValidationRules({
      declined: false,
      cpm_cents: { low: 1000, mid: 1500, high: 2200, confidence: "high", sources: [
        { name: "WordStream 2024", year: 2024 },
      ]},
      ctr_pct: null, cvr_pct: null,
      reasoning: "x", caveats: [],
    });
    expect(out.cpm_cents.confidence).toBe("moderate");
    expect(out.caveats.some((c) => c.includes("2024"))).toBe(true);
  });
});

describe("funnelEstimator main flow", () => {
  beforeEach(() => generateMock.mockReset());

  it("declines when no industry on product", async () => {
    const r = await funnelEstimator({
      product: { ...PRODUCT, industry: null },
      intent: INTENT,
    });
    expect(r.declined).toBe(true);
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("invokes AI and returns validated output", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        declined: false,
        cpm_cents: validRange({ low: 800, mid: 1300, high: 1800, confidence: "moderate" }),
        ctr_pct: validRange({ low: 1.0, mid: 1.4, high: 1.8, confidence: "moderate" }),
        cvr_pct: validRange({ low: 0.5, mid: 0.8, high: 1.2, confidence: "low" }),
        reasoning: "Snowboards in Q2 are off-season; cold audience reduces CVR.",
        caveats: ["Q2 is off-season for winter sports"],
      },
    });

    const r = await funnelEstimator({
      product: PRODUCT,
      intent: INTENT,
      brand: { recognition_signal: "new" },
    });
    expect(r.declined).toBe(false);
    expect(r.cpm_cents.high).toBe(1800);
    expect(r.source).toBe("ai");
  });

  it("decline path: AI says it doesn't have data", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        declined: true,
        decline_reason: "No published 2024+ benchmarks for snowboards × Q2 cold prospecting",
        cpm_cents: null, ctr_pct: null, cvr_pct: null,
        reasoning: "Niche segment with insufficient published data",
        caveats: [],
      },
    });
    const r = await funnelEstimator({ product: PRODUCT, intent: INTENT });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toMatch(/No published/);
  });

  it("graceful fallback when AI throws", async () => {
    generateMock.mockRejectedValueOnce(new Error("rate limited"));
    const r = await funnelEstimator({ product: PRODUCT, intent: INTENT });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toMatch(/rate limited/i);
  });

  it("hits cache on second call with same key", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        declined: false,
        cpm_cents: validRange({ low: 800, mid: 1300, high: 1800 }),
        ctr_pct: null, cvr_pct: null,
        reasoning: "x", caveats: [],
      },
    });
    const cacheUpdates = {};
    const r1 = await funnelEstimator({
      product: PRODUCT, intent: INTENT, cache: {}, cacheUpdates,
    });
    expect(r1.source).toBe("ai");
    expect(generateMock).toHaveBeenCalledOnce();

    const cache = { funnel_estimate: cacheUpdates.funnel_estimate };
    const r2 = await funnelEstimator({
      product: PRODUCT, intent: INTENT, cache, cacheUpdates: {},
    });
    expect(r2.source).toBe("cache");
    expect(generateMock).toHaveBeenCalledOnce();
  });

  it("caches a clean decline (deterministic — re-asking won't help)", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        declined: true,
        decline_reason: "no data",
        cpm_cents: null, ctr_pct: null, cvr_pct: null,
        reasoning: "", caveats: [],
      },
    });
    const cacheUpdates = {};
    await funnelEstimator({
      product: PRODUCT, intent: INTENT, cache: {}, cacheUpdates,
    });
    expect(cacheUpdates.funnel_estimate?.output?.declined).toBe(true);
  });
});

// ── Schema validation tests (Zod boundary) ──

describe("Zod schema validation", () => {
  it("rejects ranges with low > mid", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        declined: false,
        cpm_cents: { low: 1500, mid: 1000, high: 2000, confidence: "moderate", sources: [
          { name: "Source A", year: 2025 }, { name: "Source B", year: 2025 },
        ]},
        ctr_pct: null, cvr_pct: null,
        reasoning: "x", caveats: [],
      },
    });
    // generateObject would normally throw on validation failure; our mock
    // returns the raw object — but FunnelEstimateResultSchema.parse() inside
    // the SDK would have rejected. Since we mock, we test that the validator
    // catches bad ranges. Instead we test via direct parse.
    const { FunnelEstimateResultSchema } = await import("../funnelEstimator");
    const result = FunnelEstimateResultSchema.safeParse({
      declined: false,
      cpm_cents: { low: 1500, mid: 1000, high: 2000, confidence: "moderate", sources: [
        { name: "A", year: 2025 }, { name: "B", year: 2025 },
      ]},
      ctr_pct: null, cvr_pct: null,
      reasoning: "x", caveats: [],
    });
    expect(result.success).toBe(false);
  });

  it("accepts a single-source metric (relaxed from 2 to 1)", async () => {
    const { FunnelEstimateResultSchema } = await import("../funnelEstimator");
    const result = FunnelEstimateResultSchema.safeParse({
      declined: false,
      cpm_cents: { low: 1000, mid: 1500, high: 2000, confidence: "moderate", sources: [
        { name: "Only one", year: 2025 },
      ]},
      ctr_pct: null, cvr_pct: null,
      reasoning: "x", caveats: [],
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty sources array", async () => {
    const { FunnelEstimateResultSchema } = await import("../funnelEstimator");
    const result = FunnelEstimateResultSchema.safeParse({
      declined: false,
      cpm_cents: { low: 1000, mid: 1500, high: 2000, confidence: "moderate", sources: [] },
      ctr_pct: null, cvr_pct: null,
      reasoning: "x", caveats: [],
    });
    expect(result.success).toBe(false);
  });

  it("accepts 2024 sources (with confidence downgrade applied post-AI)", async () => {
    const { FunnelEstimateResultSchema } = await import("../funnelEstimator");
    const result = FunnelEstimateResultSchema.safeParse({
      declined: false,
      cpm_cents: { low: 1000, mid: 1500, high: 2000, confidence: "moderate", sources: [
        { name: "WordStream Apparel 2024", year: 2024 },
      ]},
      ctr_pct: null, cvr_pct: null,
      reasoning: "x", caveats: [],
    });
    expect(result.success).toBe(true);
  });

  it("rejects sources with year < 2024", async () => {
    const { FunnelEstimateResultSchema } = await import("../funnelEstimator");
    const result = FunnelEstimateResultSchema.safeParse({
      declined: false,
      cpm_cents: { low: 1000, mid: 1500, high: 2000, confidence: "moderate", sources: [
        { name: "Old Source", year: 2019 },
      ]},
      ctr_pct: null, cvr_pct: null,
      reasoning: "x", caveats: [],
    });
    expect(result.success).toBe(false);
  });
});

describe("funnelEstimator — partial mode (Commit 8)", () => {
  beforeEach(() => generateMock.mockReset());

  it("partial cache key differs from full cache key for same inputs", () => {
    const fullKey = computeFunnelCacheKey({ product: PRODUCT, intent: INTENT, brand: {} });
    const partialKey = computeFunnelCacheKey({
      product: PRODUCT, intent: INTENT, brand: {},
      metrics: ["cvr"],
    });
    expect(fullKey).not.toBe(partialKey);
  });

  it("partial mode prompt mentions only requested metrics", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        declined: false,
        cpm_cents: null, ctr_pct: null,
        cvr_pct: validRange({ low: 1.0, mid: 1.5, high: 2.5 }),
        reasoning: "ok", caveats: [],
      },
    });
    await funnelEstimator({
      product: PRODUCT, intent: INTENT,
      metrics: ["cvr"],
    });
    const { prompt } = generateMock.mock.calls[0][1];
    expect(prompt).toMatch(/CVR/);
    expect(prompt).toMatch(/Partial mode/);
    // Asks the AI to set the unrequested metrics to null.
    expect(prompt).toMatch(/CPM, CTR/);
  });

  it("partial mode validation does NOT force decline when only requested metrics present", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        declined: false,
        cpm_cents: null, ctr_pct: null,
        cvr_pct: validRange({ low: 1.0, mid: 1.5, high: 2.5 }),
        reasoning: "ok", caveats: [],
      },
    });
    const result = await funnelEstimator({
      product: PRODUCT, intent: INTENT,
      metrics: ["cvr"],
    });
    expect(result.declined).toBe(false);
    expect(result.cvr_pct).toBeTruthy();
    expect(result.cpm_cents).toBeNull();
  });

  it("applyValidationRules({ metrics }) treats partial mode correctly", () => {
    const out = {
      declined: false,
      cpm_cents: null, ctr_pct: null,
      cvr_pct: { low: 1.0, mid: 1.5, high: 2.5, confidence: "moderate", sources: [{ name: "WS", year: 2025 }] },
      reasoning: "x", caveats: [],
    };
    const validated = applyValidationRules(out, { metrics: ["cvr"] });
    expect(validated.declined).toBe(false);
    expect(validated.cvr_pct).toBeTruthy();
  });

  it("applyValidationRules without metrics still forces decline when all metrics null", () => {
    const out = {
      declined: false,
      cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: "x", caveats: [],
    };
    const validated = applyValidationRules(out);
    expect(validated.declined).toBe(true);
  });
});
