import { describe, it, expect, vi } from "vitest";
import { resolveL1Benchmarks } from "../resolveL1Benchmarks";

function mockSupabase({ product = null, learnings = [] } = {}) {
  return {
    from: (table) => ({
      select: () => ({
        eq: (col, val) => {
          const chain = {
            _table: table, _filters: { [col]: val },
            eq: (c, v) => { chain._filters[c] = v; return chain; },
            in: () => chain,
            order: () => chain,
            maybeSingle: async () => ({ data: product }),
            then: undefined,
          };
          // Make it thenable for the product_learnings list query
          chain.then = (resolve) => resolve({ data: learnings });
          return chain;
        },
      }),
    }),
  };
}

const NOW = Date.now();
const daysAgo = (n) => new Date(NOW - n * 86_400_000).toISOString();

describe("resolveL1Benchmarks", () => {
  it("returns null when no supabase / userId / productId", async () => {
    expect(await resolveL1Benchmarks({})).toBe(null);
    expect(await resolveL1Benchmarks({ supabase: {} })).toBe(null);
    expect(await resolveL1Benchmarks({ supabase: {}, userId: "u1" })).toBe(null);
  });

  it("returns null when product has no learnings within 90d", async () => {
    const result = await resolveL1Benchmarks({
      supabase: mockSupabase({
        product: { calibrated_metrics: null },
        learnings: [
          { created_at: daysAgo(120), objective: "OUTCOME_SALES", actual_metrics: { cpa_cents: 4000, conversions: 50 } },
        ],
      }),
      userId: "u1", productId: "p1", objective: "OUTCOME_SALES",
    });
    expect(result).toBe(null);
  });

  it("returns L1 payload with high confidence when gate passes", async () => {
    const result = await resolveL1Benchmarks({
      supabase: mockSupabase({
        product: { calibrated_metrics: { meta_cpa_cents: 4000, meta_ctr_pct: 1.5, meta_cpm_cents: 1200, meta_cvr_pct: 2.0 } },
        learnings: [
          { created_at: daysAgo(10), objective: "OUTCOME_SALES",
            actual_metrics: { cpa_cents: 4000, conversions: 50, impressions: 50000, clicks: 750 } },
        ],
      }),
      userId: "u1", productId: "p1", objective: "OUTCOME_SALES",
    });
    expect(result).not.toBe(null);
    expect(result.layer).toBe("L1");
    expect(result.layerName).toBe("this_product_history");
    expect(result.confidence).toBe("high");
    expect(result.perMetric.cpa_cents.point).toBe(4000);
    expect(result.perMetric.ctr_pct.point).toBe(1.5);
    expect(result.dataVolume.campaigns).toBe(1);
    expect(result.dataVolume.events).toBe(50);
  });

  it("attribution text matches master §6 wording (singular vs plural)", async () => {
    const r1 = await resolveL1Benchmarks({
      supabase: mockSupabase({
        product: { calibrated_metrics: { meta_cpa_cents: 4000 } },
        learnings: [
          { created_at: daysAgo(10), objective: "OUTCOME_SALES",
            actual_metrics: { cpa_cents: 4000, conversions: 50, impressions: 50000 } },
        ],
      }),
      userId: "u1", productId: "p1", objective: "OUTCOME_SALES",
    });
    expect(r1.attributionText).toBe("Based on your 1 past campaign for this product");

    const r3 = await resolveL1Benchmarks({
      supabase: mockSupabase({
        product: { calibrated_metrics: {} },
        learnings: [
          { created_at: daysAgo(10), objective: "OUTCOME_SALES", actual_metrics: { cpa_cents: 3500, conversions: 50, impressions: 50000 } },
          { created_at: daysAgo(40), objective: "OUTCOME_SALES", actual_metrics: { cpa_cents: 4500, conversions: 60, impressions: 55000 } },
          { created_at: daysAgo(80), objective: "OUTCOME_SALES", actual_metrics: { cpa_cents: 4000, conversions: 70, impressions: 60000 } },
        ],
      }),
      userId: "u1", productId: "p1", objective: "OUTCOME_SALES",
    });
    expect(r3.attributionText).toBe("Based on your 3 past campaigns for this product");
  });

  it("computes p25/p75 only when ≥3 rows present", async () => {
    const r3 = await resolveL1Benchmarks({
      supabase: mockSupabase({
        product: { calibrated_metrics: {} },
        learnings: [
          { created_at: daysAgo(10), objective: "OUTCOME_SALES", actual_metrics: { cpa_cents: 3000, conversions: 50, impressions: 50000 } },
          { created_at: daysAgo(40), objective: "OUTCOME_SALES", actual_metrics: { cpa_cents: 4000, conversions: 50, impressions: 50000 } },
          { created_at: daysAgo(80), objective: "OUTCOME_SALES", actual_metrics: { cpa_cents: 5000, conversions: 50, impressions: 50000 } },
        ],
      }),
      userId: "u1", productId: "p1", objective: "OUTCOME_SALES",
    });
    expect(r3.perMetric.cpa_cents.p25).not.toBe(null);
    expect(r3.perMetric.cpa_cents.p75).not.toBe(null);
  });

  it("filters rows by objective when provided", async () => {
    const result = await resolveL1Benchmarks({
      supabase: mockSupabase({
        product: { calibrated_metrics: {} },
        learnings: [
          { created_at: daysAgo(10), objective: "OUTCOME_LEADS",
            actual_metrics: { cpa_cents: 1000, conversions: 100, impressions: 30000 } },
          { created_at: daysAgo(20), objective: "OUTCOME_SALES",
            actual_metrics: { cpa_cents: 5000, conversions: 50, impressions: 50000 } },
        ],
      }),
      userId: "u1", productId: "p1", objective: "OUTCOME_SALES",
    });
    expect(result).not.toBe(null);
    expect(result.dataVolume.campaigns).toBe(1);
    expect(result.perMetric.cpa_cents.point).toBe(5000);
  });

  it("includes evidenceLink scoped to the product", async () => {
    const result = await resolveL1Benchmarks({
      supabase: mockSupabase({
        product: { calibrated_metrics: {} },
        learnings: [{ created_at: daysAgo(10), objective: "OUTCOME_SALES", actual_metrics: { cpa_cents: 4000, conversions: 50 } }],
      }),
      userId: "u1", productId: "p1", objective: "OUTCOME_SALES",
    });
    expect(result.evidenceLink).toContain("p1");
  });

  it("ciClass reflects sample-size gate per metric", async () => {
    const result = await resolveL1Benchmarks({
      supabase: mockSupabase({
        product: { calibrated_metrics: {} },
        learnings: [
          { created_at: daysAgo(10), objective: "OUTCOME_SALES",
            actual_metrics: { cpa_cents: 4000, conversions: 50, impressions: 50000, clicks: 750 } },
        ],
      }),
      userId: "u1", productId: "p1", objective: "OUTCOME_SALES",
    });
    // 50 purchases ≥ 25 (purchase_per_atc smb floor)... but cpa uses purchases denom
    // 50000 imp >> 500 ctr smb floor
    expect(result.perMetric.ctr_pct.ciClass).toBe("smb_pass");
    // 750 clicks >= 100 lpv_rate smb floor (clicks denom)
    // (cpa_cents uses purchases as denom; we pass totalEvents = 50 conversions which clears 25)
  });
});
