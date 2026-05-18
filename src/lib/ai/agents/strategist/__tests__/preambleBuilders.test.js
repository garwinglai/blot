/**
 * Unit tests for preambleBuilders.
 *
 * Each builder is dispatched by derived phase. Tests cover:
 *   - Output shape (preamble + appropriate surfacing payload)
 *   - Preamble cites real values from inputs (not placeholders)
 *   - Defensive fallbacks when state is incomplete
 *   - No "I hit a snag" / "I can't recommend" banned phrases
 */

import { describe, it, expect } from "vitest";
import { buildSyntheticTriggerResponse } from "../syntheticTrigger/preambleBuilders";

// Minimal context fixture — shared across tests, customized per scenario.
function makeContext(overrides = {}) {
  return {
    business: {
      name: "Blot Shop",
      industry: "Fitness & Sports Equipment",
      products: [
        { id: "prod-1", name: "Snowboard A", price_cents: 75000, aov_cents: 90000, margin_pct: 20 },
        { id: "prod-2", name: "Snowboard B", price_cents: 50000, aov_cents: 50000, margin_pct: 35 },
      ],
      ...(overrides.business || {}),
    },
    meta: {
      pixel_id: "1111",
      audiences: [{ id: "aud-1", name: "Past buyers" }],
      ...(overrides.meta || {}),
    },
    ...overrides,
  };
}

function makeDraft(overrides = {}) {
  return {
    user_inputs: {
      product_id_choice: "prod-1",
      geo_intent: { countries: ["US"] },
      pixel_id_choice: "1111",
      customer_list_choice: "cold_prospecting",
      ...(overrides.user_inputs || {}),
    },
    blot_decisions: {
      ...(overrides.blot_decisions || {}),
    },
  };
}

describe("buildSyntheticTriggerResponse — gather phase", () => {
  it("acknowledges the submitted card and surfaces the next gap card", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "gather",
      justSubmittedCardType: "customer_list",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [{ field: "budget", reason: "No budget set" }], soft: [], info: [] },
      budgetRec: null,
    });
    expect(result.preamble).toContain("Audience locked in");
    expect(result.preamble).toContain("your budget and timeline");
    expect(result.intakeCardRequest).toBeTruthy();
    expect(result.intakeCardRequest.card_type).toBe("budget_schedule");
  });

  it("maps pricing-related gap fields to product_pricing card", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "gather",
      justSubmittedCardType: "product_pick",
      workingDraft: makeDraft({ user_inputs: { product_id_choice: "prod-1" } }),
      contextSnapshot: makeContext(),
      gaps: { hard: [{ field: "margin_pct", reason: "Margin missing" }], soft: [], info: [] },
      budgetRec: null,
    });
    expect(result.intakeCardRequest.card_type).toBe("product_pricing");
    expect(result.preamble).toContain("Product locked in");
  });

  it("falls back gracefully when no hard gap is present", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "gather",
      justSubmittedCardType: "geo",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: null,
    });
    expect(result.preamble).toContain("Geo locked in");
    expect(result.intakeCardRequest).toBeUndefined();
  });

  it("falls back when gap field has no card_type mapping", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "gather",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [{ field: "unmapped_field", reason: "..." }], soft: [], info: [] },
      budgetRec: null,
    });
    expect(result.preamble).toContain("Budget set");
    expect(result.preamble).toContain("unmapped_field");
    expect(result.intakeCardRequest).toBeUndefined();
  });

  // Regression: when synthetic-trigger surfaces budget_schedule with a real
  // budget recommendation, the preamble must include the [[FUNNEL_CARD]]
  // marker AND cite the call + math + schedule. Previously this path emitted
  // only "X locked in. Next: your budget and timeline." (46 chars), and the
  // funnel card data was never attached to message metadata. Both sides of
  // the contract must hold for consistency with the LLM path.
  it("emits full budget+schedule prose with funnel marker when budget_schedule surfaces with funnel data", () => {
    const budgetRec = {
      projected_cpa_cents: 22300,         // $223
      recommended_daily_cents: 159300,    // $1,593/day
      break_even_cpa_cents: 18000,
      projected_source: "funnel_estimator_sourced",
      funnel_estimate: {
        cpm_cents: { low: 1200, high: 2700 },
        ctr_pct: { low: 0.6, high: 1.9 },
        cvr_pct: { low: 0.4, high: 2.2 },
      },
      projected_cpa_range_cents: { low: 9900, high: 22300 },
    };
    const budgetStrategy = {
      recommended_daily_cents: 159300,
      recommended_duration_days: 7,
      kill_cpa_cents: 18000,
      kill_at_day: 3,
      refresh_if_conversions_below: 20,
      refresh_at_day: 5,
      scale_if_cpa_below_cents: 15600,
      scale_at_day: 5,
    };
    const result = buildSyntheticTriggerResponse({
      phase: "gather",
      justSubmittedCardType: "geo",
      workingDraft: makeDraft({ user_inputs: { product_id_choice: "prod-1" } }),
      contextSnapshot: makeContext(),
      gaps: { hard: [{ field: "budget", reason: "No budget set" }], soft: [], info: [] },
      budgetRec,
      budgetStrategy,
    });
    // Receipt + full budget prose in the new business-language voice. The
    // composer was rewritten to drop "Recommended" headers / "Why 7 days"
    // duration subsections / "learning phase" mechanics — those phrases are
    // explicitly banned now (see HARD-BANNED phrases in systemPrompt).
    expect(result.preamble).toContain("Geo locked in");
    expect(result.preamble).toContain("I'd start at");          // call lede
    expect(result.preamble).toContain("$1,593/day");            // recommended daily
    expect(result.preamble).toContain("7 days");                // duration inline
    expect(result.preamble).toContain("Snowboard A");           // product named
    expect(result.preamble).toContain("$223 cost per customer"); // labeled number
    expect(result.preamble).toContain("[[FUNNEL_CARD]]");       // marker for frontend
    // Profitability surfaces inline. Projected $223 > break-even $180, so the
    // UNPROFITABLE branch fires — "Worth flagging" lede + "$ per sale" loss.
    expect(result.preamble).toContain("break-even");
    expect(result.preamble).toContain("$180");
    expect(result.preamble).toContain("Worth flagging");
    // Banned mechanical phrases must NOT appear:
    expect(result.preamble).not.toContain("learning phase");
    expect(result.preamble).not.toContain("50 paying customers");
    expect(result.preamble).not.toContain("math floor");
    expect(result.preamble).not.toContain("Why 7 days");        // no subsection headers
    // Third-person Blot self-reference is banned — Blot speaks as "I".
    expect(result.preamble).not.toMatch(/\bBlot scales\b|\bBlot stops\b|\bBlot kills\b/);
    // Checkpoint bullets explicitly removed — operational mechanics shouldn't
    // be exposed to founders at intake time.
    expect(result.preamble).not.toContain("Day 3 — kill");
    expect(result.preamble).not.toContain("kill check");
    expect(result.preamble).not.toContain("scale check");
    // Card request still surfaces so the frontend renders the input card too
    expect(result.intakeCardRequest.card_type).toBe("budget_schedule");
  });

  it("omits [[FUNNEL_CARD]] marker when funnel estimator did not fire", () => {
    const budgetRec = {
      projected_cpa_cents: 4200,
      recommended_daily_cents: 30000,
      break_even_cpa_cents: 18000,
      projected_source: "calibrated_meta_history",
      funnel_estimate: null,  // calibrated path — no funnel data
    };
    const budgetStrategy = {
      recommended_daily_cents: 30000,
      recommended_duration_days: 7,
      kill_cpa_cents: 18000,
      kill_at_day: 3,
      refresh_if_conversions_below: 20,
      refresh_at_day: 5,
      scale_if_cpa_below_cents: 2940,
      scale_at_day: 5,
    };
    const result = buildSyntheticTriggerResponse({
      phase: "gather",
      justSubmittedCardType: "geo",
      workingDraft: makeDraft({ user_inputs: { product_id_choice: "prod-1" } }),
      contextSnapshot: makeContext(),
      gaps: { hard: [{ field: "budget", reason: "No budget set" }], soft: [], info: [] },
      budgetRec,
      budgetStrategy,
    });
    // No funnel data → no marker (prevents orphan marker the frontend
    // would strip but render no card for).
    expect(result.preamble).not.toContain("[[FUNNEL_CARD]]");
    // Call + math beats still present in the new business-language voice.
    expect(result.preamble).toContain("I'd start at");
    expect(result.preamble).toContain("$300/day");
    expect(result.preamble).toContain("break-even");          // profitability inline
    expect(result.preamble).not.toContain("Day 3 — kill");    // no mechanical bullets
    expect(result.preamble).not.toContain("Why 7 days");      // no subsection header
    expect(result.preamble).not.toContain("learning phase");  // banned mechanics
  });
});

describe("buildSyntheticTriggerResponse — warnings_review phase", () => {
  it("articulates profitability warning with real numbers", () => {
    const budgetRec = {
      projected_cpa_cents: 25000,    // $250
      break_even_cpa_cents: 18000,   // $180
      aov_cents: 90000,              // $900
      margin_pct: 20,
    };
    const result = buildSyntheticTriggerResponse({
      phase: "warnings_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec,
    });
    expect(result.preamble).toContain("$250");          // projected
    expect(result.preamble).toContain("$180");          // break-even
    expect(result.preamble).toContain("$70");           // loss/sale
    expect(result.preamble).toContain("Heads up");
    expect(result.intakeCardRequest).toBeUndefined();
  });

  it("offers a catalog alternative with higher margin", () => {
    const budgetRec = {
      projected_cpa_cents: 25000,
      break_even_cpa_cents: 18000,
      aov_cents: 90000,
      margin_pct: 20,
    };
    const result = buildSyntheticTriggerResponse({
      phase: "warnings_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft({ user_inputs: { product_id_choice: "prod-1" } }),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec,
    });
    expect(result.preamble).toContain("Snowboard B"); // alternative SKU
  });

  it("falls back to generic message when budgetRec is incomplete", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "warnings_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { aov_cents: 90000 },   // missing CPA fields
    });
    expect(result.preamble.toLowerCase()).toContain("heads up");
    expect(result.preamble.toLowerCase()).toContain("break-even");
  });
});

describe("buildSyntheticTriggerResponse — plan_review fallback (fused-emit failed)", () => {
  // Fused emit in runSyntheticTrigger flips phase to "emit" before this
  // dispatcher runs on the happy path. The plan_review branch only fires
  // when fused emit fails — preamble just confirms the plan + asks for
  // "commit"; no review_card_data is returned any more.
  it("emits plan-ready preamble with budget + optimization event when proposed_plan exists", () => {
    const budgetRec = {
      stated_daily_cents: 38300,         // $383
      recommended_daily_cents: 38265,
      projected_cpa_cents: 5357,
      break_even_cpa_cents: 18000,
      aov_cents: 90000,
      margin_pct: 20,
    };
    const draft = makeDraft({
      blot_decisions: {
        proposed_plan: {
          campaigns: [{ ad_sets: [{ optimization_event: "ADD_TO_CART" }] }],
        },
      },
    });
    const result = buildSyntheticTriggerResponse({
      phase: "plan_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: draft,
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec,
    });
    expect(result.preamble).toContain("Budget set");
    expect(result.preamble).toContain("Plan ready");
    expect(result.preamble).toContain("$383/day");
    expect(result.preamble).toContain("ADD_TO_CART");
    expect(result.preamble).toContain("commit");
    expect(result.reviewCardData).toBeUndefined();
  });

  it("falls back to decision_context optimization event when proposed_plan missing", () => {
    const draft = makeDraft({
      blot_decisions: {
        decision_context: {
          recommendation: {
            primary_path: { optimization_event: "PURCHASE" },
          },
        },
      },
    });
    const result = buildSyntheticTriggerResponse({
      phase: "plan_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: draft,
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { stated_daily_cents: 38300 },
    });
    expect(result.preamble).toContain("PURCHASE");
  });

  it("omits opt event when neither source has it", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "plan_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { stated_daily_cents: 38300 },
    });
    expect(result.preamble).toContain("$383/day");
    expect(result.preamble).toContain("Plan ready");
  });

  it("omits budget when missing", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "plan_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: {},
    });
    expect(result.preamble).toContain("Plan ready");
    expect(result.preamble).not.toContain("$");
  });
});

describe("buildSyntheticTriggerResponse — emit phase", () => {
  it("emits a Plan ready handoff with budget + optimization event when planEmitted is true", () => {
    const draft = makeDraft({
      blot_decisions: {
        proposed_plan: {
          campaigns: [{ ad_sets: [{ optimization_event: "ADD_TO_CART" }] }],
        },
      },
    });
    const result = buildSyntheticTriggerResponse({
      phase: "emit",
      justSubmittedCardType: "budget_schedule",
      workingDraft: draft,
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { stated_daily_cents: 38300 },
      planEmitted: true,
    });
    expect(result.preamble).toContain("Plan ready");
    expect(result.preamble).toContain("$383/day");
    expect(result.preamble).toContain("ADD_TO_CART");
    expect(result.preamble).toContain("campaign card");
  });
});

describe("buildSyntheticTriggerResponse — banned phrases", () => {
  it("never produces 'I hit a snag' on any phase", () => {
    const phases = ["gather", "warnings_review", "plan_review", "emit"];
    for (const phase of phases) {
      const result = buildSyntheticTriggerResponse({
        phase,
        justSubmittedCardType: "budget_schedule",
        workingDraft: makeDraft(),
        contextSnapshot: makeContext(),
        gaps: { hard: [], soft: [], info: [] },
        budgetRec: { projected_cpa_cents: 25000, break_even_cpa_cents: 18000, aov_cents: 90000, margin_pct: 20 },
      });
      expect(result.preamble.toLowerCase()).not.toContain("i hit a snag");
      expect(result.preamble.toLowerCase()).not.toContain("i can't recommend");
    }
  });
});
