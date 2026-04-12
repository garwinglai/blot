import { describe, it, expect } from "vitest";
import {
  bayesianPastWeight,
  deviationRatio,
  dampeningFactor,
  blendMetric,
  resolveCalibratedMetrics,
} from "../rollupMetricsFromCampaigns";

describe("bayesianPastWeight", () => {
  it("returns 0 for zero events (no signal)", () => {
    expect(bayesianPastWeight(0)).toBe(0);
    expect(bayesianPastWeight(null)).toBe(0);
    expect(bayesianPastWeight(undefined)).toBe(0);
  });

  it("returns 0.5 at the half-point (50 events)", () => {
    expect(bayesianPastWeight(50)).toBeCloseTo(0.5, 4);
  });

  it("approaches 1.0 as events grow", () => {
    expect(bayesianPastWeight(500)).toBeCloseTo(0.91, 2);
    expect(bayesianPastWeight(1000)).toBeCloseTo(0.95, 2);
    expect(bayesianPastWeight(10000)).toBeCloseTo(0.995, 3);
  });

  it("gives small weight to small samples", () => {
    expect(bayesianPastWeight(5)).toBeCloseTo(0.09, 2);
    expect(bayesianPastWeight(10)).toBeCloseTo(0.17, 2);
    expect(bayesianPastWeight(25)).toBeCloseTo(0.33, 2);
  });
});

describe("deviationRatio", () => {
  it("returns 1.0 when past equals industry", () => {
    expect(deviationRatio(100, 100)).toBe(1.0);
  });

  it("is symmetric (always >= 1.0)", () => {
    expect(deviationRatio(100, 200)).toBe(2.0);
    expect(deviationRatio(200, 100)).toBe(2.0);
  });

  it("returns 1.0 when industry is missing or zero", () => {
    expect(deviationRatio(100, null)).toBe(1.0);
    expect(deviationRatio(100, 0)).toBe(1.0);
  });

  it("returns 1.0 when past is missing or zero", () => {
    expect(deviationRatio(null, 100)).toBe(1.0);
    expect(deviationRatio(0, 100)).toBe(1.0);
  });
});

describe("dampeningFactor", () => {
  it("no dampening within 1.5x", () => {
    expect(dampeningFactor(1.0)).toBe(1.0);
    expect(dampeningFactor(1.4)).toBe(1.0);
    expect(dampeningFactor(1.5)).toBe(1.0);
  });

  it("mild dampening for 1.5x-2.5x", () => {
    expect(dampeningFactor(2.0)).toBe(0.8);
    expect(dampeningFactor(2.5)).toBe(0.8);
  });

  it("heavy dampening for 2.5x-4x", () => {
    expect(dampeningFactor(3.0)).toBe(0.5);
    expect(dampeningFactor(4.0)).toBe(0.5);
  });

  it("extreme dampening beyond 4x", () => {
    expect(dampeningFactor(5.0)).toBe(0.25);
    expect(dampeningFactor(10.0)).toBe(0.25);
  });
});

describe("blendMetric", () => {
  it("returns null when both past and industry are null", () => {
    expect(blendMetric({ pastValue: null, industryValue: null, basePastWeight: 0.5 })).toEqual({
      value: null,
      effectivePastWeight: 0,
    });
  });

  it("returns industry when past is null", () => {
    const result = blendMetric({ pastValue: null, industryValue: 1500, basePastWeight: 0.5 });
    expect(result.value).toBe(1500);
    expect(result.effectivePastWeight).toBe(0);
  });

  it("returns past when industry is null", () => {
    const result = blendMetric({ pastValue: 1200, industryValue: null, basePastWeight: 0.5 });
    expect(result.value).toBe(1200);
    expect(result.effectivePastWeight).toBe(1);
  });

  it("blends 50/50 at half-point with no dampening", () => {
    // past=1500, industry=1500 → no deviation → no dampening → effectiveWeight = basePastWeight
    const result = blendMetric({ pastValue: 1500, industryValue: 1500, basePastWeight: 0.5 });
    expect(result.value).toBe(1500);
    expect(result.effectivePastWeight).toBe(0.5);
  });

  it("dampens past weight when deviation is large", () => {
    // past=10000, industry=1500 → ratio 6.67x → 0.25 dampening → effectiveWeight = 0.5 × 0.25 = 0.125
    const result = blendMetric({ pastValue: 10000, industryValue: 1500, basePastWeight: 0.5 });
    expect(result.effectivePastWeight).toBeCloseTo(0.125, 3);
    // Result should be much closer to industry than to past
    expect(result.value).toBeLessThan(3000); // Way closer to 1500 than 10000
  });

  it("does not dampen when within 1.5x", () => {
    // past=1800, industry=1500 → ratio 1.2x → no dampening
    const result = blendMetric({ pastValue: 1800, industryValue: 1500, basePastWeight: 0.5 });
    expect(result.effectivePastWeight).toBe(0.5);
    expect(result.value).toBe(1650); // Exact midpoint of 1500 and 1800
  });
});

describe("resolveCalibratedMetrics — integration", () => {
  const industryMetrics = { cpmCents: 1500, ctrPct: 1.8, cvrPct: 1.6 };

  it("returns industry when no past data", () => {
    const result = resolveCalibratedMetrics({
      planCalibrated: null,
      industryMetrics,
      currentObjective: "OUTCOME_SALES",
    });
    expect(result.source).toBe("industry_benchmark");
    expect(result.cpmCents).toBe(1500);
    expect(result.pastWeight).toBe(0);
  });

  it("returns industry when past objective doesn't match", () => {
    const result = resolveCalibratedMetrics({
      planCalibrated: {
        meta_cpm_cents: 1200,
        meta_ctr_pct: 2.5,
        meta_cvr_pct: 3.0,
        objective: "OUTCOME_TRAFFIC",
        total_events: 500,
      },
      industryMetrics,
      currentObjective: "OUTCOME_SALES",
    });
    expect(result.source).toBe("industry_benchmark");
    expect(result.cpmCents).toBe(1500); // industry value
  });

  it("blends with high past weight when events are high", () => {
    const result = resolveCalibratedMetrics({
      planCalibrated: {
        meta_cpm_cents: 1200,
        meta_ctr_pct: 2.5,
        meta_cvr_pct: 3.0,
        objective: "OUTCOME_SALES",
        total_events: 500,
      },
      industryMetrics,
      currentObjective: "OUTCOME_SALES",
    });
    expect(result.source).toBe("past_campaigns");
    expect(result.pastWeight).toBeGreaterThan(0.7);
    // Result should be closer to past than to industry
    expect(result.cpmCents).toBeLessThan(1400);
  });

  it("blends moderately when events are at half-point", () => {
    const result = resolveCalibratedMetrics({
      planCalibrated: {
        meta_cpm_cents: 1000,
        meta_ctr_pct: 2.0,
        meta_cvr_pct: 2.0,
        objective: "OUTCOME_SALES",
        total_events: 50,
      },
      industryMetrics,
      currentObjective: "OUTCOME_SALES",
    });
    expect(result.source).toBe("blend");
    expect(result.pastWeight).toBeCloseTo(0.5, 1);
  });

  it("falls back to industry when past has very few events", () => {
    const result = resolveCalibratedMetrics({
      planCalibrated: {
        meta_cpm_cents: 1000,
        meta_ctr_pct: 5.0,
        meta_cvr_pct: 30.0, // wildly inflated rates from a tiny sample
        objective: "OUTCOME_SALES",
        total_events: 3,
      },
      industryMetrics,
      currentObjective: "OUTCOME_SALES",
    });
    // 3 events → ~6% past weight → industry-anchored
    expect(result.source).toBe("industry_benchmark");
    // CPM should still be very close to industry (1500), not the noisy past (1000)
    expect(result.cpmCents).toBeGreaterThan(1400);
  });

  it("dampens past weight when past metric deviates wildly from industry", () => {
    const result = resolveCalibratedMetrics({
      planCalibrated: {
        meta_cpm_cents: 1500, // matches industry — no dampening
        meta_ctr_pct: 1.8,    // matches industry — no dampening
        meta_cvr_pct: 50,     // 31x industry (1.6%) — extreme dampening
        objective: "OUTCOME_SALES",
        total_events: 500, // would be 91% past weight without dampening
      },
      industryMetrics,
      currentObjective: "OUTCOME_SALES",
    });
    // Per-metric dampening: CPM/CTR keep high weight, CVR is dampened heavily.
    // The blended CVR should be much closer to 1.6 (industry) than 50 (past).
    expect(result.cvrPct).toBeLessThan(15); // Way below the noisy 50%
    expect(result.cpmCents).toBe(1500); // CPM unaffected
  });

  it("returns past-only when industry is missing", () => {
    const result = resolveCalibratedMetrics({
      planCalibrated: {
        meta_cpm_cents: 1200,
        meta_ctr_pct: 2.5,
        meta_cvr_pct: 3.0,
        objective: "OUTCOME_SALES",
        total_events: 500,
      },
      industryMetrics: { cpmCents: null, ctrPct: null, cvrPct: null },
      currentObjective: "OUTCOME_SALES",
    });
    expect(result.source).toBe("past_campaigns");
    expect(result.pastWeight).toBe(1.0);
    expect(result.cpmCents).toBe(1200);
  });

  it("returns 'none' when both are missing", () => {
    const result = resolveCalibratedMetrics({
      planCalibrated: null,
      industryMetrics: { cpmCents: null, ctrPct: null, cvrPct: null },
      currentObjective: "OUTCOME_SALES",
    });
    expect(result.source).toBe("none");
    expect(result.cpmCents).toBeNull();
  });
});
