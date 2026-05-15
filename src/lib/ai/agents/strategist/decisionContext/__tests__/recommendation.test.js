import { describe, it, expect } from "vitest";
import { buildRecommendation } from "../recommendation";

function makeState({
  audienceChoice = null,
  audienceMatch = null,
  audienceApproximate = false,
  audienceState = null,            // explicit; null when audienceChoice is null
  hasCatalog = false,
  budgetCents = 5000,
  pixelEvents = { Purchase: 0, InitiateCheckout: 12, AddToCart: 50, ViewContent: 200 },
} = {}) {
  // When caller passes audienceChoice but no explicit list_state, default to
  // "ready" so the recommendation logic exercises the post-pick branch.
  const listState = audienceState
    ?? (audienceChoice && audienceChoice !== "cold_prospecting" ? "ready" : null);
  return {
    budget_intent: { stated_daily_cents: budgetCents, period: "daily" },
    product: { aov_cents: 9000, margin_pct: 20, break_even_cpa_cents: 1800, target_cpa_cents: 1260 },
    pixel: { events_28d: pixelEvents },
    audience: { customer_list_choice: audienceChoice, list_state: listState, meta_match_count: audienceMatch, is_approximate: audienceApproximate },
    catalog: { has_catalog: hasCatalog, catalog_id: hasCatalog ? "cat_1" : null },
  };
}

function makeFeasibility({
  purchaseCount = 0, purchaseFloor = 9000, purchaseVol = 0,
  icCount = 1, icFloor = 4500, icVol = 12,
  asc = false, retention = false, lookalike = false, exclusion = false,
  source = "layer_1_past_meta_ad_sets",
  costPerEvent = 1260,
} = {}) {
  return {
    sustainable_ad_set_counts: {
      PURCHASE: { count: purchaseCount, min_daily_cents: purchaseFloor, pixel_event_volume_28d: purchaseVol, pixel_volume_sufficient: purchaseVol >= 10, cost_per_event_used_cents: costPerEvent, cost_per_event_source: source, cost_per_event_confidence: "moderate", cost_per_event_range: [costPerEvent * 0.7, costPerEvent * 1.3] },
      INITIATE_CHECKOUT: { count: icCount, min_daily_cents: icFloor, pixel_event_volume_28d: icVol, pixel_volume_sufficient: icVol >= 10, cost_per_event_used_cents: Math.round(costPerEvent * 0.55), cost_per_event_source: source, cost_per_event_confidence: "low", cost_per_event_range: null },
      ADD_TO_CART: { count: 0, min_daily_cents: null, pixel_event_volume_28d: 50, pixel_volume_sufficient: true },
      VIEW_CONTENT: { count: 0, min_daily_cents: null, pixel_event_volume_28d: 200, pixel_volume_sufficient: true },
    },
    asc_available: asc,
    retention_ad_set_viable: retention,
    lookalike_seedable: lookalike,
    exclusion_useable: exclusion,
  };
}

describe("buildRecommendation — primary_path", () => {
  it("picks PURCHASE optimization when budget supports + pixel volume sufficient", () => {
    const r = buildRecommendation({
      currentState: makeState({ pixelEvents: { Purchase: 50, InitiateCheckout: 100, AddToCart: 200, ViewContent: 500 }, budgetCents: 9000 }),
      feasibility: makeFeasibility({ purchaseCount: 1, purchaseVol: 50, icVol: 100 }),
    });
    expect(r.primary_path.optimization_event).toBe("PURCHASE");
    expect(r.primary_path.ad_set_count).toBe(1);
    expect(r.primary_path.delivery_type).toBe("MANUAL_CBO_ADVANTAGE_AUDIENCE");
  });

  it("falls down to INITIATE_CHECKOUT when PURCHASE budget insufficient", () => {
    const r = buildRecommendation({
      currentState: makeState({ budgetCents: 5000 }),
      feasibility: makeFeasibility({ purchaseCount: 0, icCount: 1 }),
    });
    expect(r.primary_path.optimization_event).toBe("INITIATE_CHECKOUT");
  });

  it("picks ADVANTAGE_PLUS_SHOPPING when catalog available", () => {
    const r = buildRecommendation({
      currentState: makeState({ hasCatalog: true, pixelEvents: { Purchase: 50, InitiateCheckout: 100, AddToCart: 200, ViewContent: 500 }, budgetCents: 9000 }),
      feasibility: makeFeasibility({ purchaseCount: 1, purchaseVol: 50, asc: true }),
    });
    expect(r.primary_path.delivery_type).toBe("ADVANTAGE_PLUS_SHOPPING");
  });

  it("falls through to PURCHASE with adSetCount=1 when no event has sufficient budget", () => {
    // Previously returned no_viable_path. Behavior changed (2026-05-13):
    // Blot's bar is "outperform agencies", and agencies launch test flights
    // with thin pixel signal. When no event has count>=1, we still generate
    // a plan with PURCHASE optimization; the recommendations card surfaces
    // the budget/pixel constraint as INFO so the user sees the risk.
    const r = buildRecommendation({
      currentState: makeState({ budgetCents: 1000 }),
      feasibility: makeFeasibility({ purchaseCount: 0, icCount: 0 }),
    });
    expect(r.primary_path.campaign_structure).toBe("single_ad_set_advantage_plus_audience");
    expect(r.primary_path.ad_set_count).toBe(1);
    expect(r.primary_path.optimization_event).toBe("PURCHASE");
  });

  it("computes profitable_at_target when projected_cpa <= break_even", () => {
    const r = buildRecommendation({
      currentState: makeState({ pixelEvents: { Purchase: 50 }, budgetCents: 9000 }),
      feasibility: makeFeasibility({ purchaseCount: 1, purchaseVol: 50, costPerEvent: 1500 }),
    });
    // break_even = 1800; projected = 1500 → profitable
    expect(r.primary_path.profitable_at_target).toBe(true);
  });

  it("flags unprofitable when projected_cpa > break_even", () => {
    const r = buildRecommendation({
      currentState: makeState({ pixelEvents: { Purchase: 50 }, budgetCents: 9000 }),
      feasibility: makeFeasibility({ purchaseCount: 1, purchaseVol: 50, costPerEvent: 2500 }),
    });
    // break_even = 1800; projected = 2500 → unprofitable
    expect(r.primary_path.profitable_at_target).toBe(false);
  });
});

describe("buildRecommendation — upgrade_paths", () => {
  it("surfaces budget-bump upgrade when primary fell back from PURCHASE due to budget", () => {
    const r = buildRecommendation({
      currentState: makeState({
        budgetCents: 5000,
        pixelEvents: { Purchase: 25, InitiateCheckout: 50, AddToCart: 100, ViewContent: 200 },
      }),
      feasibility: makeFeasibility({ purchaseCount: 0, purchaseFloor: 9000, purchaseVol: 25, icCount: 1, icVol: 50 }),
    });
    const budgetUpgrade = r.upgrade_paths.find((p) => p.change.startsWith("Increase daily budget"));
    expect(budgetUpgrade).toBeDefined();
    expect(budgetUpgrade.unlocks).toMatch(/PURCHASE/);
  });

  it("does NOT surface budget-bump when PURCHASE pixel volume is too low", () => {
    const r = buildRecommendation({
      currentState: makeState({
        budgetCents: 5000,
        pixelEvents: { Purchase: 2, InitiateCheckout: 50 },
      }),
      feasibility: makeFeasibility({ purchaseCount: 0, purchaseVol: 2, icCount: 1, icVol: 50 }),
    });
    const budgetUpgrade = r.upgrade_paths.find((p) => p.change.startsWith("Increase daily budget"));
    expect(budgetUpgrade).toBeUndefined();
  });

  it("surfaces catalog upgrade when ASC unavailable", () => {
    const r = buildRecommendation({
      currentState: makeState({ hasCatalog: false }),
      feasibility: makeFeasibility({ asc: false, icCount: 1 }),
    });
    const catalogUpgrade = r.upgrade_paths.find((p) => p.change.includes("catalog"));
    expect(catalogUpgrade).toBeDefined();
    expect(catalogUpgrade.cta).toBe("request_catalog_intake_card");
  });

  it("does NOT surface catalog upgrade when ASC already available", () => {
    const r = buildRecommendation({
      currentState: makeState({ hasCatalog: true }),
      feasibility: makeFeasibility({ asc: true, icCount: 1 }),
    });
    const catalogUpgrade = r.upgrade_paths.find((p) => p.change.includes("catalog"));
    expect(catalogUpgrade).toBeUndefined();
  });

  it("surfaces customer-list upload when user picked cold_prospecting", () => {
    const r = buildRecommendation({
      currentState: makeState({ audienceChoice: "cold_prospecting" }),
      feasibility: makeFeasibility({ icCount: 1 }),
    });
    const audienceUpgrade = r.upgrade_paths.find((p) => p.change === "Upload a customer list");
    expect(audienceUpgrade).toBeDefined();
  });

  it("surfaces grow-list upgrade when audience too small for retention", () => {
    const r = buildRecommendation({
      currentState: makeState({ audienceChoice: "aud_xyz", audienceMatch: 200, audienceApproximate: false }),
      feasibility: makeFeasibility({ icCount: 1, lookalike: true, retention: false }),
    });
    const growUpgrade = r.upgrade_paths.find((p) => p.change.startsWith("Grow customer list"));
    expect(growUpgrade).toBeDefined();
  });
});

describe("buildRecommendation — restraint_reasons", () => {
  it("explains why we didn't run PURCHASE optimization (low pixel volume)", () => {
    const r = buildRecommendation({
      currentState: makeState({ pixelEvents: { Purchase: 0, InitiateCheckout: 12 } }),
      feasibility: makeFeasibility({ purchaseCount: 0, purchaseVol: 0, icCount: 1 }),
    });
    const restraint = r.restraint_reasons.find((r) => r.not_doing === "PURCHASE optimization");
    expect(restraint).toBeDefined();
    expect(restraint.reason).toMatch(/0 purchase events/);
  });

  it("explains why we didn't run multi-ad-set", () => {
    const r = buildRecommendation({
      currentState: makeState({ budgetCents: 5000 }),
      feasibility: makeFeasibility({ icCount: 1 }),
    });
    const restraint = r.restraint_reasons.find((r) => r.not_doing === "Multiple ad sets");
    expect(restraint).toBeDefined();
  });

  it("explains why we didn't seed the customer audience into Advantage+ Audience", () => {
    const r = buildRecommendation({
      currentState: makeState({ audienceChoice: "aud_xyz", audienceMatch: 100, audienceApproximate: true }),
      feasibility: makeFeasibility({ icCount: 1, lookalike: false }),
    });
    const restraint = r.restraint_reasons.find((r) => r.not_doing === "Advantage+ Audience seed");
    expect(restraint).toBeDefined();
    expect(restraint.reason).toMatch(/not deliverable|too small/i);
  });

  it("explains why we didn't run ASC (no catalog)", () => {
    const r = buildRecommendation({
      currentState: makeState({ hasCatalog: false }),
      feasibility: makeFeasibility({ asc: false, icCount: 1 }),
    });
    const restraint = r.restraint_reasons.find((r) => r.not_doing === "Advantage+ Shopping (ASC)");
    expect(restraint).toBeDefined();
  });
});
