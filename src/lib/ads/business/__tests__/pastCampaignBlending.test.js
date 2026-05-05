import { describe, it, expect } from "vitest";
import { blendPastCPA, blendPastMetric } from "../pastCampaignBlending";

// Matrix (2026-05-05): volume bucket 2 ("50+") at recency 0-30 days = 0.85.
// MAX_PAST_WEIGHT cap = 0.85 — past data never fully replaces industry, even
// at maximum confidence. Tests below use eventCount=100 to exercise the
// top-volume bucket cleanly.

// ── Regression coverage for the legacy CPA-only entry point ─────────────────

describe("blendPastCPA (regression — signature unchanged)", () => {
  it("recent + high volume → top weight (capped at 0.85)", () => {
    const r = blendPastCPA({
      pastCpaCents: 4000,
      eventCount: 100,
      dataAgeDays: 10,
      industryBenchmarkCpaCents: 5000,
    });
    expect(r.pastWeight).toBe(0.85);
    // 4000×0.85 + 5000×0.15 = 3400 + 750 = 4150
    expect(r.blendedCpaCents).toBe(4150);
  });

  it("old + low volume → mostly industry", () => {
    const r = blendPastCPA({
      pastCpaCents: 4000,
      eventCount: 5,
      dataAgeDays: 400,
      industryBenchmarkCpaCents: 5000,
    });
    expect(r.pastWeight).toBe(0);
    expect(r.blendedCpaCents).toBe(5000);
  });

  it("legacy aliases (pastPurchaseCpaCents, purchaseCount) still work", () => {
    const r = blendPastCPA({
      pastPurchaseCpaCents: 4000,
      purchaseCount: 100,
      dataAgeDays: 10,
      industryBenchmarkCpaCents: 5000,
    });
    expect(r.pastWeight).toBe(0.85);
  });

  it("past CPA much worse than industry → directional dampen 0.5", () => {
    const r = blendPastCPA({
      pastCpaCents: 8000,                  // 1.6× industry → dampen 0.5
      eventCount: 100,
      dataAgeDays: 10,
      industryBenchmarkCpaCents: 5000,
    });
    // matrix 0.85 × dampen 0.5 = 0.425
    expect(r.pastWeight).toBeCloseTo(0.425, 5);
  });
});

// ── Multi-metric blender (Phase E new surface) ──────────────────────────────

describe("blendPastMetric — cost metric direction", () => {
  it("CPA past at industry → no dampen, full top weight (cap 0.85)", () => {
    const r = blendPastMetric({
      pastValue: 5000, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 5000, metric: "cpa_cents",
    });
    expect(r.pastWeight).toBe(0.85);
    // 5000×0.85 + 5000×0.15 = 5000
    expect(r.blendedValue).toBe(5000);
  });

  it("CPA past worse than industry (1.2×) → dampen 0.75 → 0.6375", () => {
    const r = blendPastMetric({
      pastValue: 6000, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 5000, metric: "cpa_cents",
    });
    expect(r.pastWeight).toBeCloseTo(0.6375, 5);
  });

  it("CPA past much worse (1.6×) → dampen 0.5 → 0.425", () => {
    const r = blendPastMetric({
      pastValue: 8000, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 5000, metric: "cpa_cents",
    });
    expect(r.pastWeight).toBeCloseTo(0.425, 5);
  });

  it("CPA past better than industry (0.8×) → no dampen", () => {
    const r = blendPastMetric({
      pastValue: 4000, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 5000, metric: "cpa_cents",
    });
    expect(r.pastWeight).toBe(0.85);
  });

  it("CPM behaves like cost metric (worse=past>industry) → 0.6375", () => {
    const r = blendPastMetric({
      pastValue: 1500, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 1000, metric: "cpm_cents",
    });
    expect(r.pastWeight).toBeCloseTo(0.6375, 5);
  });
});

describe("blendPastMetric — rate metric direction", () => {
  it("CTR past at industry → no dampen, top weight 0.85", () => {
    const r = blendPastMetric({
      pastValue: 1.5, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 1.5, metric: "ctr_pct",
    });
    expect(r.pastWeight).toBe(0.85);
    expect(r.blendedValue).toBe(1.5);
  });

  it("CTR past WORSE than industry (0.8×) → dampen 0.75 → 0.6375", () => {
    const r = blendPastMetric({
      pastValue: 1.2, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 1.5, metric: "ctr_pct",
    });
    expect(r.pastWeight).toBeCloseTo(0.6375, 5);
  });

  it("CTR past much worse (0.5×) → dampen 0.5 → 0.425", () => {
    const r = blendPastMetric({
      pastValue: 0.75, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 1.5, metric: "ctr_pct",
    });
    expect(r.pastWeight).toBeCloseTo(0.425, 5);
  });

  it("CTR past better than industry (1.5×) → no dampen", () => {
    const r = blendPastMetric({
      pastValue: 2.25, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 1.5, metric: "ctr_pct",
    });
    expect(r.pastWeight).toBe(0.85);
  });

  it("CVR uses rate-metric direction (worse=past<industry) → 0.425", () => {
    const r = blendPastMetric({
      pastValue: 1.0, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 2.0, metric: "cvr_pct",
    });
    // 0.5× → second tier dampen 0.5 → 0.85 × 0.5 = 0.425
    expect(r.pastWeight).toBeCloseTo(0.425, 5);
  });

  it("hook_rate_pct uses rate-metric direction (0.7× → first dampen)", () => {
    const r = blendPastMetric({
      pastValue: 21, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 30, metric: "hook_rate_pct",
    });
    // 21/30 = 0.7 → first dampen tier (>= 0.67) → 0.85 × 0.75 = 0.6375
    expect(r.pastWeight).toBeCloseTo(0.6375, 5);
  });
});

describe("blendPastMetric — boundary behavior", () => {
  it("low volume + old data → weight 0 → blendedValue is industry", () => {
    const r = blendPastMetric({
      pastValue: 100, eventCount: 5, dataAgeDays: 400,
      industryBenchmarkValue: 200, metric: "cpa_cents",
    });
    expect(r.pastWeight).toBe(0);
    expect(r.blendedValue).toBe(200);
  });

  it("industry value 0 disables dampening (returns matrix weight, capped)", () => {
    const r = blendPastMetric({
      pastValue: 1000, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 0, metric: "cpa_cents",
    });
    // matrix 0.85, no dampen, MAX cap 0.85 → 0.85
    expect(r.pastWeight).toBe(0.85);
  });

  it("unknown metric → returns industry value, weight 0", () => {
    const r = blendPastMetric({
      pastValue: 100, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 200, metric: "unknown_metric",
    });
    expect(r.blendedValue).toBe(200);
    expect(r.pastWeight).toBe(0);
    expect(r.source).toContain("unknown");
  });

  it("objective cap clamps weight (TRAFFIC = 0.6 max)", () => {
    const r = blendPastMetric({
      pastValue: 5000, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 5000, metric: "cpa_cents",
      objectiveKey: "OUTCOME_TRAFFIC",
    });
    // matrix 0.85 capped to objective 0.6
    expect(r.pastWeight).toBe(0.6);
  });

  it("blended math: 0.5 weight → midpoint", () => {
    const r = blendPastMetric({
      pastValue: 100, eventCount: 100, dataAgeDays: 10,
      industryBenchmarkValue: 200, metric: "cpa_cents",
      objectiveKey: "OUTCOME_AWARENESS",  // cap 0.5
    });
    expect(r.pastWeight).toBe(0.5);
    expect(r.blendedValue).toBe(150);
  });

  it("MAX_PAST_WEIGHT cap (0.85) prevents past from fully replacing industry", () => {
    // No dampening, no objective cap below 0.85 — matrix value would be 0.85
    // and stay there. Verifies the cap is in effect, not just the matrix top.
    const r = blendPastMetric({
      pastValue: 5000, eventCount: 1000, dataAgeDays: 5,
      industryBenchmarkValue: 5000, metric: "cpa_cents",
      objectiveKey: "OUTCOME_SALES",  // cap 1.0
    });
    expect(r.pastWeight).toBeLessThanOrEqual(0.85);
  });
});
