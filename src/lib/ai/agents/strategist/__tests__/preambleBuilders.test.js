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

  it("offers a generic 'pick a different product' lever without naming SKUs", () => {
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
    expect(result.preamble).toContain("Pick a different product");
    // The catalog is no longer pre-loaded, so no specific alternative SKU is named.
    expect(result.preamble).not.toContain("Snowboard B");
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
  // Helper: build a decision_context + working_draft pair that makes
  // buildDecisionNotes produce known notes. The new emit preamble shape reads
  // decision_context to bucket notes into critical-blockers vs things-to-know.
  function emitFixture({ has_meta = true, has_pixel = true, customer_list_choice = "cold_prospecting", audiences = [], extraPrimary = {} } = {}) {
    return {
      workingDraft: makeDraft({
        user_inputs: {
          pixel_id_choice: has_pixel ? "1111" : null,
          customer_list_choice,
          budget_intent: { amount_cents: 50000, period: "daily", duration_days: 7 },
        },
        blot_decisions: {
          decision_context: {
            recommendation: {
              primary_path: {
                objective: "OUTCOME_SALES",
                target_cpa_cents: 12600,
                break_even_cpa_cents: 18000,
                expected_outcome: { projected_cpa_cents: 15000 },
                ...extraPrimary,
              },
            },
            feasibility: { retention_ad_set_viable: false },
          },
        },
      }),
      contextSnapshot: makeContext({
        meta: { pixels: has_pixel ? [{ id: "1111" }] : [], audiences },
        setup_state: { has_meta, has_shopify: true, product_count: 2 },
      }),
    };
  }

  it("clean plan (no blockers) emits a one-line ready + chat invite — no summary or things-to-know prose", () => {
    // Has Meta, has pixel, has a usable past-buyer list on the account → all
    // four decision-note triggers miss. Result is the tightest briefing.
    const { workingDraft, contextSnapshot } = emitFixture({
      audiences: [{
        id: "aud-1", status: "uploaded", meta_match_count: 5000,
        meta_delivery_status: 200, meta_operation_status: 200, meta_match_count_is_floor: false,
        past_customers_audience_id: "syn",
      }],
    });
    const result = buildSyntheticTriggerResponse({
      phase: "emit", justSubmittedCardType: "budget_schedule",
      workingDraft, contextSnapshot,
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { stated_daily_cents: 50000 },
      planEmitted: true,
    });
    expect(result.preamble).toContain("Plan ready below.");
    expect(result.preamble).toContain("Ask any questions or make changes directly in chat");
    // Summary line gone — no industry/product/margin/audience/daily prose.
    expect(result.preamble).not.toContain("Based on what I gathered");
    expect(result.preamble).not.toContain("Fitness & Sports Equipment");
    expect(result.preamble).not.toContain("Snowboard A");
    expect(result.preamble).not.toContain("$500/day");
    // No blocker / things-to-know sections.
    expect(result.preamble).not.toContain("blocking the push to Meta");
    expect(result.preamble).not.toContain("worth flagging");
  });

  it("surfaces no_meta_connection in the critical-blockers section with the closing 'connect what's missing' nudge", () => {
    const { workingDraft, contextSnapshot } = emitFixture({ has_meta: false, has_pixel: false });
    const result = buildSyntheticTriggerResponse({
      phase: "emit", justSubmittedCardType: "budget_schedule",
      workingDraft, contextSnapshot,
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { stated_daily_cents: 50000 },
      planEmitted: true,
    });
    expect(result.preamble).toContain("Plan ready below.");
    expect(result.preamble).toContain("blocking the push to Meta");
    expect(result.preamble).toContain("Meta ad account isn't connected");
    expect(result.preamble).toContain("Ask questions or make changes in chat");
    expect(result.preamble).toContain("connect what's missing before pushing to Meta");
  });

  it("surfaces pixel_required_missing as a critical blocker when Meta is connected but no pixel is set", () => {
    const { workingDraft, contextSnapshot } = emitFixture({ has_meta: true, has_pixel: false });
    const result = buildSyntheticTriggerResponse({
      phase: "emit", justSubmittedCardType: "budget_schedule",
      workingDraft, contextSnapshot,
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { stated_daily_cents: 50000 },
      planEmitted: true,
    });
    // Detail text — title is only used internally for severity routing.
    expect(result.preamble).toContain("A pixel");
    expect(result.preamble).toContain("tracking snippet");
    expect(result.preamble).toContain("blocking the push to Meta");
  });

  it("surfaces BOTH Meta and pixel blockers when both are missing on a Sales objective", () => {
    // Founder needs to see every required-but-missing integration up front.
    // Pre-fix the pixel note was hidden behind an else-if on has_meta and
    // never surfaced when Meta was also disconnected.
    const { workingDraft, contextSnapshot } = emitFixture({ has_meta: false, has_pixel: false });
    const result = buildSyntheticTriggerResponse({
      phase: "emit", justSubmittedCardType: "budget_schedule",
      workingDraft, contextSnapshot,
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { stated_daily_cents: 50000 },
      planEmitted: true,
    });
    expect(result.preamble).toContain("2 things blocking the push to Meta");
    expect(result.preamble).toContain("Meta ad account isn't connected");
    expect(result.preamble).toContain("A pixel");
    expect(result.preamble).toContain("tracking snippet");
    expect(result.preamble).toContain("connect what's missing before pushing to Meta");
  });

  it("does NOT surface profitability_gap in chat — soft notes live on the plan panel now", () => {
    // expected_cpa $250 vs break_even $180 → $70 short per sale. Pre-change
    // this fired into a "things to know" section; now the briefing stays
    // clean and the user reads the gap on the plan panel.
    const { workingDraft, contextSnapshot } = emitFixture({
      audiences: [{
        id: "aud-1", status: "uploaded", meta_match_count: 5000,
        meta_delivery_status: 200, meta_operation_status: 200, meta_match_count_is_floor: false,
        past_customers_audience_id: "syn",
      }],
      extraPrimary: { expected_outcome: { projected_cpa_cents: 25000 }, break_even_cpa_cents: 18000 },
    });
    const result = buildSyntheticTriggerResponse({
      phase: "emit", justSubmittedCardType: "budget_schedule",
      workingDraft, contextSnapshot,
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { stated_daily_cents: 50000 },
      planEmitted: true,
    });
    expect(result.preamble).toContain("Plan ready below.");
    expect(result.preamble).not.toContain("worth flagging");
    expect(result.preamble).not.toContain("$70");
    expect(result.preamble).not.toContain("blocking the push to Meta");
  });

  it("renders only the blocker section when blockers + soft notes both fire — soft notes stay off-chat", () => {
    const { workingDraft, contextSnapshot } = emitFixture({ has_meta: false, has_pixel: false });
    const result = buildSyntheticTriggerResponse({
      phase: "emit", justSubmittedCardType: "budget_schedule",
      workingDraft, contextSnapshot,
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { stated_daily_cents: 50000 },
      planEmitted: true,
    });
    expect(result.preamble).toContain("blocking the push to Meta");
    expect(result.preamble).toContain("Meta ad account isn't connected");
    expect(result.preamble).not.toContain("worth flagging");
    expect(result.preamble).not.toContain("No customer list is set");
  });

  it("falls back to the short 'Plan generated' preamble when planEmitted is false (fused-emit failed)", () => {
    const { workingDraft, contextSnapshot } = emitFixture();
    const result = buildSyntheticTriggerResponse({
      phase: "emit", justSubmittedCardType: "budget_schedule",
      workingDraft, contextSnapshot,
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { stated_daily_cents: 50000 },
      planEmitted: false,
    });
    expect(result.preamble).toContain("Plan generated");
    expect(result.preamble).toContain("campaign card");
    expect(result.preamble).not.toContain("Based on what I gathered");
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
