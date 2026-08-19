import { describe, it, expect } from "vitest";
import { normalizeProjectionToBands, __test__ } from "../normalizeProjectionToBands";

const { computePerSale, computePlanLevel, percentile } = __test__;

// ── Fixture builders ─────────────────────────────────────────────────────

function funnelEstimatorRec(overrides = {}) {
  return {
    break_even_cpa_cents: 4800,
    target_cpa_cents: 3360,
    projected_cpa_cents: 4500,
    projected_source: "funnel_estimator_sourced",
    projected_confidence: "moderate",
    projected_cpa_range_cents: { low: 2800, mid: 3600, high: 4500 },
    relevance_match: null,
    funnel_estimate: {
      declined: false,
      cpm_cents: { low: 1400, mid: 1800, high: 2200, confidence: "moderate", sources: [
        { name: "WordStream 2025 Apparel", year: 2025, note: "Q4 ecom DTC" },
      ] },
      ctr_pct: { low: 1.8, mid: 2.1, high: 2.4, confidence: "moderate", sources: [
        { name: "Triple Whale State of DTC 2025", year: 2025 },
      ] },
      cvr_pct: { low: 3.1, mid: 3.8, high: 4.5, confidence: "moderate", sources: [
        { name: "Shopify Plus Benchmarks 2025", year: 2025 },
      ] },
      reasoning: "Mid-AOV apparel at $80 in Q4 with established brand recognition.",
      caveats: ["Q4 seasonality applied (×1.15 on CPM)"],
    },
    aov_cents: 8000,
    margin_pct: 60,
    verdict: "right",
    ...overrides,
  };
}

function relevanceFunnelRec(overrides = {}) {
  return {
    break_even_cpa_cents: 4800,
    target_cpa_cents: 3360,
    projected_cpa_cents: 3500,
    projected_source: "relevance_matched_funnel",
    projected_confidence: "high",
    projected_cpa_range_cents: { low: 2200, mid: 3000, high: 3500 },
    relevance_match: {
      matched_ad_sets: [
        { ad_set_id: "a", weight: 1.0, role: "cpm_ctr_cvr", performance: { cpm_cents: 1500, ctr_pct: 2.0, cvr_pct: 3.5 } },
        { ad_set_id: "b", weight: 1.0, role: "cpm_ctr_cvr", performance: { cpm_cents: 1700, ctr_pct: 2.2, cvr_pct: 3.8 } },
        { ad_set_id: "c", weight: 1.0, role: "cpm_ctr_cvr", performance: { cpm_cents: 1900, ctr_pct: 2.4, cvr_pct: 4.1 } },
        { ad_set_id: "d", weight: 1.0, role: "cpm_ctr_cvr", performance: { cpm_cents: 2100, ctr_pct: 2.6, cvr_pct: 4.4 } },
      ],
    },
    funnel_estimate: null,
    aov_cents: 8000,
    margin_pct: 60,
    verdict: "right",
    ...overrides,
  };
}

function pointCpaRec(overrides = {}) {
  return {
    break_even_cpa_cents: 4800,
    target_cpa_cents: 3360,
    projected_cpa_cents: 4000,
    projected_source: "layer_0_product_learnings",
    projected_confidence: "high",
    projected_cpa_range_cents: { low: 3500, high: 4500 },
    relevance_match: null,
    funnel_estimate: null,
    aov_cents: 8000,
    margin_pct: 60,
    verdict: "right",
    ...overrides,
  };
}

// `objective` is required now: it decides what ONE result is worth. These cases
// all exercise SALES economics, where a result is a sale at the unit price.
const ctxFull = { objective: "SALES", aovCents: 8000, marginPercent: 60, dailyBudgetCents: 5000, durationDays: 14 };

// ── Tests ────────────────────────────────────────────────────────────────

describe("normalizeProjectionToBands", () => {
  it("returns null when budgetRec is null", () => {
    expect(normalizeProjectionToBands(null, ctxFull)).toBeNull();
  });

  it("returns null when verdict is no_projection", () => {
    expect(normalizeProjectionToBands({ verdict: "no_projection", projected_cpa_range_cents: null }, ctxFull)).toBeNull();
  });

  it("returns payload with full per-stage ranges for funnel_estimator_sourced", () => {
    const out = normalizeProjectionToBands(funnelEstimatorRec(), ctxFull);
    expect(out).not.toBeNull();
    expect(out.cpm_range).toEqual({ low: 1400, mid: 1800, high: 2200 });
    expect(out.ctr_range).toEqual({ low: 1.8, mid: 2.1, high: 2.4 });
    expect(out.cvr_range).toEqual({ low: 3.1, mid: 3.8, high: 4.5 });
    expect(out.source).toBe("funnel_estimator_sourced");
    expect(out.source_label).toMatch(/cited sources/i);
    expect(out.sources.length).toBeGreaterThan(0);
    expect(out.caveats).toContain("Q4 seasonality applied (×1.15 on CPM)");
  });

  it("derives p25/p75 ranges across matched ad sets for relevance_matched_funnel", () => {
    const out = normalizeProjectionToBands(relevanceFunnelRec(), ctxFull);
    expect(out).not.toBeNull();
    expect(out.cpm_range.low).toBeCloseTo(1650, 0);
    expect(out.cpm_range.high).toBeCloseTo(1950, 0);
    expect(out.ctr_range.mid).toBeCloseTo(2.3, 1);
    expect(out.cvr_range.high).toBeCloseTo(4.175, 2);
    expect(out.source_label).toMatch(/past campaign/i);
    expect(out.sources).toEqual([]); // no citations for past-data sources
  });

  it("returns null per-stage ranges for point-CPA sources but keeps per_sale + plan_level", () => {
    const out = normalizeProjectionToBands(pointCpaRec(), ctxFull);
    expect(out).not.toBeNull();
    expect(out.cpm_range).toBeNull();
    expect(out.ctr_range).toBeNull();
    expect(out.cvr_range).toBeNull();
    expect(out.per_sale).not.toBeNull();
    expect(out.plan_level).not.toBeNull();
    expect(out.source_label).toMatch(/past blot campaigns/i);
  });

  it("computes per_sale.verdict as healthy when net at high CPA is still positive", () => {
    // gross = $48; cpa range $28-$45 → net $3-$20 → healthy
    const rec = funnelEstimatorRec({ projected_cpa_range_cents: { low: 2800, high: 4500 } });
    const out = normalizeProjectionToBands(rec, ctxFull);
    expect(out.per_sale.verdict).toBe("healthy");
    expect(out.per_sale.net_low_cents).toBe(300);
    expect(out.per_sale.net_high_cents).toBe(2000);
  });

  it("computes per_sale.verdict as tight when net at high CPA goes negative", () => {
    // gross = $48; cpa range $30-$55 → net -$7 to $18 → tight
    const rec = funnelEstimatorRec({ projected_cpa_range_cents: { low: 3000, high: 5500 } });
    const out = normalizeProjectionToBands(rec, ctxFull);
    expect(out.per_sale.verdict).toBe("tight");
    expect(out.per_sale.net_low_cents).toBeLessThan(0);
    expect(out.per_sale.net_high_cents).toBeGreaterThan(0);
  });

  it("computes per_sale.verdict as underwater when net at low CPA also goes negative", () => {
    // gross = $48; cpa range $60-$80 → all negative → underwater
    const rec = funnelEstimatorRec({ projected_cpa_range_cents: { low: 6000, high: 8000 } });
    const out = normalizeProjectionToBands(rec, ctxFull);
    expect(out.per_sale.verdict).toBe("underwater");
    expect(out.per_sale.net_high_cents).toBeLessThan(0);
  });

  it("returns per_sale=null when AOV or margin missing, but plan_level still computes", () => {
    const out = normalizeProjectionToBands(funnelEstimatorRec({ aov_cents: null, margin_pct: null }), {
      ...ctxFull, aovCents: null, marginPercent: null,
    });
    expect(out.per_sale).toBeNull();
    expect(out.plan_level).not.toBeNull();
    expect(out.plan_level.contribution_low_cents).toBeNull();
  });

  it("returns plan_level=null when daily budget or duration missing", () => {
    const out = normalizeProjectionToBands(funnelEstimatorRec(), { ...ctxFull, dailyBudgetCents: null });
    expect(out.plan_level).toBeNull();
  });

  it("computes plan_level sales using inverse CPA (low CPA → more sales)", () => {
    // $5/day × 14 days = $700; cpa range $28-$45 → 15-25 sales
    const out = normalizeProjectionToBands(funnelEstimatorRec({
      projected_cpa_range_cents: { low: 2800, high: 4500 },
    }), ctxFull);
    expect(out.plan_level.total_spend_cents).toBe(70000);
    expect(out.plan_level.sales_low).toBe(Math.floor(70000 / 4500));   // 15
    expect(out.plan_level.sales_high).toBe(Math.floor(70000 / 2800));  // 25
  });
});

describe("computePerSale (unit)", () => {
  const sale = (cents) => ({ cents, basis: "sale", source: "unit_price" });

  it("computes gross from what a RESULT is worth × margin", () => {
    const out = computePerSale({ cpaRange: { low: 1000, high: 2000 }, aovCents: 8000, marginPercent: 60, resultValue: sale(8000) });
    expect(out.gross_per_sale_cents).toBe(4800);
    expect(out.value_per_result_cents).toBe(8000);
    expect(out.result_basis).toBe("sale");
  });

  /**
   * ⚠️ THE UNIT ERROR, IN THE BLOCK THE BRIEF ACTUALLY RENDERS. A lead is worth
   * the sale times the rate it closes, so the same CPA range that reads healthy
   * against a $59 sale reads underwater against a $14.75 lead.
   */
  it("prices a lead at the lead's worth, not the product's price", () => {
    // One CPA range, one product, one margin. The only thing that changes is
    // what a result IS — and the verdict flips because of it.
    const cpaRange = { low: 2000, high: 3000 };
    const asSale = computePerSale({ cpaRange, aovCents: 5900, marginPercent: 75, resultValue: sale(5900) });
    const asLead = computePerSale({
      cpaRange, aovCents: 5900, marginPercent: 75,
      resultValue: { cents: 1475, basis: "lead", source: "owner_close_rate" },
    });

    expect(asSale.gross_per_sale_cents).toBe(4425);
    expect(asSale.verdict).toBe("healthy");

    expect(asLead.value_per_result_cents).toBe(1475);
    expect(asLead.gross_per_sale_cents).toBe(1106);
    expect(asLead.verdict).toBe("underwater");
    // The product's own price is still carried, unchanged, for display.
    expect(asLead.aov_cents).toBe(5900);
  });

  it("returns null when cpaRange missing", () => {
    expect(computePerSale({ cpaRange: null, aovCents: 8000, marginPercent: 60, resultValue: sale(8000) })).toBeNull();
  });

  /** No value means no return figure. The brief falls back to the target band. */
  it("returns null when nobody has said what a result is worth", () => {
    const unknown = { cents: null, basis: "lead", source: null };
    expect(computePerSale({ cpaRange: { low: 1, high: 2 }, aovCents: 5900, marginPercent: 60, resultValue: unknown })).toBeNull();
  });
});

describe("computePlanLevel (unit)", () => {
  it("multiplies daily × duration for total spend", () => {
    const out = computePlanLevel({ cpaRange: { low: 1000, high: 2000 }, perSale: null, dailyBudgetCents: 5000, durationDays: 14 });
    expect(out.total_spend_cents).toBe(70000);
  });

  it("returns null when daily missing", () => {
    expect(computePlanLevel({ cpaRange: { low: 1, high: 2 }, perSale: null, dailyBudgetCents: null, durationDays: 14 })).toBeNull();
  });
});

describe("percentile (unit)", () => {
  it("returns null on empty array", () => {
    expect(percentile([], 50)).toBeNull();
  });

  it("returns the element at the percentile index for sorted input", () => {
    const sorted = [10, 20, 30, 40];
    expect(percentile(sorted, 25)).toBe(17.5);
    expect(percentile(sorted, 50)).toBe(25);
    expect(percentile(sorted, 75)).toBe(32.5);
  });
});
