import { describe, it, expect } from "vitest";
import { sanityCheck, formatErrorsForLLMRetry } from "../index";
import { checkCatalogForAsc } from "../checkCatalogForAsc";
import { checkPixelEventExists } from "../checkPixelEventExists";
import { autoInjectExclusion } from "../autoInjectExclusion";

function makeCtx({
  hasCatalog = false,
  catalogId = null,
  pixelEvents = { Purchase: 50, InitiateCheckout: 100, AddToCart: 200, ViewContent: 500 },
  customerListChoice = null,
  audiences = [],
  recommendedEvent = "PURCHASE",
} = {}) {
  return {
    decision_context: {
      current_state: {
        catalog: { has_catalog: hasCatalog, catalog_id: catalogId },
        pixel: { events_28d: pixelEvents },
      },
      recommendation: { primary_path: { optimization_event: recommendedEvent } },
    },
    working_draft: { user_inputs: { customer_list_choice: customerListChoice } },
    context_snapshot: { meta: { audiences } },
  };
}

function makePlan({
  deliveryType = "MANUAL_CBO_ADVANTAGE_AUDIENCE",
  catalogId = null,
  optimizationEvent = "PURCHASE",
  hypothesisBet = "Test bet without numbers",
  restraintReasons = [],
  excludedAudiences = [],
} = {}) {
  return {
    campaigns: [{
      delivery_type: deliveryType,
      catalog_id: catalogId,
      ad_sets: [{
        name: "Test ad set",
        optimization_event: optimizationEvent,
        targeting: { excluded_custom_audiences: excludedAudiences },
      }],
    }],
    hypothesis_bet: hypothesisBet,
    restraint_reasons: restraintReasons,
  };
}

describe("checkCatalogForAsc", () => {
  it("passes when delivery_type is not ASC", () => {
    const result = checkCatalogForAsc(
      makePlan({ deliveryType: "MANUAL_CBO_ADVANTAGE_AUDIENCE" }),
      makeCtx({ hasCatalog: false }),
    );
    expect(result.passed).toBe(true);
  });

  it("rejects ASC when no catalog available", () => {
    const result = checkCatalogForAsc(
      makePlan({ deliveryType: "ADVANTAGE_PLUS_SHOPPING", catalogId: "anything" }),
      makeCtx({ hasCatalog: false }),
    );
    expect(result.passed).toBe(false);
    expect(result.errors[0].suggested_value).toBe("MANUAL_CBO_ADVANTAGE_AUDIENCE");
    expect(result.errors[0].remediation_options).toHaveLength(2);
  });

  it("rejects ASC with catalog available but missing catalog_id on plan", () => {
    const result = checkCatalogForAsc(
      makePlan({ deliveryType: "ADVANTAGE_PLUS_SHOPPING", catalogId: null }),
      makeCtx({ hasCatalog: true, catalogId: "cat_123" }),
    );
    expect(result.passed).toBe(false);
    expect(result.errors[0].path).toMatch(/catalog_id/);
    expect(result.errors[0].suggested_value).toBe("cat_123");
  });

  it("passes ASC with catalog AND catalog_id set", () => {
    const result = checkCatalogForAsc(
      makePlan({ deliveryType: "ADVANTAGE_PLUS_SHOPPING", catalogId: "cat_123" }),
      makeCtx({ hasCatalog: true, catalogId: "cat_123" }),
    );
    expect(result.passed).toBe(true);
  });
});

describe("checkPixelEventExists", () => {
  it("passes when optimization_event has volume", () => {
    const result = checkPixelEventExists(
      makePlan({ optimizationEvent: "PURCHASE" }),
      makeCtx({ pixelEvents: { Purchase: 50 } }),
    );
    expect(result.passed).toBe(true);
  });

  it("rejects when optimization_event has 0 volume", () => {
    const result = checkPixelEventExists(
      makePlan({ optimizationEvent: "PURCHASE" }),
      makeCtx({ pixelEvents: { Purchase: 0, InitiateCheckout: 12 }, recommendedEvent: "INITIATE_CHECKOUT" }),
    );
    expect(result.passed).toBe(false);
    expect(result.errors[0].suggested_value).toBe("INITIATE_CHECKOUT");
  });

  it("treats missing event key as 0 volume", () => {
    const result = checkPixelEventExists(
      makePlan({ optimizationEvent: "ADD_TO_CART" }),
      makeCtx({ pixelEvents: { Purchase: 50 } }),  // no AddToCart key
    );
    expect(result.passed).toBe(false);
  });

  it("does not gate on LEAD event (lives in promoted_object)", () => {
    const result = checkPixelEventExists(
      makePlan({ optimizationEvent: "LEAD" }),
      makeCtx({ pixelEvents: {} }),
    );
    expect(result.passed).toBe(true);
  });
});

describe("autoInjectExclusion", () => {
  it("does nothing when user picked cold_prospecting", () => {
    const plan = makePlan();
    const result = autoInjectExclusion(plan, makeCtx({ customerListChoice: "cold_prospecting" }));
    expect(result.injected).toBe(false);
    expect(plan.campaigns[0].ad_sets[0].targeting.excluded_custom_audiences).toEqual([]);
  });

  it("does nothing when user has not picked an audience", () => {
    const plan = makePlan();
    const result = autoInjectExclusion(plan, makeCtx({ customerListChoice: null }));
    expect(result.injected).toBe(false);
  });

  it("injects when user picked an audience and plan is missing exclusion", () => {
    const plan = makePlan({ excludedAudiences: [] });
    const ctx = makeCtx({
      customerListChoice: "list_uuid",
      audiences: [{ id: "list_uuid", past_customers_audience_id: "meta_aud_999" }],
    });
    const result = autoInjectExclusion(plan, ctx);
    expect(result.injected).toBe(true);
    expect(result.audienceId).toBe("meta_aud_999");
    expect(plan.campaigns[0].ad_sets[0].targeting.excluded_custom_audiences).toEqual([
      expect.objectContaining({ audience_id: "meta_aud_999" }),
    ]);
  });

  it("does NOT inject when plan already has the exclusion", () => {
    const plan = makePlan({
      excludedAudiences: [{ audience_id: "meta_aud_999", reason: "already there" }],
    });
    const ctx = makeCtx({
      customerListChoice: "list_uuid",
      audiences: [{ id: "list_uuid", past_customers_audience_id: "meta_aud_999" }],
    });
    const result = autoInjectExclusion(plan, ctx);
    expect(result.injected).toBe(false);
    expect(plan.campaigns[0].ad_sets[0].targeting.excluded_custom_audiences).toHaveLength(1);
  });

  it("skips injection when audience has no past_customers_audience_id (Meta upload failed)", () => {
    const plan = makePlan();
    const ctx = makeCtx({
      customerListChoice: "list_uuid",
      audiences: [{ id: "list_uuid", past_customers_audience_id: null }],
    });
    const result = autoInjectExclusion(plan, ctx);
    expect(result.injected).toBe(false);
  });
});

describe("sanityCheck — orchestrator", () => {
  it("ok=true when plan is fully valid", () => {
    const result = sanityCheck(
      makePlan({ optimizationEvent: "PURCHASE" }),
      makeCtx({ pixelEvents: { Purchase: 50 } }),
    );
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("collects errors from multiple checks", () => {
    // Plan picks PURCHASE but recommendation says ATC; pixel has 0 Purchase
    // events. Plan ALSO requests ASC delivery without a catalog. Both
    // catalog AND pixel checks should fire.
    //
    // Pixel check semantics (2026-05-13): we only flag 0-volume events
    // when they disagree with the math layer's recommendation. When plan
    // matches recommendation, the recommendation already accepted the
    // thin signal (last-resort fallback) and sanity respects that.
    const result = sanityCheck(
      makePlan({ deliveryType: "ADVANTAGE_PLUS_SHOPPING", catalogId: null, optimizationEvent: "PURCHASE" }),
      makeCtx({ hasCatalog: false, pixelEvents: { Purchase: 0 }, recommendedEvent: "ADD_TO_CART" }),
    );
    expect(result.ok).toBe(false);
    // Both catalog AND pixel checks should fire
    expect(result.errors.length).toBeGreaterThanOrEqual(2);
  });

  it("flags numeric leak in hypothesis_bet as a blocker", () => {
    const result = sanityCheck(
      makePlan({ hypothesisBet: "Bet $50/day on broad targeting", optimizationEvent: "PURCHASE" }),
      makeCtx({ pixelEvents: { Purchase: 50 } }),
    );
    expect(result.ok).toBe(false);
    const leak = result.errors.find((e) => e.path === "hypothesis_bet");
    expect(leak).toBeDefined();
  });

  it("flags numeric leak in restraint_reasons.reason", () => {
    const result = sanityCheck(
      makePlan({
        restraintReasons: [{ not_doing: "X", reason: "Need $90/day to clear floor" }],
        optimizationEvent: "PURCHASE",
      }),
      makeCtx({ pixelEvents: { Purchase: 50 } }),
    );
    expect(result.ok).toBe(false);
    const leak = result.errors.find((e) => e.path === "restraint_reasons[].reason");
    expect(leak).toBeDefined();
  });

  it("returns exclusion_auto_injected when injection occurred", () => {
    const plan = makePlan({ excludedAudiences: [], optimizationEvent: "PURCHASE" });
    const ctx = makeCtx({
      pixelEvents: { Purchase: 50 },
      customerListChoice: "list_uuid",
      audiences: [{ id: "list_uuid", past_customers_audience_id: "meta_aud_999" }],
    });
    const result = sanityCheck(plan, ctx);
    expect(result.ok).toBe(true);
    expect(result.exclusion_auto_injected).toEqual({ audience_id: "meta_aud_999" });
  });
});

describe("formatErrorsForLLMRetry", () => {
  it("formats catalog rejection with suggested value + remediation options", () => {
    const result = checkCatalogForAsc(
      makePlan({ deliveryType: "ADVANTAGE_PLUS_SHOPPING" }),
      makeCtx({ hasCatalog: false }),
    );
    const text = formatErrorsForLLMRetry(result.errors);
    expect(text).toMatch(/Plan failed sanity check/);
    expect(text).toMatch(/MANUAL_CBO_ADVANTAGE_AUDIENCE/);
    expect(text).toMatch(/downgrade_delivery_type/);
    expect(text).toMatch(/request_catalog_card/);
  });
});
