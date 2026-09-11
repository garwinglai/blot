import { describe, it, expect, vi, beforeEach } from "vitest";

const relevanceMatcherMock = vi.fn();
const funnelEstimatorMock = vi.fn();
const funnelEstimatorGroundedMock = vi.fn();

vi.mock("../relevanceMatcher", () => ({
  relevanceMatcher: (...args) => relevanceMatcherMock(...args),
}));
vi.mock("../funnelEstimator", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    funnelEstimator: (...args) => funnelEstimatorMock(...args),
  };
});
vi.mock("../funnelEstimatorGrounded", () => ({
  funnelEstimatorGrounded: (...args) => funnelEstimatorGroundedMock(...args),
}));

import { computeBudgetRecommendation, __test__ } from "../computeBudgetRecommendation";

// ── Fixtures ──────────────────────────────────────────────────────────────

function buildDraft({ productId = "prod_42", forceUsePast = false } = {}) {
  return {
    user_inputs: {
      product_id_choice: productId,
      aov_override_cents: null,
      margin_override_pct: null,
      budget_intent: forceUsePast
        ? { force_use_past_data: true, period: null, amount_cents: null }
        : null,
      geo_intent: { countries: ["US"], regions: [] },
      // Default to cold prospecting sentinel so the new audience-confirmed
      // gate in computeBudgetRecommendation passes for tests that don't
      // explicitly exercise the gate.
      customer_list_choice: "cold_prospecting",
    },
    blot_decisions: {},
  };
}

function buildSnapshot({
  hasCalibrated = false,
  calibratedConfidence = "med",
  calibratedCpaCents = 1500,
  pastAdSets = [],
  benchmarks = null,
} = {}) {
  return {
    business: {
      industry: "Sports & Fitness",
      products: [{
        id: "prod_42",
        name: "Hydrogen Snowboard",
        product_type: "physical_product",
        price_cents: 60000,
        aov_cents: 75000,
        margin_pct: 30,
        landing_page_url: "https://shop.example.com/products/snowboard",
      }],
      economics: { ltv_cents: 95000, repeat_purchase_rate_pct: 25 },
    },
    meta: {
      ad_account_id: "act_1",
      pixel_id: "px_1",
      calibrated_metrics: hasCalibrated
        ? { cpa_blended_cents: calibratedCpaCents, confidence: calibratedConfidence }
        : null,
      past_ad_sets: pastAdSets,
      pixel_event_volumes_28d: { Purchase: 12 },
    },
    benchmarks,
  };
}

function buildPastAdset({
  id = "as_1",
  conversions = 80,
  cpm_cents = 1300,
  ctr_pct = 1.5,
  cvr_pct = 2.0,
  cost_per_event_cents = 4500,
  spend_cents = 100000,
  startDaysAgo = 30,
} = {}) {
  return {
    ad_set_id: id,
    campaign_id: "c_1",
    dates_active: {
      start: new Date(Date.now() - startDaysAgo * 86400000).toISOString(),
      end: null,
      days_active: startDaysAgo,
    },
    audience_definition: { type: "unknown", custom_audience_ids: [], geo: { countries: ["US"], regions: [], cities: [], radius_miles: null }, age_range: { min: 18, max: 65 } },
    optimization_event: "PURCHASE",
    daily_budget_cents: 5000,
    top_ad: { landing_url: "https://shop.example.com/products/snowboard", headline: "x", body_snippet: "y" },
    performance: {
      spend_cents, impressions: 100000, link_clicks: 1500,
      conversions, cpm_cents, ctr_pct, cvr_pct, cost_per_event_cents,
      learning_phase_exited: true,
    },
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("computeBudgetRecommendation — cascade", () => {
  beforeEach(() => {
    relevanceMatcherMock.mockReset();
    funnelEstimatorMock.mockReset();
    funnelEstimatorGroundedMock.mockReset();
    // Default: grounded estimator declines (most tests don't reach Layer 4)
    funnelEstimatorGroundedMock.mockResolvedValue({ declined: true, decline_reason: "test default decline" });
  });

  it("returns null when AOV or margin missing (no chosen product)", async () => {
    const draft = { user_inputs: { product_id_choice: null }, blot_decisions: {} };
    const snap = buildSnapshot();
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r).toBeNull();
  });

  it("Calibrated past data NO LONGER fires as cascade source — only ad-set level matters now", async () => {
    // calibrated_metrics still loads (for soft warnings + frontload gates) but
    // is no longer a projection source. Layer 1 is now AI Call A at ad-set
    // granularity. When no past ad sets exist, cascade goes straight to Call B.
    const draft = buildDraft();
    const snap = buildSnapshot({
      hasCalibrated: true,
      calibratedCpaCents: 1500,
      pastAdSets: [],
    });
    funnelEstimatorMock.mockResolvedValueOnce({
      declined: false,
      cpm_cents: { low: 800, mid: 1200, high: 1600, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      ctr_pct: { low: 1.0, mid: 1.4, high: 1.8, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      cvr_pct: { low: 0.5, mid: 1.0, high: 1.5, confidence: "low", sources: [{ name: "S", year: 2025 }] },
      reasoning: "x", caveats: [],
    });
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.projected_source).toBe("funnel_estimator_sourced");
    expect(r.projected_source).not.toBe("calibrated_past_campaigns");
  });

  it("Layer 2: relevance match used when stat-power passed and full-funnel match exists", async () => {
    const draft = buildDraft();
    const adset = buildPastAdset({
      id: "as_1", conversions: 80, cpm_cents: 1500, ctr_pct: 1.5, cvr_pct: 2.0, cost_per_event_cents: 4500,
    });
    const snap = buildSnapshot({ pastAdSets: [adset] });

    relevanceMatcherMock.mockResolvedValueOnce({
      match_quality: "strong",
      matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.9, role: "cpm_ctr_cvr", reason: "perfect" }],
      excluded_ad_sets: [],
      total_matched_events: 80,
      caveats: [],
      qualifying_events: 80,
      stat_power_passed: true,
    });

    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.projected_source).toBe("relevance_matched_funnel");
    expect(r.projected_cpa_cents).toBeGreaterThan(0);
    expect(r.relevance_match).not.toBeNull();
    expect(funnelEstimatorMock).not.toHaveBeenCalled();
  });

  it("Layer 2: tier=excluded falls through to Call B", async () => {
    const draft = buildDraft();
    const adset = buildPastAdset({ conversions: 30 }); // below 50 threshold
    const snap = buildSnapshot({ pastAdSets: [adset] });

    relevanceMatcherMock.mockResolvedValueOnce({
      match_quality: "partial",
      matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.6, role: "cpm_ctr_cvr", reason: "ok" }],
      excluded_ad_sets: [],
      total_matched_events: 30,
      caveats: ["Sample thin"],
      qualifying_events: 30,
      freshest_recency_days: 200,  // stale → tier=excluded with 30 events
      tier: "excluded",
      stat_power_passed: false,
    });
    funnelEstimatorMock.mockResolvedValueOnce({
      declined: false,
      cpm_cents: { low: 800, mid: 1200, high: 1600, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      ctr_pct: { low: 1.0, mid: 1.4, high: 1.8, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      cvr_pct: { low: 0.5, mid: 1.0, high: 1.5, confidence: "low", sources: [{ name: "S", year: 2025 }] },
      reasoning: "x", caveats: [],
    });
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.projected_source).toBe("funnel_estimator_sourced");
    expect(r.funnel_estimate).not.toBeNull();
  });

  it("force_use_past_data: relevance match used despite tier=excluded", async () => {
    const draft = buildDraft({ forceUsePast: true });
    const adset = buildPastAdset({ conversions: 30 });
    const snap = buildSnapshot({ pastAdSets: [adset] });

    relevanceMatcherMock.mockResolvedValueOnce({
      match_quality: "weak",
      matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.6, role: "cpm_ctr_cvr", reason: "ok" }],
      excluded_ad_sets: [],
      total_matched_events: 30,
      caveats: [],
      qualifying_events: 30,
      freshest_recency_days: 300,
      tier: "excluded",
      stat_power_passed: false,
    });

    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.projected_source).toBe("relevance_matched_funnel");
    expect(funnelEstimatorMock).not.toHaveBeenCalled();
  });

  it("Layer 3: Call B used when relevance matcher returns no match_quality", async () => {
    const draft = buildDraft();
    const snap = buildSnapshot({ pastAdSets: [] }); // no past data

    funnelEstimatorMock.mockResolvedValueOnce({
      declined: false,
      cpm_cents: { low: 800, mid: 1200, high: 1600, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      ctr_pct: { low: 1.0, mid: 1.4, high: 1.8, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      cvr_pct: { low: 0.5, mid: 1.0, high: 1.5, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      reasoning: "x", caveats: [],
    });

    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.projected_source).toBe("funnel_estimator_sourced");
    expect(r.projected_cpa_range_cents).toEqual(expect.objectContaining({ low: expect.any(Number), mid: expect.any(Number), high: expect.any(Number) }));
    expect(relevanceMatcherMock).not.toHaveBeenCalled();
  });

  it("Layer 4: grounded estimator (Tavily + AI synthesis) fires when Call B pure-recall declines", async () => {
    const draft = buildDraft();
    const snap = buildSnapshot({
      pastAdSets: [],
      // Playbook benchmarks present but no longer in cascade — grounded
      // estimator owns Layer 4 now.
      benchmarks: { cpmCents: 1300, ctrPct: 1.5, cvrPct: 2.0, cpaCents: 5000, layer: "L6", confidence: "moderate" },
    });

    funnelEstimatorMock.mockResolvedValueOnce({ declined: true, decline_reason: "no 2025 sources in training" });
    funnelEstimatorGroundedMock.mockResolvedValueOnce({
      declined: false,
      cpm_cents: { low: 800, mid: 1200, high: 1800, confidence: "moderate", sources: [{ name: "WordStream", year: 2025 }] },
      ctr_pct: { low: 1.0, mid: 1.4, high: 1.8, confidence: "moderate", sources: [{ name: "Triple Whale", year: 2025 }] },
      cvr_pct: { low: 0.5, mid: 1.0, high: 1.5, confidence: "moderate", sources: [{ name: "Shopify", year: 2025 }] },
      reasoning: "synthesized from fetched URLs", caveats: [],
      fetched_url_count: 3,
      fetched_urls: ["https://wordstream.com/blog/x", "https://triplewhale.com/y", "https://shopify.com/z"],
    });

    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.projected_source).toBe("funnel_estimator_grounded");
    expect(r.projected_cpa_range_cents).toEqual(expect.objectContaining({ low: expect.any(Number), high: expect.any(Number) }));
    expect(funnelEstimatorGroundedMock).toHaveBeenCalledOnce();
  });

  it("Playbook benchmarks NO LONGER fire (deprecated layer) — verdict no_projection when all AI calls decline", async () => {
    const draft = buildDraft();
    const snap = buildSnapshot({
      pastAdSets: [],
      // Playbook data is present but should be ignored.
      benchmarks: { cpmCents: 1300, ctrPct: 1.5, cvrPct: 2.0, cpaCents: 5000, layer: "L6", confidence: "moderate" },
    });

    funnelEstimatorMock.mockResolvedValueOnce({ declined: true });
    funnelEstimatorGroundedMock.mockResolvedValueOnce({ declined: true, decline_reason: "no Tavily sources" });

    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.verdict).toBe("no_projection");
    expect(r.projected_source).toBeNull();
  });

  it("Verdict 'no_projection' when all 4 layers fail", async () => {
    const draft = buildDraft();
    const snap = buildSnapshot({ pastAdSets: [], benchmarks: null });
    funnelEstimatorMock.mockResolvedValueOnce({ declined: true });
    funnelEstimatorGroundedMock.mockResolvedValueOnce({ declined: true });

    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.verdict).toBe("no_projection");
    expect(r.projected_cpa_cents).toBeNull();
    expect(r.recommended_daily_cents).toBeNull();
  });

  it("Verdict 'missing' when projection ok but no stated budget", async () => {
    const draft = buildDraft();
    const snap = buildSnapshot({ pastAdSets: [] });
    funnelEstimatorMock.mockResolvedValueOnce({
      declined: false,
      cpm_cents: { low: 800, mid: 1200, high: 1600, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      ctr_pct: { low: 1.0, mid: 1.4, high: 1.8, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      cvr_pct: { low: 0.5, mid: 1.0, high: 1.5, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      reasoning: "x", caveats: [],
    });
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.verdict).toBe("missing");
    expect(r.recommended_daily_cents).toBeGreaterThan(0);
    expect(r.stated_daily_cents).toBeNull();
  });

  // Helper: mock Call B to return a projection that backs into a target CPA.
  // projectCpaFromFunnel: cpa = cpm_cents / ((ctr/100) × (cvr/100) × 1000)
  // With ctr=1%, cvr=1% → cpa = cpm × 10 → cpm = cpa ÷ 10
  function mockCallBForCpa(targetCpaCents) {
    const cpmHigh = Math.round(targetCpaCents / 10);
    funnelEstimatorMock.mockResolvedValueOnce({
      declined: false,
      cpm_cents: { low: Math.round(cpmHigh * 0.5), mid: Math.round(cpmHigh * 0.7), high: cpmHigh, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      ctr_pct: { low: 1.0, mid: 1.0, high: 1.0, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      cvr_pct: { low: 1.0, mid: 1.0, high: 1.0, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      reasoning: "test", caveats: [],
    });
  }

  it("Verdict 'right' when stated within 70-150% of recommended", async () => {
    // CPA $15 × 50 / 7 ≈ $107/day. Stated $110 = 1.03× recommended → right.
    const draft = buildDraft();
    draft.user_inputs.budget_intent = { period: "daily", amount_cents: 11000 };
    const snap = buildSnapshot({ pastAdSets: [] });
    mockCallBForCpa(1500);
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.verdict).toBe("right");
    expect(r.variance_ratio).toBeGreaterThan(0.7);
    expect(r.variance_ratio).toBeLessThan(1.5);
  });

  it("Verdict 'too_low' when stated < 70% of recommended", async () => {
    const draft = buildDraft();
    draft.user_inputs.budget_intent = { period: "daily", amount_cents: 3000 };
    const snap = buildSnapshot({ pastAdSets: [] });
    mockCallBForCpa(1500);
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.verdict).toBe("too_low");
  });

  it("Profitability check: false when midpoint projected CPA exceeds break-even", async () => {
    // break_even = UNIT PRICE $600 × 30% margin = $180 CPA (the fixture's
    // aov_cents $750 is the shopify_basket proxy and is NOT used for break-even).
    // mockCallBForCpa(40000) → midpoint CPA ≈ $280, above break-even → not
    // profitable. Verdict is judged on the MIDPOINT (expected) CPA.
    const draft = buildDraft();
    const snap = buildSnapshot({ pastAdSets: [] });
    mockCallBForCpa(40000);
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.profitable).toBe(false);
    expect(r.break_even_cpa_cents).toBe(18000);
  });

  it("Recommended daily = MIDPOINT projected_cpa × 50 / 7, rounded up to nearest $5", async () => {
    const draft = buildDraft();
    const snap = buildSnapshot({ pastAdSets: [] });
    mockCallBForCpa(2000);
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    // Sizing is on the MIDPOINT of the CPA range now, not the conservative
    // high end. projected_cpa_cents IS the midpoint; recommended_daily derives
    // from it and rounds up to a clean $5 the user can type back.
    const midCpa = r.projected_cpa_range_cents.mid;
    expect(r.projected_cpa_cents).toBe(midCpa);
    const raw = Math.ceil(midCpa * 50 / 7);
    expect(r.recommended_daily_cents).toBe(Math.ceil(raw / 500) * 500);
  });

  it("projected_cpa_cents equals the range MIDPOINT, not the high end", async () => {
    const draft = buildDraft();
    const snap = buildSnapshot({ pastAdSets: [] });
    // ctr=cvr=1% → cpa = cpm × 10, so low/mid/high CPA = 8000/12000/16000.
    funnelEstimatorMock.mockResolvedValueOnce({
      declined: false,
      cpm_cents: { low: 800, mid: 1200, high: 1600, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      ctr_pct: { low: 1.0, mid: 1.0, high: 1.0, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      cvr_pct: { low: 1.0, mid: 1.0, high: 1.0, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      reasoning: "x", caveats: [],
    });
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.projected_cpa_range_cents).toEqual({ low: 8000, mid: 12000, high: 16000 });
    expect(r.projected_cpa_cents).toBe(12000);
    expect(r.projected_cpa_cents).toBeLessThan(r.projected_cpa_range_cents.high);
  });
});

describe("computeBudgetRecommendation — geo/audience default into the projection (conversational restructure)", () => {
  // After the restructure, the projection gate is product economics ONLY. Geo
  // and audience are non-blocking: buildCampaignIntent defaults them (US-national,
  // cold prospecting) so Blot can always offer a recommendation without first
  // marching the user through geo/audience cards.
  beforeEach(() => {
    relevanceMatcherMock.mockReset();
    funnelEstimatorMock.mockReset();
    funnelEstimatorGroundedMock.mockReset();
    funnelEstimatorGroundedMock.mockResolvedValue({
      declined: true, decline_reason: "no data", cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: "", caveats: [], cache_key: null, source: "ai",
    });
  });

  it("STILL fires AI calls when geo_intent is null (defaults to US-national)", async () => {
    const draft = buildDraft();
    draft.user_inputs.geo_intent = null;
    const snap = buildSnapshot({ pastAdSets: [buildPastAdset()] });
    relevanceMatcherMock.mockResolvedValueOnce({
      match_quality: "strong",
      matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.8, role: "cpm_ctr_cvr", reason: "match" }],
      excluded_ad_sets: [], total_matched_events: 80, caveats: [],
      qualifying_events: 80, freshest_recency_days: 30, tier: "moderate", stat_power_passed: true,
    });
    await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(relevanceMatcherMock).toHaveBeenCalledOnce();
  });

  it("STILL fires AI calls when customer_list_choice is null (defaults to cold prospecting)", async () => {
    const draft = buildDraft();
    draft.user_inputs.customer_list_choice = null;
    const snap = buildSnapshot({ pastAdSets: [buildPastAdset()] });
    relevanceMatcherMock.mockResolvedValueOnce({
      match_quality: "strong",
      matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.8, role: "cpm_ctr_cvr", reason: "match" }],
      excluded_ad_sets: [], total_matched_events: 80, caveats: [],
      qualifying_events: 80, freshest_recency_days: 30, tier: "moderate", stat_power_passed: true,
    });
    await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(relevanceMatcherMock).toHaveBeenCalledOnce();
  });

  it("DOES fire AI calls when customer_list_choice='cold_prospecting' sentinel is set", async () => {
    const draft = buildDraft();
    // sentinel already set by buildDraft default
    expect(draft.user_inputs.customer_list_choice).toBe("cold_prospecting");
    const snap = buildSnapshot({ pastAdSets: [buildPastAdset()] });
    relevanceMatcherMock.mockResolvedValueOnce({
      match_quality: "strong",
      matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.8, role: "cpm_ctr_cvr", reason: "match" }],
      excluded_ad_sets: [], total_matched_events: 80, caveats: [],
      qualifying_events: 80, freshest_recency_days: 30, tier: "moderate", stat_power_passed: true,
    });
    await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(relevanceMatcherMock).toHaveBeenCalledOnce();
  });

  it("DOES fire AI calls when customer_list_choice is a real audience id", async () => {
    const draft = buildDraft();
    draft.user_inputs.customer_list_choice = "audience_xyz";
    const snap = buildSnapshot({ pastAdSets: [buildPastAdset()] });
    relevanceMatcherMock.mockResolvedValueOnce({
      match_quality: "strong",
      matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.8, role: "cpm_ctr_cvr", reason: "match" }],
      excluded_ad_sets: [], total_matched_events: 80, caveats: [],
      qualifying_events: 80, freshest_recency_days: 30, tier: "moderate", stat_power_passed: true,
    });
    await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(relevanceMatcherMock).toHaveBeenCalledOnce();
  });
});

describe("computeBudgetRecommendation — Strong/Moderate tier widening (Commit 3)", () => {
  beforeEach(() => {
    relevanceMatcherMock.mockReset();
    funnelEstimatorMock.mockReset();
    funnelEstimatorGroundedMock.mockReset();
    funnelEstimatorGroundedMock.mockResolvedValue({
      declined: true, decline_reason: "no data", cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: "", caveats: [], cache_key: null, source: "ai",
    });
  });

  it("Strong tier: high end is observed worst CPA (no widening)", async () => {
    const draft = buildDraft();
    const adset = buildPastAdset({ id: "as_1", conversions: 120, cost_per_event_cents: 4000 });
    const snap = buildSnapshot({ pastAdSets: [adset] });
    relevanceMatcherMock.mockResolvedValueOnce({
      match_quality: "strong",
      matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.8, role: "cpm_ctr_cvr", reason: "match" }],
      excluded_ad_sets: [], total_matched_events: 120, caveats: [],
      qualifying_events: 120, freshest_recency_days: 0, tier: "strong", stat_power_passed: true,
    });
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.projected_source).toBe("relevance_matched_funnel");
    // Single matched ad set: high == low == cpa = 4000. No widening for strong.
    expect(r.projected_cpa_range_cents.high).toBe(4000);
  });

  it("Moderate tier: high end is widened +25%", async () => {
    const draft = buildDraft();
    const adset = buildPastAdset({ id: "as_1", conversions: 60, cost_per_event_cents: 4000 });
    const snap = buildSnapshot({ pastAdSets: [adset] });
    relevanceMatcherMock.mockResolvedValueOnce({
      match_quality: "partial",
      matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.8, role: "cpm_ctr_cvr", reason: "match" }],
      excluded_ad_sets: [], total_matched_events: 60, caveats: [],
      qualifying_events: 60, freshest_recency_days: 60, tier: "moderate", stat_power_passed: true,
    });
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.projected_source).toBe("relevance_matched_funnel");
    // 4000 × 1.25 = 5000.
    expect(r.projected_cpa_range_cents.high).toBe(5000);
  });
});

describe("computeBudgetRecommendation — Partial projection (Commit 8)", () => {
  beforeEach(() => {
    relevanceMatcherMock.mockReset();
    funnelEstimatorMock.mockReset();
    funnelEstimatorGroundedMock.mockReset();
    funnelEstimatorGroundedMock.mockResolvedValue({
      declined: true, decline_reason: "no data", cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: "", caveats: [], cache_key: null, source: "ai",
    });
  });

  it("fires Partial path when only cpm_ctr_only matches exist", async () => {
    const draft = buildDraft();
    // Past ad set with cpm/ctr but used as cpm_ctr_only (e.g., learning phase or different product)
    const adset = buildPastAdset({
      id: "as_1", conversions: 30, cpm_cents: 1500, ctr_pct: 1.8, cvr_pct: null,
      cost_per_event_cents: null, spend_cents: 50000,
    });
    const snap = buildSnapshot({ pastAdSets: [adset] });
    relevanceMatcherMock.mockResolvedValueOnce({
      match_quality: "partial",
      matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.7, role: "cpm_ctr_only", reason: "learning phase" }],
      excluded_ad_sets: [], total_matched_events: 30, caveats: [],
      qualifying_events: 30, freshest_recency_days: 14, tier: "moderate", stat_power_passed: true,
    });
    // Industry CVR via partial-mode call
    funnelEstimatorMock.mockResolvedValueOnce({
      declined: false,
      cpm_cents: null, ctr_pct: null,
      cvr_pct: { low: 1.0, mid: 1.5, high: 2.0, confidence: "moderate", sources: [{ name: "WS", year: 2025 }] },
      reasoning: "industry CVR for this product type", caveats: [],
      cache_key: "partial_key", source: "ai",
    });
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    expect(r.projected_source).toBe("relevance_matched_partial");
    expect(r.projected_confidence).toBe("moderate"); // capped
    expect(r.projected_cpa_cents).toBeGreaterThan(0);
  });

  it("falls through to Call B when Partial returns null (no cpm_ctr_only matches)", async () => {
    const draft = buildDraft();
    const adset = buildPastAdset({ id: "as_1", conversions: 30 });
    const snap = buildSnapshot({ pastAdSets: [adset] });
    relevanceMatcherMock.mockResolvedValueOnce({
      match_quality: "weak",
      matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.7, role: "cpm_only", reason: "different audience" }],
      excluded_ad_sets: [], total_matched_events: 30, caveats: [],
      qualifying_events: 30, freshest_recency_days: 14, tier: "moderate", stat_power_passed: true,
    });
    funnelEstimatorMock.mockResolvedValueOnce({
      declined: false,
      cpm_cents: { low: 800, mid: 1200, high: 1600, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      ctr_pct: { low: 1.0, mid: 1.4, high: 1.8, confidence: "moderate", sources: [{ name: "S", year: 2025 }] },
      cvr_pct: { low: 0.5, mid: 1.0, high: 1.5, confidence: "low", sources: [{ name: "S", year: 2025 }] },
      reasoning: "x", caveats: [],
    });
    const r = await computeBudgetRecommendation({ workingDraft: draft, contextSnapshot: snap });
    // No cpm_ctr_only matches → Partial returns null → Call B fires.
    expect(r.projected_source).toBe("funnel_estimator_sourced");
  });
});

/**
 * ## The optimization event is Blot's call, not a constant
 *
 * ⚠️ THIS LINE READ `const plannedOptEvent = "PURCHASE";` FOR THE LIFE OF THE FILE.
 * The comment beside it said "Optimization event for SALES is PURCHASE in v5" — true,
 * and the line ran for all five objectives. So a LEADS plan told relevanceMatcher it
 * was optimizing for purchases: the pre-filter compared the owner's lead history
 * against a purchase funnel, and the clean-segment fast path required an
 * optimization_event those ad sets could never have.
 */
describe("buildCampaignIntent — no hardcoded optimization event", () => {
  const { buildCampaignIntent } = __test__;
  const build = (objectiveChoice, blotDecisions = {}) => buildCampaignIntent({
    workingDraft: {
      user_inputs: { objective_choice: objectiveChoice },
      blot_decisions: blotDecisions,
    },
    contextSnapshot: { business: { industry: "Sports & Fitness" } },
    aov: { value: 7500 },
    margin: { value: 30 },
  });

  it("asks for a lead on a leads plan and a purchase on a sales plan", () => {
    expect(build("OUTCOME_LEADS").planned_optimization_event).toBe("LEAD");
    expect(build("OUTCOME_SALES").planned_optimization_event).toBe("PURCHASE");
  });

  it("covers the upper-funnel objectives it used to mislabel as purchases", () => {
    expect(build("OUTCOME_TRAFFIC").planned_optimization_event).toBe("LINK_CLICK");
    expect(build("OUTCOME_AWARENESS").planned_optimization_event).toBe("REACH");
    expect(build("OUTCOME_ENGAGEMENT").planned_optimization_event).toBe("POST_ENGAGEMENT");
  });

  it("honours an event the strategist deliberately chose", () => {
    expect(build("OUTCOME_LEADS", { optimization_event: "COMPLETE_REGISTRATION" })
      .planned_optimization_event).toBe("COMPLETE_REGISTRATION");
  });

  /**
   * ⚠️ Flip a Sales plan to Leads and `optimization_event` can still read PURCHASE.
   * Trusting it blindly would price a leads campaign off purchase history.
   */
  it("drops a leftover event from a different objective", () => {
    expect(build("OUTCOME_LEADS", { optimization_event: "PURCHASE" })
      .planned_optimization_event).toBe("LEAD");
  });

  it("accepts Blot short form as well as Meta form", () => {
    expect(build("LEADS").planned_optimization_event).toBe("LEAD");
  });
});
