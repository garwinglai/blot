import { describe, it, expect } from "vitest";
import {
  bucketPrice,
  bucketAov,
  bucketBudget,
  coreBucketDimensions,
  canonicalBucketForOutcomes,
  computeOutcomesBucketKey,
  canonicalBucketWithKey,
  OUTCOMES_BUCKET_SCHEMA_VER,
} from "../bucketing";
// Cross-bucket independence: outcomes bucket must NOT equal funnelEstimator bucket
import { canonicalBucket as funnelBucket } from "../funnelEstimateCache";

// ── bucketPrice / bucketAov ───────────────────────────────────────────────

describe("bucketPrice", () => {
  it("returns 'unknown' for null / zero / negative", () => {
    expect(bucketPrice(null)).toBe("unknown");
    expect(bucketPrice(undefined)).toBe("unknown");
    expect(bucketPrice(0)).toBe("unknown");
    expect(bucketPrice(-100)).toBe("unknown");
  });

  it("buckets at the boundaries", () => {
    expect(bucketPrice(2499)).toBe("0_25");
    expect(bucketPrice(2500)).toBe("25_75");
    expect(bucketPrice(7499)).toBe("25_75");
    expect(bucketPrice(7500)).toBe("75_200");
    expect(bucketPrice(19999)).toBe("75_200");
    expect(bucketPrice(20000)).toBe("200_1000");
    expect(bucketPrice(99999)).toBe("200_1000");
    expect(bucketPrice(100000)).toBe("1000_plus");
    expect(bucketPrice(500000)).toBe("1000_plus");
  });

  it("bucketAov is an alias for bucketPrice", () => {
    expect(bucketAov).toBe(bucketPrice);
  });
});

// ── bucketBudget ──────────────────────────────────────────────────────────

describe("bucketBudget", () => {
  it("returns 'unknown' for null / zero", () => {
    expect(bucketBudget(null)).toBe("unknown");
    expect(bucketBudget(0)).toBe("unknown");
  });

  it("buckets daily budget at the boundaries", () => {
    expect(bucketBudget(1499)).toBe("ultra_low");   // <$15/day
    expect(bucketBudget(1500)).toBe("low");         // $15
    expect(bucketBudget(4999)).toBe("low");         // <$50
    expect(bucketBudget(5000)).toBe("mid");         // $50
    expect(bucketBudget(19999)).toBe("mid");        // <$200
    expect(bucketBudget(20000)).toBe("high");       // $200
    expect(bucketBudget(49999)).toBe("high");       // <$500
    expect(bucketBudget(50000)).toBe("enterprise"); // $500+
    expect(bucketBudget(100000)).toBe("enterprise");
  });
});

// ── coreBucketDimensions ──────────────────────────────────────────────────

describe("coreBucketDimensions", () => {
  it("returns the 4 shared dimensions", () => {
    const core = coreBucketDimensions({
      product: { industry: "Skincare", type: "physical_product", aov_cents: 6000 },
      intent: { planned_audience_role: "cold" },
    });
    expect(Object.keys(core).sort()).toEqual([
      "aov_bracket", "audience_role", "industry", "product_type",
    ]);
    expect(core.industry).toBe("Skincare");
    expect(core.aov_bracket).toBe("25_75");
    expect(core.audience_role).toBe("cold");
  });

  it("handles missing fields gracefully", () => {
    const core = coreBucketDimensions({ product: {}, intent: {} });
    expect(core.industry).toBeNull();
    expect(core.aov_bracket).toBe("unknown");
    expect(core.audience_role).toBeNull();
  });
});

// ── canonicalBucketForOutcomes — 7 dimensions ─────────────────────────────

describe("canonicalBucketForOutcomes", () => {
  const SAMPLE = {
    product: { industry: "Skincare", type: "physical_product", aov_cents: 6000 },
    intent: {
      planned_audience_role: "cold",
      planned_optimization_event: "PURCHASE",
      planned_daily_budget_cents: 5000,
      objective: "OUTCOME_SALES",
    },
  };

  it("includes all 7 dimensions + schema_ver", () => {
    const b = canonicalBucketForOutcomes(SAMPLE);
    // 4 core + 3 outcomes-specific + schema_ver
    expect(Object.keys(b)).toEqual([
      "industry",
      "product_type",
      "aov_bracket",
      "audience_role",
      "budget_tier",
      "optimization_event",
      "objective",
      "schema_ver",
    ]);
    expect(b.budget_tier).toBe("mid");
    expect(b.optimization_event).toBe("PURCHASE");
    expect(b.objective).toBe("OUTCOME_SALES");
    expect(b.schema_ver).toBe(OUTCOMES_BUCKET_SCHEMA_VER);
  });

  it("produces stable bucket key for identical inputs", () => {
    const k1 = computeOutcomesBucketKey(canonicalBucketForOutcomes(SAMPLE));
    const k2 = computeOutcomesBucketKey(canonicalBucketForOutcomes(SAMPLE));
    expect(k1).toBe(k2);
    expect(k1).toHaveLength(64); // sha256 hex
  });

  it("differs from funnelEstimator's bucket key for the same product", () => {
    const outcomesBucket = canonicalBucketForOutcomes(SAMPLE);
    const funnelBucketObj = funnelBucket({
      product: SAMPLE.product,
      intent: { ...SAMPLE.intent, current_iso_date: "2026-05-22", planned_geo: { countries: ["US"] } },
      brand: {},
      pixel: {},
    });
    const outcomesKey = computeOutcomesBucketKey(outcomesBucket);
    const funnelKey = computeOutcomesBucketKey(funnelBucketObj);
    expect(outcomesKey).not.toBe(funnelKey);
  });

  it("two products in same outcomes bucket → same key", () => {
    // Two different industries, same everything else: should differ.
    const a = canonicalBucketForOutcomes({
      product: { industry: "Skincare", type: "physical_product", aov_cents: 6000 },
      intent: SAMPLE.intent,
    });
    const b = canonicalBucketForOutcomes({
      product: { industry: "Apparel", type: "physical_product", aov_cents: 6000 },
      intent: SAMPLE.intent,
    });
    expect(computeOutcomesBucketKey(a)).not.toBe(computeOutcomesBucketKey(b));

    // Same industry + everything: should match.
    const c = canonicalBucketForOutcomes({
      product: { industry: "Skincare", type: "physical_product", aov_cents: 6000 },
      intent: SAMPLE.intent,
    });
    expect(computeOutcomesBucketKey(a)).toBe(computeOutcomesBucketKey(c));
  });

  it("budget tier change shifts the bucket", () => {
    const lowBudget = canonicalBucketForOutcomes({
      product: SAMPLE.product,
      intent: { ...SAMPLE.intent, planned_daily_budget_cents: 1000 },
    });
    const highBudget = canonicalBucketForOutcomes({
      product: SAMPLE.product,
      intent: { ...SAMPLE.intent, planned_daily_budget_cents: 25000 },
    });
    expect(lowBudget.budget_tier).toBe("ultra_low");
    expect(highBudget.budget_tier).toBe("high");
    expect(computeOutcomesBucketKey(lowBudget)).not.toBe(computeOutcomesBucketKey(highBudget));
  });

  it("canonicalBucketWithKey returns both bucket and key", () => {
    const r = canonicalBucketWithKey(SAMPLE);
    expect(r.bucket).toBeDefined();
    expect(r.bucket_key).toHaveLength(64);
    expect(r.bucket_key).toBe(computeOutcomesBucketKey(r.bucket));
  });
});
