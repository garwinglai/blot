import { describe, it, expect } from "vitest";
import { buildFeasibility } from "../feasibility";
import { PROJECTION_SOURCES } from "../sources";

function makeCurrentState({
  budgetCents = 5000,
  targetCpa = 1260,
  breakEvenCpa = 1800,
  pixelEvents = { Purchase: 0, InitiateCheckout: 12, AddToCart: 50, ViewContent: 200 },
  audienceMatchCount = null,
  audienceApproximate = false,
  hasCatalog = false,
  catalogId = null,
  audienceChoice = null,
} = {}) {
  return {
    budget_intent: { stated_daily_cents: budgetCents, period: "daily" },
    product: { aov_cents: 9000, margin_pct: 20, break_even_cpa_cents: breakEvenCpa, target_cpa_cents: targetCpa },
    pixel: { connected: true, events_28d: pixelEvents },
    audience: {
      customer_list_choice: audienceChoice,
      meta_match_count: audienceMatchCount,
      is_approximate: audienceApproximate,
    },
    catalog: { has_catalog: hasCatalog, catalog_id: catalogId },
  };
}

function makeBudgetRec({ projectedCpa = 1260, source = "relevance_matched_funnel", confidence = "moderate", range = { low: 890, mid: 1260, high: 1530 } } = {}) {
  return {
    projected_cpa_cents: projectedCpa,
    projected_cpa_range_cents: range,
    projected_source: source,
    projected_confidence: confidence,
  };
}

describe("buildFeasibility — sustainable ad set counts", () => {
  it("computes 0 for PURCHASE when budget below floor", () => {
    const f = buildFeasibility({
      currentState: makeCurrentState({ budgetCents: 3000, targetCpa: 1260 }),
      budgetRecommendation: makeBudgetRec({ projectedCpa: 1260 }),
    });
    // floor = max(1260, 1260) × 50/7 = 9000. $30 < $90, so count = 0.
    expect(f.sustainable_ad_set_counts.PURCHASE.count).toBe(0);
    expect(f.sustainable_ad_set_counts.PURCHASE.min_daily_cents).toBe(9000);
  });

  it("computes 1 for PURCHASE when budget meets floor", () => {
    const f = buildFeasibility({
      currentState: makeCurrentState({ budgetCents: 9000 }),
      budgetRecommendation: makeBudgetRec({ projectedCpa: 1260 }),
    });
    expect(f.sustainable_ad_set_counts.PURCHASE.count).toBe(1);
  });

  it("derives INITIATE_CHECKOUT cost from PURCHASE × 0.55", () => {
    const f = buildFeasibility({
      currentState: makeCurrentState({ budgetCents: 5000, targetCpa: 1260 }),
      budgetRecommendation: makeBudgetRec({ projectedCpa: 1260 }),
    });
    // IC target = 1260 × 0.55 = 693. floor = max(693, 693) × 50/7 = 4950. $50 < $49.50? no, just barely.
    // Actually 693 × 50 / 7 = 4950 cents = $49.50. $50/day sustains 1.
    expect(f.sustainable_ad_set_counts.INITIATE_CHECKOUT.count).toBe(1);
    expect(f.sustainable_ad_set_counts.INITIATE_CHECKOUT.cost_per_event_used_cents).toBe(693);
  });

  it("labels source for derived events as the same layer + low confidence", () => {
    const f = buildFeasibility({
      currentState: makeCurrentState({ budgetCents: 9000 }),
      budgetRecommendation: makeBudgetRec({
        projectedCpa: 1260,
        source: "relevance_matched_funnel",
      }),
    });
    expect(f.sustainable_ad_set_counts.PURCHASE.cost_per_event_source).toBe(PROJECTION_SOURCES.LAYER_1_PAST_META_AD_SETS);
    // IC derives from PURCHASE → confidence drops to low even though source label propagates
    expect(f.sustainable_ad_set_counts.INITIATE_CHECKOUT.cost_per_event_source).toBe(PROJECTION_SOURCES.LAYER_1_PAST_META_AD_SETS);
    expect(f.sustainable_ad_set_counts.INITIATE_CHECKOUT.cost_per_event_confidence).toBe("low");
  });

  it("flags pixel_volume_sufficient based on event_28d threshold", () => {
    const f = buildFeasibility({
      currentState: makeCurrentState({
        pixelEvents: { Purchase: 0, InitiateCheckout: 12, AddToCart: 5, ViewContent: 100 },
      }),
      budgetRecommendation: makeBudgetRec({ projectedCpa: 1260 }),
    });
    expect(f.sustainable_ad_set_counts.PURCHASE.pixel_volume_sufficient).toBe(false); // 0 < 10
    expect(f.sustainable_ad_set_counts.INITIATE_CHECKOUT.pixel_volume_sufficient).toBe(true); // 12 >= 10
    expect(f.sustainable_ad_set_counts.ADD_TO_CART.pixel_volume_sufficient).toBe(false); // 5 < 10
    expect(f.sustainable_ad_set_counts.VIEW_CONTENT.pixel_volume_sufficient).toBe(true); // 100 >= 10
  });

  it("returns count 0 with null source when no projection available", () => {
    const f = buildFeasibility({
      currentState: makeCurrentState({ budgetCents: 5000 }),
      budgetRecommendation: { projected_cpa_cents: null }, // no projection
    });
    expect(f.sustainable_ad_set_counts.PURCHASE.count).toBe(0);
    expect(f.sustainable_ad_set_counts.PURCHASE.min_daily_cents).toBeNull();
    expect(f.sustainable_ad_set_counts.PURCHASE.cost_per_event_source).toBeNull();
  });
});

describe("buildFeasibility — capability flags", () => {
  it("asc_available true when catalog present", () => {
    const f = buildFeasibility({
      currentState: makeCurrentState({ hasCatalog: true, catalogId: "cat_123" }),
      budgetRecommendation: makeBudgetRec(),
    });
    expect(f.asc_available).toBe(true);
  });

  it("asc_available false when no catalog", () => {
    const f = buildFeasibility({
      currentState: makeCurrentState({ hasCatalog: false }),
      budgetRecommendation: makeBudgetRec(),
    });
    expect(f.asc_available).toBe(false);
  });

  it("retention_ad_set_viable false when audience approximate (privacy floor)", () => {
    const f = buildFeasibility({
      currentState: makeCurrentState({
        audienceChoice: "aud_xyz",
        audienceMatchCount: 1500,
        audienceApproximate: true, // privacy floor capped to row_count
      }),
      budgetRecommendation: makeBudgetRec(),
    });
    expect(f.retention_ad_set_viable).toBe(false);
  });

  it("retention_ad_set_viable true when audience confirmed >= 1000", () => {
    const f = buildFeasibility({
      currentState: makeCurrentState({
        audienceChoice: "aud_xyz",
        audienceMatchCount: 1500,
        audienceApproximate: false,
      }),
      budgetRecommendation: makeBudgetRec(),
    });
    expect(f.retention_ad_set_viable).toBe(true);
  });

  it("lookalike_seedable true at >= 100 confirmed; false when approximate", () => {
    expect(buildFeasibility({
      currentState: makeCurrentState({ audienceChoice: "aud_xyz", audienceMatchCount: 100, audienceApproximate: false }),
      budgetRecommendation: makeBudgetRec(),
    }).lookalike_seedable).toBe(true);

    expect(buildFeasibility({
      currentState: makeCurrentState({ audienceChoice: "aud_xyz", audienceMatchCount: 100, audienceApproximate: true }),
      budgetRecommendation: makeBudgetRec(),
    }).lookalike_seedable).toBe(false);

    expect(buildFeasibility({
      currentState: makeCurrentState({ audienceChoice: "aud_xyz", audienceMatchCount: 50, audienceApproximate: false }),
      budgetRecommendation: makeBudgetRec(),
    }).lookalike_seedable).toBe(false);
  });

  it("exclusion_useable true when audience picked, false for cold_prospecting", () => {
    expect(buildFeasibility({
      currentState: makeCurrentState({ audienceChoice: "aud_xyz" }),
      budgetRecommendation: makeBudgetRec(),
    }).exclusion_useable).toBe(true);

    expect(buildFeasibility({
      currentState: makeCurrentState({ audienceChoice: "cold_prospecting" }),
      budgetRecommendation: makeBudgetRec(),
    }).exclusion_useable).toBe(false);

    expect(buildFeasibility({
      currentState: makeCurrentState({ audienceChoice: null }),
      budgetRecommendation: makeBudgetRec(),
    }).exclusion_useable).toBe(false);
  });
});
