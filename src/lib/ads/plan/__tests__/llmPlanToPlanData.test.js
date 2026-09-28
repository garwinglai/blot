import { describe, it, expect } from "vitest";
import { llmPlanToPlanData, buildDecisionNotes } from "../llmPlanToPlanData";

function makeLlmPlan(overrides = {}) {
  return {
    campaigns: [{
      purpose: "combined",
      campaign_role: "combined",
      objective: "OUTCOME_SALES",
      delivery_type: "MANUAL_CBO_ADVANTAGE_AUDIENCE",
      catalog_id: null,
      budget_level: "campaign",
      budget_cents: 5000,
      budget_period: "daily",
      budget_pct_of_plan: 100,
      special_ad_categories: [],
      ad_sets: [{
        name: "Cold prospecting",
        audience_role: "cold",
        targeting: {
          geo: { countries: ["US"] },
          age: { min: 18, max: 65 },
          advantage_audience: true,
          custom_audiences: [],
          excluded_custom_audiences: [{ audience_id: "aud_past", reason: "skip past buyers" }],
        },
        optimization_event: "INITIATE_CHECKOUT",
        billing_event: "IMPRESSIONS",
        bid_strategy: "LOWEST_COST_WITHOUT_CAP",
        budget_split_pct: 100,
        budget_cents: 5000,
        creative_brief: { ad_count: 8, primary_cta: "SHOP_NOW", messaging_constraints: [] },
        kill_rules: { ad_level: { spend_multiplier_no_conversion: 3, action: "pause" }, ad_set_level: { cpa_over_target_for_days: 7, multiplier: 1.5, action: "pause" } },
        refresh_cadence_days: 14,
      }],
    }],
    restraint_reasons: [],
    ...overrides,
  };
}

function makeCtx() {
  return {
    workingDraft: {
      user_inputs: {
        product_id_choice: "prod_1",
        budget_intent: { amount_cents: 5000, period: "daily", duration_days: 14, start_date: "2026-05-15" },
        sub_niche_choice: null,
      },
    },
    contextSnapshot: {
      business: {
        products: [{ id: "prod_1", name: "Snowboard", aov_cents: 75000, margin_pct: 30, landing_page_url: "https://x.com/p" }],
      },
    },
    decisionContext: {
      recommendation: {
        primary_path: {
          target_cpa_cents: 1260,
          break_even_cpa_cents: 1800,
          expected_outcome: { projected_cpa_cents: 1500, source: "layer_1_past_meta_ad_sets", confidence: "moderate" },
        },
        restraint_reasons: [{ not_doing: "PURCHASE optimization", reason: "Pixel has 0 events" }],
      },
    },
    computeBudgetRec: {
      target_cpa_cents: 1260,
      break_even_cpa_cents: 1800,
      projected_cpa_cents: 1500,
      projected_confidence: "moderate",
    },
  };
}

describe("llmPlanToPlanData", () => {
  // The campaign's bid is what push reads. A cost cap left behind here launched on highest volume.
  it("keeps the campaign's bid strategy and cap", () => {
    const capped = makeLlmPlan();
    capped.campaigns[0] = { ...capped.campaigns[0], bid_strategy: "COST_CAP", bid_amount_cents: 1800 };
    expect(llmPlanToPlanData(capped, makeCtx()).campaigns[0]).toMatchObject({ bid_strategy: "COST_CAP", bid_amount_cents: 1800 });
    expect(llmPlanToPlanData(makeLlmPlan(), makeCtx()).campaigns[0]).not.toHaveProperty("bid_strategy");
  });

  it("returns null for null input", () => {
    expect(llmPlanToPlanData(null)).toBeNull();
    expect(llmPlanToPlanData({ campaigns: null })).toBeNull();
  });

  it("translates a simple LLM plan to plan_data shape", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    expect(plan.plan_version).toBe("5.0");
    expect(plan.objective).toBe("OUTCOME_SALES");
    expect(plan.campaigns).toHaveLength(1);
    expect(plan.daily_budget_cents).toBe(5000);
    expect(plan.budget_period).toBe("daily");
  });

  it("binds the prospecting ad set to Blot's interests, with Advantage+ off so they hold", () => {
    const ctx = makeCtx();
    ctx.workingDraft.user_inputs.seed_interests = [{ id: "6003", name: "Yoga" }, { id: "6004", name: "Pilates" }];
    ctx.workingDraft.user_inputs.targeting_reason = "Niche fitness product, so delivery stays with people who do yoga.";
    const prospecting = llmPlanToPlanData(makeLlmPlan(), ctx).campaigns[0].ad_sets[0];
    expect(prospecting.targeting.interests).toEqual([{ id: "6003", name: "Yoga" }, { id: "6004", name: "Pilates" }]);
    // With expansion on, Meta delivers past them and the ad set is not the audience it says.
    expect(prospecting.targeting.advantage_audience).toBe(false);
    expect(prospecting.targeting_rationale).toBe("Niche fitness product, so delivery stays with people who do yoga.");
  });

  it("stays broad with no interests when Blot gave no seed (rationale still surfaces)", () => {
    const ctx = makeCtx();
    ctx.workingDraft.user_inputs.targeting_reason = "Kept broad so Meta's algorithm can find buyers from the creative.";
    const prospecting = llmPlanToPlanData(makeLlmPlan(), ctx).campaigns[0].ad_sets[0];
    expect(prospecting.targeting.interests).toEqual([]);
    expect(prospecting.targeting.advantage_audience).not.toBe(false);
    expect(prospecting.targeting_rationale).toBe("Kept broad so Meta's algorithm can find buyers from the creative.");
  });

  it("threads a user-consented spend cap from user_inputs onto plan_data, else null", () => {
    const withCap = makeCtx();
    withCap.workingDraft.user_inputs.spend_cap_cents = 500000;
    expect(llmPlanToPlanData(makeLlmPlan(), withCap).spend_cap_cents).toBe(500000);
    // No cap in the gathering flow → no cap on the plan (the default).
    expect(llmPlanToPlanData(makeLlmPlan(), makeCtx()).spend_cap_cents).toBeNull();
  });

  it("persists the upper-funnel cost-per-result bar top-level from decision_context", () => {
    const trafficPlan = makeLlmPlan({
      campaigns: [{ ...makeLlmPlan().campaigns[0], objective: "OUTCOME_TRAFFIC" }],
    });
    const ctx = makeCtx();
    ctx.decisionContext = {
      recommendation: {
        primary_path: {
          objective: "OUTCOME_TRAFFIC",
          target_cpa_cents: null,
          break_even_cpa_cents: null,
          expected_cost_per_result_cents: 100,
          expected_cost_per_result_confidence: "moderate",
          expected_cost_per_result_source: "WordStream (2025)",
          projected_weekly_results: 3500,
        },
      },
    };
    // The dogfood leak: budget_recommendation can carry SALE CPAs even on a
    // traffic plan (the product has economics). The gate must beat this fallback.
    ctx.computeBudgetRec = {
      target_cpa_cents: 3465,
      break_even_cpa_cents: 4950,
      projected_cpa_cents: 6250,
      projected_confidence: "low",
      projected_source: "funnel_estimator_sourced",
    };
    const plan = llmPlanToPlanData(trafficPlan, ctx);
    // The bar the ledger reads — carried top-level, same channel as expected_cpa.
    expect(plan.expected_cost_per_result_cents).toBe(100);
    expect(plan.expected_cost_per_result_confidence).toBe("moderate");
    expect(plan.expected_cost_per_result_source).toBe("WordStream (2025)");
    expect(plan.projected_weekly_results).toBe(3500);
    // And NO phantom sale CPA leaks onto the traffic plan, even though
    // computeBudgetRec carries 3465/4950/6250 (the exact dogfood values).
    expect(plan).not.toHaveProperty("target_cpa_cents");
    expect(plan).not.toHaveProperty("break_even_cpa_cents");
    expect(plan.expected_cpa_cents).toBeNull();
    expect(plan.expected_cpa_confidence).toBeNull();
    expect(plan.expected_cpa_source).toBeNull();
  });

  it("maps ASC delivery_type to ADVANTAGE_PLUS structure_type", () => {
    const plan = llmPlanToPlanData(
      makeLlmPlan({ campaigns: [{ ...makeLlmPlan().campaigns[0], delivery_type: "ADVANTAGE_PLUS_SHOPPING", catalog_id: "cat_123" }] }),
      makeCtx(),
    );
    expect(plan.campaigns[0].structure_type).toBe("ADVANTAGE_PLUS");
    expect(plan.campaigns[0].delivery_type).toBe("ADVANTAGE_PLUS_SHOPPING");
    expect(plan.campaigns[0].catalog_id).toBe("cat_123");
  });

  it("maps MANUAL delivery_type to MANUAL structure_type", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    expect(plan.campaigns[0].structure_type).toBe("MANUAL");
  });

  it("translates ad_set targeting into legacy shape (countries, age, advantage_audience, excluded_custom_audiences)", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    const adset = plan.campaigns[0].ad_sets[0];
    expect(adset.targeting.countries).toEqual(["US"]);
    expect(adset.targeting.age_min).toBe(18);
    expect(adset.targeting.age_max).toBe(65);
    expect(adset.targeting.advantage_audience).toBe(true);
    expect(adset.targeting.excluded_custom_audiences).toEqual([{ id: "aud_past" }]);
    expect(adset.exclude_existing_customers).toBe(true);
  });

  it("sets exclude_existing_customers false when no excluded audiences", () => {
    const llmPlan = makeLlmPlan();
    llmPlan.campaigns[0].ad_sets[0].targeting.excluded_custom_audiences = [];
    const plan = llmPlanToPlanData(llmPlan, makeCtx());
    expect(plan.campaigns[0].ad_sets[0].exclude_existing_customers).toBe(false);
  });

  it("carries the projection from decisionContext, and no target or break-even (the goal is the strategy's)", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    expect(plan).not.toHaveProperty("target_cpa_cents");
    expect(plan).not.toHaveProperty("break_even_cpa_cents");
    expect(plan.expected_cpa_cents).toBe(1500);
    expect(plan.expected_cpa_confidence).toBe("moderate");
    expect(plan.expected_cpa_source).toBe("layer_1_past_meta_ad_sets");
  });

  it("falls back to computeBudgetRec when decisionContext is missing", () => {
    const ctx = makeCtx();
    delete ctx.decisionContext;
    const plan = llmPlanToPlanData(makeLlmPlan(), ctx);
    expect(plan.expected_cpa_cents).toBe(1500);
  });

  it("includes restraint_reasons", () => {
    const plan = llmPlanToPlanData(makeLlmPlan({
      restraint_reasons: [{ not_doing: "X", reason: "because Y" }],
    }), makeCtx());
    expect(plan.restraint_reasons).toEqual([{ not_doing: "X", reason: "because Y" }]);
  });

  it("populates product_focus from chosen product", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    expect(plan.product_focus).toEqual({
      product_id: "prod_1",
      name: "Snowboard",
      price_cents: 75000,
      margin_percent: 30,
      image_url: null,
      landing_url: "https://x.com/p",
    });
  });

  it("generates ad_set_id_local for downstream ad assignment", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    expect(plan.campaigns[0].ad_sets[0].ad_set_id_local).toBe("local_cold_0");
  });
});

// Decision notes drive the fused-emit chat briefing. The note's `key` is the
// stable identifier — the prompt buckets blocker keys into the launch-blockers
// section and everything else into "things to know." Severity is presentational
// (CRITICAL gets dedicated paragraph treatment, INFO is tight one-liners).
describe("buildDecisionNotes", () => {
  function notesCtx(overrides = {}) {
    return {
      decisionContext: {
        recommendation: {
          primary_path: {
            objective: "OUTCOME_SALES",
            target_cpa_cents: 1800,
            break_even_cpa_cents: 1800,
            expected_outcome: { projected_cpa_cents: 1500 },
            ...(overrides.primaryPath || {}),
          },
        },
        feasibility: { retention_ad_set_viable: false, ...(overrides.feasibility || {}) },
      },
      computeBudgetRec: null,
      contextSnapshot: {
        setup_state: { has_meta: true, ...(overrides.setupState || {}) },
        meta: { pixels: [{ id: "px_1" }], audiences: [], ...(overrides.meta || {}) },
        business: { products: [] },
        ...(overrides.contextSnapshot || {}),
      },
      workingDraft: {
        user_inputs: { pixel_id_choice: "px_1", customer_list_choice: "cold_prospecting", ...(overrides.userInputs || {}) },
      },
    };
  }

  it("no-pixel LINK_CLICK: pixel note fires, learning-floor substitution note is suppressed (right cause leads)", () => {
    const ctx = notesCtx({
      primaryPath: { optimization_event: "LINK_CLICK" },
      meta: { pixels: [], audiences: [] },
      userInputs: { pixel_id_choice: null, customer_list_choice: "cold_prospecting" },
    });
    const notes = buildDecisionNotes(ctx);
    expect(notes.find((n) => n.key === "pixel_required_missing")).toBeDefined();
    // The learning-floor note would misattribute the cause — suppressed here.
    expect(notes.find((n) => n.key === "optimization_event_substituted")).toBeUndefined();
  });

  it("with a pixel, a learning-floor downgrade (ADD_TO_CART) still fires the substitution note", () => {
    const ctx = notesCtx({
      primaryPath: { optimization_event: "ADD_TO_CART" },
      meta: { pixels: [{ id: "px_1" }], audiences: [] },
      userInputs: { pixel_id_choice: "px_1", customer_list_choice: "cold_prospecting" },
    });
    const notes = buildDecisionNotes(ctx);
    expect(notes.find((n) => n.key === "optimization_event_substituted")).toBeDefined();
    expect(notes.find((n) => n.key === "pixel_required_missing")).toBeUndefined();
  });

  it("objective_advisory fires at severity 'info' when the strategist honored-but-advised", () => {
    const notes = buildDecisionNotes(notesCtx({
      primaryPath: { objective_advisory: "You asked for Traffic; Sales usually returns more for a product at this price." },
    }));
    const note = notes.find((n) => n.key === "objective_advisory");
    expect(note).toBeDefined();
    expect(note.severity).toBe("info");
    expect(note.detail).toMatch(/Sales usually returns more/);
  });

  it("objective_advisory does NOT fire when there's no advisory (no explicit ask / no conflict)", () => {
    const notes = buildDecisionNotes(notesCtx());
    expect(notes.find((n) => n.key === "objective_advisory")).toBeUndefined();
  });

  it("no_meta_connection fires at severity 'critical' when Meta isn't connected", () => {
    const notes = buildDecisionNotes(notesCtx({ setupState: { has_meta: false }, meta: { pixels: [], audiences: [] } }));
    const note = notes.find((n) => n.key === "no_meta_connection");
    expect(note).toBeDefined();
    expect(note.severity).toBe("critical");
  });

  it("pixel_required_missing fires when Meta is connected but no pixel exists or is picked (Sales objective)", () => {
    const notes = buildDecisionNotes(notesCtx({
      meta: { pixels: [], audiences: [] },
      userInputs: { pixel_id_choice: null, customer_list_choice: "cold_prospecting" },
    }));
    const note = notes.find((n) => n.key === "pixel_required_missing");
    expect(note).toBeDefined();
    expect(note.severity).toBe("critical");
  });

  it("pixel_required_missing does NOT fire when a pixel exists on the account", () => {
    const notes = buildDecisionNotes(notesCtx({
      meta: { pixels: [{ id: "px_1" }], audiences: [] },
      userInputs: { pixel_id_choice: null, customer_list_choice: "cold_prospecting" },
    }));
    expect(notes.find((n) => n.key === "pixel_required_missing")).toBeUndefined();
  });

  it("pixel_required_missing does NOT fire when the user picked a pixel", () => {
    const notes = buildDecisionNotes(notesCtx({
      meta: { pixels: [], audiences: [] },
      userInputs: { pixel_id_choice: "px_1", customer_list_choice: "cold_prospecting" },
    }));
    expect(notes.find((n) => n.key === "pixel_required_missing")).toBeUndefined();
  });

  it("pixel_required_missing does NOT fire when objective is not Sales", () => {
    const notes = buildDecisionNotes(notesCtx({
      primaryPath: { objective: "OUTCOME_AWARENESS" },
      meta: { pixels: [], audiences: [] },
      userInputs: { pixel_id_choice: null, customer_list_choice: "cold_prospecting" },
    }));
    expect(notes.find((n) => n.key === "pixel_required_missing")).toBeUndefined();
  });

  it("no_meta_connection AND pixel_required_missing both fire when both Meta and pixel are missing (Sales objective)", () => {
    // Founder needs to see both gaps up front — not learn about the pixel only
    // after they've connected Meta. Both surface as critical blockers in chat.
    const notes = buildDecisionNotes(notesCtx({
      setupState: { has_meta: false, has_pixel: false },
      meta: { pixels: [], audiences: [] },
      userInputs: { pixel_id_choice: null, customer_list_choice: "cold_prospecting" },
    }));
    const metaNote = notes.find((n) => n.key === "no_meta_connection");
    const pixelNote = notes.find((n) => n.key === "pixel_required_missing");
    expect(metaNote).toBeDefined();
    expect(metaNote.severity).toBe("critical");
    expect(pixelNote).toBeDefined();
    expect(pixelNote.severity).toBe("critical");
  });

  it("audience_still_matching fires when uploaded list is still being processed by Meta", () => {
    const matchingList = {
      id: "aud_pending",
      status: "uploaded",
      meta_match_count: null,
      meta_delivery_status: null,
      meta_operation_status: 441, // Meta's "still matching" code (OP_MATCHING)
      meta_match_count_is_floor: false,
    };
    const notes = buildDecisionNotes(notesCtx({
      meta: { pixels: [{ id: "px_1" }], audiences: [matchingList] },
      userInputs: { pixel_id_choice: "px_1", customer_list_choice: "aud_pending" },
    }));
    const note = notes.find((n) => n.key === "audience_still_matching");
    expect(note).toBeDefined();
    expect(note.severity).toBe("info");
    // Cold_only should NOT fire on the same turn — the list isn't "too small",
    // it's "still processing". Both at once would confuse the founder.
    expect(notes.find((n) => n.key === "cold_only_audience")).toBeUndefined();
  });

  it("no_past_buyer_exclusion fires when running cold prospecting with no usable list on the account", () => {
    const notes = buildDecisionNotes(notesCtx({
      meta: { pixels: [{ id: "px_1" }], audiences: [] },
      userInputs: { pixel_id_choice: "px_1", customer_list_choice: "cold_prospecting" },
    }));
    const note = notes.find((n) => n.key === "no_past_buyer_exclusion");
    expect(note).toBeDefined();
    expect(note.severity).toBe("info");
  });

  it("no_past_buyer_exclusion does NOT fire when a ready audience exists on the account", () => {
    const readyList = {
      id: "aud_ready",
      status: "uploaded",
      meta_match_count: 5000,
      meta_delivery_status: 200,
      meta_operation_status: 200,
      meta_match_count_is_floor: false,
    };
    const notes = buildDecisionNotes(notesCtx({
      meta: { pixels: [{ id: "px_1" }], audiences: [readyList] },
      userInputs: { pixel_id_choice: "px_1", customer_list_choice: "cold_prospecting" },
    }));
    expect(notes.find((n) => n.key === "no_past_buyer_exclusion")).toBeUndefined();
  });

  it("no_past_buyer_exclusion does NOT fire when the user picked an uploaded list (not cold prospecting)", () => {
    const notes = buildDecisionNotes(notesCtx({
      meta: { pixels: [{ id: "px_1" }], audiences: [] },
      userInputs: { pixel_id_choice: "px_1", customer_list_choice: "aud_some_list" },
    }));
    expect(notes.find((n) => n.key === "no_past_buyer_exclusion")).toBeUndefined();
  });
});
