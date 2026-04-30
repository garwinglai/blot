import { describe, it, expect } from "vitest";
import { blendPastCPA, blendPastMetric } from "../pastCampaignBlending";

// ── Regression coverage for the legacy CPA-only entry point ─────────────────

describe("blendPastCPA (regression — signature unchanged)", () => {
  it("recent + volume → near full weight on past", () => {
    const r = blendPastCPA({
      pastCpaCents: 4000,
      eventCount: 50,
      dataAgeDays: 10,
      industryBenchmarkCpaCents: 5000,
    });
    expect(r.pastWeight).toBe(1.0);
    expect(r.blendedCpaCents).toBe(4000);
  });

  it("old + low volume → mostly industry", () => {
    const r = blendPastCPA({
      pastCpaCents: 4000,
      eventCount: 5,
      dataAgeDays: 400,
      industryBenchmarkCpaCents: 5000,
    });
    // weight = 0.0 → blended is 100% industry
    expect(r.pastWeight).toBe(0);
    expect(r.blendedCpaCents).toBe(5000);
  });

  it("legacy aliases (pastPurchaseCpaCents, purchaseCount) still work", () => {
    const r = blendPastCPA({
      pastPurchaseCpaCents: 4000,
      purchaseCount: 50,
      dataAgeDays: 10,
      industryBenchmarkCpaCents: 5000,
    });
    expect(r.pastWeight).toBe(1.0);
  });

  it("past CPA worse than industry → directional dampen", () => {
    const r = blendPastCPA({
      pastCpaCents: 8000,                  // 1.6× industry → dampen 0.5
      eventCount: 50,
      dataAgeDays: 10,
      industryBenchmarkCpaCents: 5000,
    });
    expect(r.pastWeight).toBe(0.5);
  });
});

// ── Multi-metric blender (Phase E new surface) ──────────────────────────────

describe("blendPastMetric — cost metric direction", () => {
  it("CPA past at industry → no dampen, full matrix weight", () => {
    const r = blendPastMetric({
      pastValue: 5000, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 5000, metric: "cpa_cents",
    });
    expect(r.pastWeight).toBe(1.0);
    expect(r.blendedValue).toBe(5000);
  });

  it("CPA past worse than industry (1.2×) → dampen 0.75", () => {
    const r = blendPastMetric({
      pastValue: 6000, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 5000, metric: "cpa_cents",
    });
    expect(r.pastWeight).toBe(0.75);
  });

  it("CPA past much worse (1.6×) → dampen 0.5", () => {
    const r = blendPastMetric({
      pastValue: 8000, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 5000, metric: "cpa_cents",
    });
    expect(r.pastWeight).toBe(0.5);
  });

  it("CPA past better than industry (0.8×) → no dampen", () => {
    const r = blendPastMetric({
      pastValue: 4000, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 5000, metric: "cpa_cents",
    });
    expect(r.pastWeight).toBe(1.0);
  });

  it("CPM behaves like cost metric (worse=past>industry)", () => {
    const r = blendPastMetric({
      pastValue: 1500, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 1000, metric: "cpm_cents",
    });
    expect(r.pastWeight).toBe(0.75);
  });
});

describe("blendPastMetric — rate metric direction", () => {
  it("CTR past at industry → no dampen", () => {
    const r = blendPastMetric({
      pastValue: 1.5, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 1.5, metric: "ctr_pct",
    });
    expect(r.pastWeight).toBe(1.0);
    expect(r.blendedValue).toBe(1.5);
  });

  it("CTR past WORSE than industry (0.8×) → dampen 0.75", () => {
    const r = blendPastMetric({
      pastValue: 1.2, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 1.5, metric: "ctr_pct",
    });
    expect(r.pastWeight).toBe(0.75);
  });

  it("CTR past much worse (0.5×) → dampen 0.5", () => {
    const r = blendPastMetric({
      pastValue: 0.75, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 1.5, metric: "ctr_pct",
    });
    expect(r.pastWeight).toBe(0.5);
  });

  it("CTR past better than industry (1.5×) → no dampen", () => {
    const r = blendPastMetric({
      pastValue: 2.25, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 1.5, metric: "ctr_pct",
    });
    expect(r.pastWeight).toBe(1.0);
  });

  it("CVR uses rate-metric direction (worse=past<industry)", () => {
    const r = blendPastMetric({
      pastValue: 1.0, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 2.0, metric: "cvr_pct",
    });
    // 0.5× → second tier → 0.5
    expect(r.pastWeight).toBe(0.5);
  });

  it("hook_rate_pct uses rate-metric direction (0.7× → first dampen)", () => {
    const r = blendPastMetric({
      pastValue: 21, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 30, metric: "hook_rate_pct",
    });
    // 21/30 = 0.7 → first dampen tier (>= 0.67) → 0.75
    expect(r.pastWeight).toBe(0.75);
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

  it("industry value 0 disables dampening (returns matrix weight)", () => {
    const r = blendPastMetric({
      pastValue: 1000, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 0, metric: "cpa_cents",
    });
    expect(r.pastWeight).toBe(1.0); // matrix value, no dampen
  });

  it("unknown metric → returns industry value, weight 0", () => {
    const r = blendPastMetric({
      pastValue: 100, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 200, metric: "unknown_metric",
    });
    expect(r.blendedValue).toBe(200);
    expect(r.pastWeight).toBe(0);
    expect(r.source).toContain("unknown");
  });

  it("objective cap clamps weight (TRAFFIC = 0.6 max)", () => {
    const r = blendPastMetric({
      pastValue: 5000, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 5000, metric: "cpa_cents",
      objectiveKey: "OUTCOME_TRAFFIC",
    });
    expect(r.pastWeight).toBe(0.6);
  });

  it("blended math: 0.5 weight → midpoint", () => {
    const r = blendPastMetric({
      pastValue: 100, eventCount: 50, dataAgeDays: 10,
      industryBenchmarkValue: 200, metric: "cpa_cents",
      objectiveKey: "OUTCOME_AWARENESS",  // cap 0.5
    });
    expect(r.pastWeight).toBe(0.5);
    expect(r.blendedValue).toBe(150);
  });
});
