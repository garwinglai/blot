import { describe, it, expect } from "vitest";
import { buildHypothesis } from "../buildHypothesis";

const BASE_INPUTS = {
  aovCents: 7500,
  marginPercent: 50,
  cpmCents: 1500,
  ctrPct: 1.5,
  cvrPct: 2.0,
  dailyBudgetCents: 5000,
  durationDays: 14,
  resolvedBenchmarks: { source: "industry_objective", confidence: "moderate", ctrPct: 1.5, cvrPct: 2.0 },
  industry: "Fashion & Apparel",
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

  it("target_cpa_band carries structured source attribution", () => {
    const h = buildHypothesis(BASE_INPUTS);
    expect(h.target_cpa_band.source).toMatchObject({
      layer: "L5",
      layer_name: "industry_objective_curated",
      attribution_text: expect.any(String),
    });
    expect(h.target_cpa_band.source).toHaveProperty("evidence_link");
  });

  it("expected_funnel_bands is an array (delegated to buildExpectedFunnelBands)", () => {
    const h = buildHypothesis(BASE_INPUTS);
    expect(Array.isArray(h.expected_funnel_bands)).toBe(true);
    expect(h.expected_funnel_bands.length).toBeGreaterThan(0);
  });

  it("profitability_verdict propagates state from computeProfitabilityCheck", () => {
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

  it("bet starts as empty string (LLM merges in caller)", () => {
    const h = buildHypothesis(BASE_INPUTS);
    expect(h.bet).toBe("");
  });

  it("missing margin produces zero CPA without crash", () => {
    const h = buildHypothesis({ aovCents: 5000, marginPercent: null });
    expect(h.target_cpa_band.point_estimate_cents).toBe(0);
    expect(h.profitability_verdict.state).toBe("weak");
  });

  // Phase E follow-up — attribution_text must NOT contain the Phase B
  // skeleton placeholder; it should pass through the resolver's real
  // attribution text or fall back to a deterministic layer label.
  it("target_cpa_band attribution_text uses resolver's real text when provided", () => {
    const h = buildHypothesis({
      ...BASE_INPUTS,
      resolvedBenchmarks: {
        source: "industry_objective", confidence: "moderate",
        ctrPct: 1.5, cvrPct: 2.0,
        attributionText: "Based on industry-objective data (Fashion · SALES)",
        evidenceLink: "https://example/evidence",
        dataVolume: { campaigns: null, events: null },
      },
    });
    expect(h.target_cpa_band.source.attribution_text).toBe("Based on industry-objective data (Fashion · SALES)");
    expect(h.target_cpa_band.source.attribution_text).not.toContain("skeleton");
    expect(h.target_cpa_band.source.evidence_link).toBe("https://example/evidence");
    expect(h.target_cpa_band.data_volume).toEqual({ campaigns: null, events: null });
  });

  it("target_cpa_band attribution_text falls back to layer label when resolver omits it", () => {
    const h = buildHypothesis({
      ...BASE_INPUTS,
      resolvedBenchmarks: { source: "industry_objective", confidence: "moderate", ctrPct: 1.5, cvrPct: 2.0 },
    });
    // Falls back to deterministic "Based on <layer_name>" — never "Phase B skeleton"
    expect(h.target_cpa_band.source.attribution_text).not.toContain("skeleton");
    expect(h.target_cpa_band.source.attribution_text).toContain("industry_objective_curated");
  });

  // Forward-projecting Q4 seasonality (Phase G).
  it("November-launched plan produces lower projected ROAS than March-launched (same inputs)", () => {
    const march = buildHypothesis({
      ...BASE_INPUTS,
      launchDate: "2026-03-01T00:00:00Z",
    });
    const november = buildHypothesis({
      ...BASE_INPUTS,
      launchDate: "2026-11-01T00:00:00Z",
    });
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
