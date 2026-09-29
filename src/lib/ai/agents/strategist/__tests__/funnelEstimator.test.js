import { describe, it, expect, vi, beforeEach } from "vitest";

const generateMock = vi.fn();
vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: (...args) => generateMock(...args),
}));

// Mock the cache module so AI flow tests don't hit Supabase. Pure helpers
// (canonicalBucket, computeCacheKey, bucket functions) are tested in
// funnelEstimateCache.test.js — here we just need read/write stubs.
const readMock = vi.fn(async () => null);    // default: always miss
const writeMock = vi.fn(async () => "cache-key-stub");
vi.mock("../funnelEstimateCache", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    readCache: (...args) => readMock(...args),
    writeCache: (...args) => writeMock(...args),
  };
});

import {
  funnelEstimator,
  applyValidationRules,
  FunnelEstimateResultSchema,
} from "../funnelEstimator";
import { canonicalBucket, computeCacheKey } from "../funnelEstimateCache";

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

beforeEach(() => {
  generateMock.mockReset();
  readMock.mockReset();
  readMock.mockResolvedValue(null);  // default: cache miss
  writeMock.mockReset();
  writeMock.mockResolvedValue("cache-key-stub");
});

// ── applyValidationRules ─────────────────────────────────────────────────

describe("applyValidationRules", () => {
  it("returns declined output unchanged", () => {
    const decline = { declined: true, decline_reason: "no data", cpm_cents: null, ctr_pct: null, cvr_pct: null, reasoning: "", caveats: [] };
    expect(applyValidationRules(decline)).toEqual(decline);
  });

  it("drops a rate its slot rules out: a signup rate as page loads, a CTR as post engagement", () => {
    const m = (mid) => ({ low: mid * 0.7, mid, high: mid * 1.4, confidence: "low", sources: [] });
    const traffic = applyValidationRules({ declined: false, cpm_cents: m(2300), ctr_pct: m(1), cvr_pct: m(1.8), reasoning: "", caveats: [] }, { event: "LANDING_PAGE_VIEWS" });
    expect(traffic.cvr_pct).toBeNull();
    expect(traffic.caveats.join(" ")).toContain("not a landing page view rate");
    const engaged = applyValidationRules({ declined: false, cpm_cents: m(2300), engagement_rate_pct: m(1.4), reasoning: "", caveats: [] }, { metrics: ["cpm", "engagement"], event: "POST_ENGAGEMENT" });
    expect(engaged.engagement_rate_pct).toBeNull();
    // A real page-load rate and a purchase rate on a sales campaign both stand.
    expect(applyValidationRules({ declined: false, cpm_cents: m(2300), ctr_pct: m(1), cvr_pct: m(80), reasoning: "", caveats: [] }, { event: "LANDING_PAGE_VIEWS" }).cvr_pct.mid).toBe(80);
    expect(applyValidationRules({ declined: false, cpm_cents: m(2300), ctr_pct: m(1), cvr_pct: m(1.8), reasoning: "", caveats: [] }, { event: "PURCHASE" }).cvr_pct.mid).toBe(1.8);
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

// ── Main flow (cache mocked to always miss except where noted) ───────────

describe("funnelEstimator main flow", () => {
  it("declines when no industry on product", async () => {
    const r = await funnelEstimator({
      product: { ...PRODUCT, industry: null },
      intent: INTENT,
    });
    expect(r.declined).toBe(true);
    expect(generateMock).not.toHaveBeenCalled();
    expect(readMock).not.toHaveBeenCalled();
  });

  it("invokes AI and writes to cache on success", async () => {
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
    expect(writeMock).toHaveBeenCalledOnce();
    // First arg to writeCache is the kind
    expect(writeMock.mock.calls[0][0]).toBe("pure_recall");
  });

  it("returns cached output when cache hits", async () => {
    const cachedOutput = {
      declined: false,
      cpm_cents: validRange({ low: 800, mid: 1300, high: 1800 }),
      ctr_pct: null, cvr_pct: null,
      reasoning: "from cache", caveats: [],
    };
    readMock.mockResolvedValueOnce({ output: cachedOutput, cache_key: "abc123" });

    const r = await funnelEstimator({
      product: PRODUCT,
      intent: INTENT,
    });
    expect(r.source).toBe("cache");
    expect(r.reasoning).toBe("from cache");
    expect(generateMock).not.toHaveBeenCalled();
    expect(writeMock).not.toHaveBeenCalled();
  });

  it("decline path: AI says it doesn't have data — caches the decline", async () => {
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
    // Clean declines are cached too — deterministic, re-asking won't help.
    expect(writeMock).toHaveBeenCalledOnce();
  });

  it("graceful fallback when AI throws — caches the failure", async () => {
    generateMock.mockRejectedValueOnce(new Error("rate limited"));
    const r = await funnelEstimator({ product: PRODUCT, intent: INTENT });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toMatch(/rate limited/i);
    expect(writeMock).toHaveBeenCalledOnce();
  });
});

// ── Schema validation tests (Zod boundary) ──

describe("Zod schema validation", () => {
  it("accepts a single-source metric (relaxed from 2 to 1)", () => {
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

  it("rejects empty sources array", () => {
    const result = FunnelEstimateResultSchema.safeParse({
      declined: false,
      cpm_cents: { low: 1000, mid: 1500, high: 2000, confidence: "moderate", sources: [] },
      ctr_pct: null, cvr_pct: null,
      reasoning: "x", caveats: [],
    });
    expect(result.success).toBe(false);
  });

  it("accepts 2024 sources (with confidence downgrade applied post-AI)", () => {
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

  it("rejects sources with year < 2024", () => {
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

// ── Partial mode ────────────────────────────────────────────────────────

describe("funnelEstimator — partial mode", () => {
  it("partial cache key differs from full cache key for same inputs", () => {
    const fullBucket = canonicalBucket({ product: PRODUCT, intent: INTENT, brand: {}, pixel: {} });
    const partialBucket = canonicalBucket({
      product: PRODUCT, intent: INTENT, brand: {}, pixel: {},
      metrics: ["cvr"],
    });
    expect(computeCacheKey(fullBucket)).not.toBe(computeCacheKey(partialBucket));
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
    expect(prompt).toMatch(/Only CVR is needed/);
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

// ── Unknown-value propagation to the prompt ────────────────────────────

describe("unknown stub-field semantics in prompt", () => {
  it("'unknown' string for has_social/domain_age flows into prompt", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        declined: false,
        cpm_cents: validRange({ low: 1000, mid: 1500, high: 2000 }),
        ctr_pct: null, cvr_pct: null,
        reasoning: "x", caveats: [],
      },
    });
    await funnelEstimator({
      product: PRODUCT, intent: INTENT,
      brand: {
        recognition_signal: "new",
        has_social_presence: "unknown",
        domain_age_days: "unknown",
      },
    });
    const { prompt } = generateMock.mock.calls[0][1];
    expect(prompt).toMatch(/has_social_presence":\s*"unknown"/);
    expect(prompt).toMatch(/domain_age_days":\s*"unknown"/);
  });

  it("null pixel events flows as 'unknown'", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        declined: false,
        cpm_cents: validRange({ low: 1000, mid: 1500, high: 2000 }),
        ctr_pct: null, cvr_pct: null,
        reasoning: "x", caveats: [],
      },
    });
    await funnelEstimator({
      product: PRODUCT, intent: INTENT,
      pixel: { event_count_lifetime: null },
    });
    const { prompt } = generateMock.mock.calls[0][1];
    expect(prompt).toMatch(/event_count_lifetime":\s*"unknown"/);
  });
});
