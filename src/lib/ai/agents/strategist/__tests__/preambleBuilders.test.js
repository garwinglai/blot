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

// Gather-phase tests were removed in Phase 3 of the intake-conversation
// refactor — runSyntheticTrigger now branches to runIntakeTurn for the
// gather phase BEFORE this dispatcher runs. runIntakeTurn's own tests
// pin gather behavior end-to-end (src/lib/ai/agents/blot/intakeConversation
// /__tests__). The dispatcher's gather branch is defensive-only.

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
