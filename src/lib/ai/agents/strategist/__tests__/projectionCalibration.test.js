import { describe, it, expect, vi } from "vitest";
import { computeBiasMultiplier, widenHighEndByMultiplier } from "../projectionCalibration";

function mockSupabase(rows) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          gte: () => Promise.resolve({ data: rows, error: null }),
        }),
      }),
    }),
  };
}

describe("widenHighEndByMultiplier", () => {
  it("returns the original range when multiplier <= 1", () => {
    const range = { low: 1000, high: 2000 };
    expect(widenHighEndByMultiplier(range, 1)).toEqual(range);
    expect(widenHighEndByMultiplier(range, 0.8)).toEqual(range);
  });

  it("widens the high end when multiplier > 1, leaves low alone", () => {
    const range = { low: 1000, high: 2000 };
    const out = widenHighEndByMultiplier(range, 1.25);
    expect(out.low).toBe(1000);
    expect(out.high).toBe(2500);
  });

  it("returns null/undefined unchanged", () => {
    expect(widenHighEndByMultiplier(null, 1.5)).toBeNull();
  });
});

describe("computeBiasMultiplier", () => {
  it("returns no-op when supabase missing", async () => {
    const out = await computeBiasMultiplier({ supabase: null, userId: "u1", layerSource: "x" });
    expect(out).toEqual({ multiplier: 1.0, sample_size: 0, confidence: "low" });
  });

  it("returns no-op when sample size below threshold (10)", async () => {
    const rows = Array.from({ length: 5 }, () => ({
      projected_metrics: { cpa_cents: 1000, cpa_source: "layer_2_blot_network" },
      actual_metrics: { cpa_cents: 1500 },
    }));
    const out = await computeBiasMultiplier({
      supabase: mockSupabase(rows), userId: "u1", layerSource: "layer_2_blot_network",
    });
    expect(out.multiplier).toBe(1.0);
    expect(out.sample_size).toBe(5);
  });

  it("computes mean ratio when ≥10 samples", async () => {
    const rows = Array.from({ length: 12 }, () => ({
      projected_metrics: { cpa_cents: 1000, cpa_source: "layer_2_blot_network" },
      actual_metrics: { cpa_cents: 1500 },
    }));
    const out = await computeBiasMultiplier({
      supabase: mockSupabase(rows), userId: "u1", layerSource: "layer_2_blot_network",
    });
    expect(out.multiplier).toBeCloseTo(1.5);
    expect(out.sample_size).toBe(12);
    expect(out.confidence).toBe("low");
  });

  it("clamps multiplier to 1.0 when ratio < 1 (never tightens)", async () => {
    const rows = Array.from({ length: 12 }, () => ({
      projected_metrics: { cpa_cents: 1500, cpa_source: "x" },
      actual_metrics: { cpa_cents: 1000 },
    }));
    const out = await computeBiasMultiplier({
      supabase: mockSupabase(rows), userId: "u1", layerSource: "x",
    });
    expect(out.multiplier).toBe(1.0);
  });

  it("filters by layerSource", async () => {
    const rows = [
      ...Array.from({ length: 10 }, () => ({
        projected_metrics: { cpa_cents: 1000, cpa_source: "x" },
        actual_metrics: { cpa_cents: 1300 },
      })),
      ...Array.from({ length: 10 }, () => ({
        projected_metrics: { cpa_cents: 1000, cpa_source: "y" },
        actual_metrics: { cpa_cents: 5000 },
      })),
    ];
    const out = await computeBiasMultiplier({
      supabase: mockSupabase(rows), userId: "u1", layerSource: "x",
    });
    expect(out.sample_size).toBe(10);
    expect(out.multiplier).toBeCloseTo(1.3);
  });

  it("ignores rows missing projected or actual cents", async () => {
    const rows = [
      ...Array.from({ length: 10 }, () => ({
        projected_metrics: { cpa_cents: 1000, cpa_source: "x" },
        actual_metrics: { cpa_cents: 1500 },
      })),
      { projected_metrics: { cpa_cents: 0, cpa_source: "x" }, actual_metrics: { cpa_cents: 1500 } },
      { projected_metrics: { cpa_cents: 1000, cpa_source: "x" }, actual_metrics: { cpa_cents: null } },
    ];
    const out = await computeBiasMultiplier({
      supabase: mockSupabase(rows), userId: "u1", layerSource: "x",
    });
    expect(out.sample_size).toBe(10);
  });

  it("confidence escalates with sample size", async () => {
    const make = (n) => Array.from({ length: n }, () => ({
      projected_metrics: { cpa_cents: 1000, cpa_source: "x" },
      actual_metrics: { cpa_cents: 1200 },
    }));
    const out15 = await computeBiasMultiplier({ supabase: mockSupabase(make(15)), userId: "u1", layerSource: "x" });
    const out35 = await computeBiasMultiplier({ supabase: mockSupabase(make(35)), userId: "u1", layerSource: "x" });
    expect(out15.confidence).toBe("med");
    expect(out35.confidence).toBe("high");
  });

  it("returns no-op on supabase error gracefully", async () => {
    const sb = {
      from: () => ({
        select: () => ({
          eq: () => ({ gte: () => Promise.resolve({ data: null, error: new Error("db down") }) }),
        }),
      }),
    };
    const out = await computeBiasMultiplier({ supabase: sb, userId: "u1", layerSource: "x" });
    expect(out.multiplier).toBe(1.0);
  });
});
