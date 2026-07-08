import { describe, it, expect } from "vitest";
import { buildHypothesis } from "../buildHypothesis";

// Path C contract (2026-05): buildHypothesis consumes PRE-RESOLVED bands
// (product cache / strategist overlay) and derives cpm/ctr/cvr from the bands
// array itself — the single source of truth. These fixtures mirror the real
// ExpectedBand shape that composePrefilled passes in: metric + point + tiered
// source, one entry per catalog metric.

function band(metric, point, { unit = "rate_pct", kind = "stage", source, confidence = "moderate", data_volume = {} } = {}) {
  return {
    kind,
    metric,
    display_name: metric,
    unit,
    low: point != null ? +(point * 0.8).toFixed(4) : null,
    high: point != null ? +(point * 1.2).toFixed(4) : null,
    point,
    source: source || { tier: "tier2_llm_research", tier_label: "Cited research", attribution_text: "2 cited sources", evidence_link: null },
    confidence,
    data_volume,
    requires: [],
  };
}

// cpm in USD; click/purchase in %. There is deliberately no `cpa` band: the
// band taxonomy (funnelTaxonomy.constants) has no cpa metric, so the resolver
// never produces one and addSyntheticPlanLevelBands would filter it out. The
// target CPA is derived from economics (aov × margin), not a benchmark band.
const BANDS = [
  band("cpm", 15, { unit: "cost_usd", kind: "delivery" }),
  band("click", 1.5),
  band("purchase", 2.0),
];

const BASE_INPUTS = {
  expectedBands: BANDS,
  aovCents: 7500,
  marginPercent: 50,
  dailyBudgetCents: 5000,
  durationDays: 14,
};

describe("buildHypothesis", () => {
  it("target_cpa_band point estimate equals computeTargetCpa output", () => {
    const h = buildHypothesis(BASE_INPUTS);
    // 7500 × 0.50 × (1 - 0.30) = 2625
    expect(h.target_cpa_band.point_estimate_cents).toBe(2625);
  });

  it("target_cpa_band has ±20% wireframe spread", () => {
    const h = buildHypothesis(BASE_INPUTS);
    expect(h.target_cpa_band.low_cents).toBe(Math.floor(2625 * 0.8));
    expect(h.target_cpa_band.high_cents).toBe(Math.ceil(2625 * 1.2));
  });

  // The band taxonomy has no cpa metric, so target_cpa_band never inherits a
  // benchmark source — provenance is tier3_unavailable while the point estimate
  // stays economics-derived. This documents the real, live contract.
  it("target_cpa_band source is tier3_unavailable, but the point estimate is still economics-derived", () => {
    const h = buildHypothesis(BASE_INPUTS);
    expect(h.target_cpa_band.source.tier).toBe("tier3_unavailable");
    expect(h.target_cpa_band.source.attribution_text).toBe("No cached CPA band for this product");
    expect(h.target_cpa_band.source.attribution_text).not.toContain("skeleton");
    expect(h.target_cpa_band.confidence).toBe("low");
    expect(h.target_cpa_band.point_estimate_cents).toBe(2625);
  });

  it("expected_bands passes the base bands through and appends per-plan synthetics", () => {
    const h = buildHypothesis(BASE_INPUTS);
    expect(Array.isArray(h.expected_bands)).toBe(true);
    // base bands + synthetics (impression count, margin_adjusted_roas)
    expect(h.expected_bands.length).toBeGreaterThan(BANDS.length);
  });

  it("profitability_verdict derives a numeric ROAS from the bands", () => {
    const h = buildHypothesis(BASE_INPUTS);
    expect(["strong", "tight", "weak"]).toContain(h.profitability_verdict.state);
    expect(typeof h.profitability_verdict.expected_roas).toBe("number");
  });

  it("expected_unit_economics has all 8 master Section 3 fields", () => {
    const h = buildHypothesis(BASE_INPUTS);
    expect(h.expected_unit_economics).toMatchObject({
      aov_cents: 7500,
      margin_percent: 50,
      gross_per_sale_cents: 3750,
      target_cpa_cents: 2625,
      expected_profit_per_sale_cents: 1125,
      ltv_cents: null,
      ltv_to_cac_ratio: null,
      cohort_data_available: false,
    });
  });

  it("missing margin produces zero CPA without crash", () => {
    const h = buildHypothesis({ aovCents: 5000, marginPercent: null });
    expect(h.target_cpa_band.point_estimate_cents).toBe(0);
    expect(h.profitability_verdict.state).toBe("weak");
  });

  // Forward-projecting Q4 seasonality (Phase G).
  it("November-launched plan produces lower projected ROAS than March-launched (same inputs)", () => {
    const march = buildHypothesis({ ...BASE_INPUTS, launchDate: "2026-03-01T00:00:00Z" });
    const november = buildHypothesis({ ...BASE_INPUTS, launchDate: "2026-11-01T00:00:00Z" });
    // Q4 CPMs run ~41% above annual average; same daily budget buys fewer
    // impressions and therefore less revenue, so projected ROAS drops.
    expect(november.profitability_verdict.expected_roas)
      .toBeLessThan(march.profitability_verdict.expected_roas);
  });

  it("seasonality_note surfaces for Q4 launches and is null for May", () => {
    const may = buildHypothesis({ ...BASE_INPUTS, launchDate: "2026-05-15T00:00:00Z" });
    const november = buildHypothesis({ ...BASE_INPUTS, launchDate: "2026-11-15T00:00:00Z" });
    expect(may.seasonality_note).toBeNull();
    expect(november.seasonality_note).toContain("above");
  });

  it("launch_date is persisted on hypothesis output", () => {
    const h = buildHypothesis({ ...BASE_INPUTS, launchDate: "2026-11-01T00:00:00Z" });
    expect(h.launch_date).toBe("2026-11-01T00:00:00Z");
  });
});
