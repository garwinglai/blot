import { describe, it, expect } from "vitest";
import { resolveL2Benchmarks } from "../resolveL2Benchmarks";

function mockSupabase({ learnings = [] } = {}) {
  return {
    from: () => ({
      select: () => {
        const chain = {
          eq: () => chain,
          in: () => chain,
          order: () => chain,
          then: (resolve) => resolve({ data: learnings }),
        };
        return chain;
      },
    }),
  };
}

const NOW = Date.now();
const daysAgo = (n) => new Date(NOW - n * 86_400_000).toISOString();

describe("resolveL2Benchmarks", () => {
  it("returns null when no supabase or userId", async () => {
    expect(await resolveL2Benchmarks({})).toBe(null);
    expect(await resolveL2Benchmarks({ supabase: {} })).toBe(null);
  });

  it("returns null when brand has no learnings within 90d", async () => {
    const r = await resolveL2Benchmarks({
      supabase: mockSupabase({ learnings: [
        { created_at: daysAgo(120), objective: "OUTCOME_SALES", actual_metrics: { ctr_pct: 1.5, conversions: 50, impressions: 50000 } },
      ] }),
      userId: "u1", objective: "OUTCOME_SALES",
    });
    expect(r).toBe(null);
  });

  it("returns L2 payload with high confidence when gate passes", async () => {
    const r = await resolveL2Benchmarks({
      supabase: mockSupabase({ learnings: [
        { created_at: daysAgo(10), objective: "OUTCOME_SALES",
          actual_metrics: { cpm_cents: 1200, ctr_pct: 1.5, hook_rate_pct: 25, impressions: 50000, conversions: 50 } },
      ] }),
      userId: "u1", objective: "OUTCOME_SALES",
    });
    expect(r).not.toBe(null);
    expect(r.layer).toBe("L2");
    expect(r.layerName).toBe("this_brand_history");
    expect(r.confidence).toBe("high");
  });

  it("BINDING — L2 metrics object NEVER contains product-driven keys", async () => {
    const r = await resolveL2Benchmarks({
      supabase: mockSupabase({ learnings: [
        { created_at: daysAgo(10), objective: "OUTCOME_SALES",
          actual_metrics: {
            cpm_cents: 1200, ctr_pct: 1.5, hook_rate_pct: 25,
            // These should be IGNORED at L2 even if present in input
            cvr_pct: 2.0, atc_per_lpv_pct: 30, purchase_per_atc_pct: 40,
            impressions: 50000, conversions: 50,
          } },
      ] }),
      userId: "u1", objective: "OUTCOME_SALES",
    });
    expect(r.metrics).not.toHaveProperty("cvrPct");
    expect(r.metrics).not.toHaveProperty("atcPerLpvPct");
    expect(r.metrics).not.toHaveProperty("purchasePerAtcPct");
    expect(r.perMetric).not.toHaveProperty("cvr_pct");
    expect(r.perMetric).not.toHaveProperty("atc_per_lpv_pct");
    expect(r.perMetric).not.toHaveProperty("purchase_per_atc_pct");
  });

  it("BINDING — L2 perMetric only contains brand-driven keys", async () => {
    const r = await resolveL2Benchmarks({
      supabase: mockSupabase({ learnings: [
        { created_at: daysAgo(5), objective: "OUTCOME_SALES",
          actual_metrics: { cpm_cents: 1000, ctr_pct: 1.2, hook_rate_pct: 20, impressions: 50000, conversions: 50 } },
      ] }),
      userId: "u1", objective: "OUTCOME_SALES",
    });
    expect(Object.keys(r.perMetric).sort()).toEqual(["cpm_cents", "ctr_pct", "hook_rate_pct"].sort());
  });

  it("aggregates across products (no product_id filter)", async () => {
    const r = await resolveL2Benchmarks({
      supabase: mockSupabase({ learnings: [
        { created_at: daysAgo(10), objective: "OUTCOME_SALES",
          actual_metrics: { cpm_cents: 1000, ctr_pct: 1.0, hook_rate_pct: 20, impressions: 30000, conversions: 30 } },
        { created_at: daysAgo(20), objective: "OUTCOME_SALES",
          actual_metrics: { cpm_cents: 2000, ctr_pct: 2.0, hook_rate_pct: 30, impressions: 30000, conversions: 30 } },
      ] }),
      userId: "u1", objective: "OUTCOME_SALES",
    });
    expect(r.perMetric.cpm_cents.point).toBe(1500);
    expect(r.perMetric.ctr_pct.point).toBe(1.5);
    expect(r.perMetric.hook_rate_pct.point).toBe(25);
  });

  it("attribution text matches master §6 wording", async () => {
    const r = await resolveL2Benchmarks({
      supabase: mockSupabase({ learnings: [
        { created_at: daysAgo(10), objective: "OUTCOME_SALES", actual_metrics: { ctr_pct: 1.5, impressions: 50000 } },
        { created_at: daysAgo(20), objective: "OUTCOME_SALES", actual_metrics: { ctr_pct: 1.6, impressions: 50000 } },
      ] }),
      userId: "u1", objective: "OUTCOME_SALES",
    });
    expect(r.attributionText).toBe("Based on 2 past campaigns across your brand");
  });

  it("filters by objective when provided", async () => {
    const r = await resolveL2Benchmarks({
      supabase: mockSupabase({ learnings: [
        { created_at: daysAgo(10), objective: "OUTCOME_LEADS",
          actual_metrics: { ctr_pct: 5.0, impressions: 50000 } },
        { created_at: daysAgo(20), objective: "OUTCOME_SALES",
          actual_metrics: { ctr_pct: 1.5, impressions: 50000 } },
      ] }),
      userId: "u1", objective: "OUTCOME_SALES",
    });
    expect(r.dataVolume.campaigns).toBe(1);
    expect(r.perMetric.ctr_pct.point).toBe(1.5);
  });

  it("computes p25/p75 only when ≥3 rows", async () => {
    const r = await resolveL2Benchmarks({
      supabase: mockSupabase({ learnings: [
        { created_at: daysAgo(5), objective: "OUTCOME_SALES",  actual_metrics: { ctr_pct: 1.0, impressions: 50000 } },
        { created_at: daysAgo(15), objective: "OUTCOME_SALES", actual_metrics: { ctr_pct: 2.0, impressions: 50000 } },
        { created_at: daysAgo(25), objective: "OUTCOME_SALES", actual_metrics: { ctr_pct: 3.0, impressions: 50000 } },
      ] }),
      userId: "u1", objective: "OUTCOME_SALES",
    });
    expect(r.perMetric.ctr_pct.p25).not.toBe(null);
    expect(r.perMetric.ctr_pct.p75).not.toBe(null);
  });
});
