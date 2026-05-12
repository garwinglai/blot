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
    expect(result.reviewCardData).toBeUndefined();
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

describe("buildSyntheticTriggerResponse — plan_review phase", () => {
  it("emits review preamble with budget + optimization event and review_card_data", () => {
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
    expect(result.preamble).toContain("Plan ready for your review");
    expect(result.preamble).toContain("$383/day");
    expect(result.preamble).toContain("ADD_TO_CART");
    expect(result.preamble).toContain("commit");
    expect(result.reviewCardData).toBeTruthy();
    expect(result.reviewCardData.working_draft).toEqual(draft);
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

  it("omits opt event from preamble when neither source has it", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "plan_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { stated_daily_cents: 38300 },
    });
    expect(result.preamble).toContain("$383/day");
    expect(result.preamble).toContain("Plan ready for your review");
    expect(result.reviewCardData).toBeTruthy();
  });

  it("omits budget from preamble when missing", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "plan_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: {},
    });
    expect(result.preamble).toContain("Plan ready for your review");
    expect(result.preamble).not.toContain("$");
    expect(result.reviewCardData).toBeTruthy();
  });
});

describe("buildSyntheticTriggerResponse — emit phase", () => {
  it("returns empty preamble (defensive: synthetic should never reach emit)", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "emit",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: null,
    });
    expect(result.preamble).toBe("");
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
