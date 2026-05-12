import { describe, it, expect } from "vitest";
import { readPlatformBenchmarkProjection } from "../platformBenchmarksLoader";

function makeBenchmark({ source = "blot_platform", campaignCount = 25, median = 4500, p25 = 3500, p75 = 6000 } = {}) {
  return {
    source,
    campaignCount,
    cpaCents: median,
    perMetric: {
      cpa_cents: { point: median, p25, p75 },
    },
  };
}

describe("readPlatformBenchmarkProjection", () => {
  it("returns null when no benchmarks slot exists", () => {
    expect(readPlatformBenchmarkProjection({ contextSnapshot: {} })).toBeNull();
  });

  it("returns null when source is not blot_platform", () => {
    const ctx = { benchmarks: makeBenchmark({ source: "blot_relaxed" }) };
    expect(readPlatformBenchmarkProjection({ contextSnapshot: ctx })).toBeNull();
  });

  it("returns null when campaign_count below 10", () => {
    const ctx = { benchmarks: makeBenchmark({ campaignCount: 5 }) };
    expect(readPlatformBenchmarkProjection({ contextSnapshot: ctx })).toBeNull();
  });

  it("returns null when median CPA missing or zero", () => {
    const ctx1 = { benchmarks: makeBenchmark({ median: 0 }) };
    expect(readPlatformBenchmarkProjection({ contextSnapshot: ctx1 })).toBeNull();
    const ctx2 = { benchmarks: { source: "blot_platform", campaignCount: 25, cpaCents: null, perMetric: { cpa_cents: { point: null } } } };
    expect(readPlatformBenchmarkProjection({ contextSnapshot: ctx2 })).toBeNull();
  });

  it("returns the projection when source + count + cpa are all valid", () => {
    const ctx = { benchmarks: makeBenchmark() };
    const out = readPlatformBenchmarkProjection({ contextSnapshot: ctx });
    expect(out).toEqual({
      median_cpa_cents: 4500,
      p25_cpa_cents: 3500,
      p75_cpa_cents: 6000,
      campaign_count: 25,
      source: "blot_platform",
    });
  });

  it("falls back to ±25% range when p25/p75 missing", () => {
    const ctx = {
      benchmarks: {
        source: "blot_platform",
        campaignCount: 12,
        cpaCents: 4000,
        perMetric: { cpa_cents: { point: 4000, p25: null, p75: null } },
      },
    };
    const out = readPlatformBenchmarkProjection({ contextSnapshot: ctx });
    expect(out.p25_cpa_cents).toBe(3000);
    expect(out.p75_cpa_cents).toBe(5000);
  });

  it("uses dataVolume.campaigns as fallback for count", () => {
    const ctx = {
      benchmarks: {
        source: "blot_platform",
        dataVolume: { campaigns: 20 },
        cpaCents: 3000,
        perMetric: { cpa_cents: { point: 3000, p25: 2500, p75: 3800 } },
      },
    };
    const out = readPlatformBenchmarkProjection({ contextSnapshot: ctx });
    expect(out.campaign_count).toBe(20);
  });
});
