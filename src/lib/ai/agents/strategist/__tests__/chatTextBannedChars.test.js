/**
 * Lint test — every chat-text builder routes through voice primitives and
 * therefore never emits banned characters (em dash, en dash, semicolon,
 * tilde, ellipsis, curly quotes) in user-facing output.
 *
 * If this test fails after you add or edit a builder, the fix is to call
 * the relevant primitive from src/lib/ai/shared/voicePrimitives.js (which
 * runs stripBanned on inputs) rather than hand-rolling the string. Adding
 * a new chat-text builder? Also add it to BUILDERS_UNDER_TEST below so
 * future drift gets caught.
 *
 * This is a runtime check, not a static analysis. It catches the cases that
 * actually matter (banned chars in the bytes sent to chat) without false
 * positives on banned chars in doc comments or prompt instructions.
 *
 * Coverage notes — other chat-text emitters protected at source:
 *   - intakeConversation/runIntakeTurn.js fallbackProse + reasonForCard wrap
 *     their returns in stripBanned() directly. No test here because they're
 *     internal to the module, but the primitive call IS the guard.
 *   - app/api/chat/stream/streamHandler.js has one hardcoded error fallback
 *     string. Single literal, low drift risk, not tested.
 */

import { describe, it, expect } from "vitest";
import { composeProfitabilityResponse } from "../sharedHelpers";
import { buildSyntheticTriggerResponse } from "../syntheticTrigger/preambleBuilders";

// Single regex used by every assertion. Mirrors the BANNED_CHARS set in
// voicePrimitives.js — keep in sync if either side adds a character.
const BANNED_CHARS_RE = /[—–;~…“”‘’]/;

function assertNoBannedChars(output, label) {
  const match = output && output.match(BANNED_CHARS_RE);
  if (match) {
    throw new Error(
      `${label} emitted banned character "${match[0]}" at index ${match.index}.\n` +
      `  Snippet: ...${output.slice(Math.max(0, match.index - 30), match.index + 30)}...\n` +
      `  Fix: route the offending string through voicePrimitives (stripBanned runs on inputs).`,
    );
  }
}

// ── composeProfitabilityResponse ──────────────────────────────────────────

describe("composeProfitabilityResponse — no banned chars in output", () => {
  const baseRec = {
    projected_cpa_cents: 25000,
    break_even_cpa_cents: 18000,
    aov_cents: 90000,
    margin_pct: 20,
  };

  const baseProduct = { id: "p1", name: "Snowboard A" };

  const baseProducts = [
    baseProduct,
    { id: "p2", name: "Snowboard B", aov_cents: 50000, margin_pct: 35 },
    { id: "p3", name: "Wax Kit", aov_cents: 4000, margin_pct: 60 },
  ];

  it("with catalog alternatives + bundle candidate", () => {
    const out = composeProfitabilityResponse({
      rec: baseRec, product: baseProduct, products: baseProducts,
    });
    assertNoBannedChars(out, "composeProfitabilityResponse [base]");
    expect(out).toContain("Heads up");
  });

  it("without alternatives (catalog is just the chosen product)", () => {
    const out = composeProfitabilityResponse({
      rec: baseRec, product: baseProduct, products: [baseProduct],
    });
    assertNoBannedChars(out, "composeProfitabilityResponse [no alternatives]");
  });

  it("with empty catalog", () => {
    const out = composeProfitabilityResponse({
      rec: baseRec, product: baseProduct, products: [],
    });
    assertNoBannedChars(out, "composeProfitabilityResponse [empty catalog]");
  });

  it("with zero margin (edge case)", () => {
    const out = composeProfitabilityResponse({
      rec: { ...baseRec, margin_pct: 0 }, product: baseProduct, products: baseProducts,
    });
    assertNoBannedChars(out, "composeProfitabilityResponse [zero margin]");
  });
});

// ── buildSyntheticTriggerResponse (5 phases) ──────────────────────────────

describe("buildSyntheticTriggerResponse — no banned chars in output", () => {
  function makeContext() {
    return {
      business: {
        industry: "Fitness",
        products: [{ id: "p1", name: "Snowboard A", aov_cents: 90000, margin_pct: 20 }],
      },
      meta: { audiences: [] },
      setup_state: { has_meta: true, has_shopify: true, product_count: 1 },
    };
  }

  function makeDraft(overrides = {}) {
    return {
      user_inputs: {
        product_id_choice: "p1",
        customer_list_choice: "cold_prospecting",
        budget_intent: { amount_cents: 50000, period: "daily", duration_days: 7 },
        ...(overrides.user_inputs || {}),
      },
      blot_decisions: {
        decision_context: {
          recommendation: {
            primary_path: {
              objective: "OUTCOME_SALES",
              target_cpa_cents: 12600,
              break_even_cpa_cents: 18000,
              expected_outcome: { projected_cpa_cents: 15000 },
            },
          },
          feasibility: { retention_ad_set_viable: false },
        },
        ...(overrides.blot_decisions || {}),
      },
    };
  }

  const budgetRec = {
    projected_cpa_cents: 25000,
    break_even_cpa_cents: 18000,
    aov_cents: 90000,
    margin_pct: 20,
    stated_daily_cents: 50000,
    recommended_daily_cents: 30000,
  };

  it("warnings_review phase", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "warnings_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec,
    });
    assertNoBannedChars(result.preamble, "warnings_review preamble");
  });

  it("warnings_review fallback (incomplete budgetRec)", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "warnings_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec: { aov_cents: 90000 },
    });
    assertNoBannedChars(result.preamble, "warnings_review fallback preamble");
  });

  it("recommendations_review phase", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "recommendations_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec,
    });
    assertNoBannedChars(result.preamble, "recommendations_review preamble");
  });

  it("plan_review fallback with budget + opt event", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "plan_review",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft({
        blot_decisions: { proposed_plan: { campaigns: [{ ad_sets: [{ optimization_event: "PURCHASE" }] }] } },
      }),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec,
    });
    assertNoBannedChars(result.preamble, "plan_review preamble");
  });

  it("emit phase clean (no blockers)", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "emit",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec,
      planEmitted: true,
    });
    assertNoBannedChars(result.preamble, "emit clean preamble");
  });

  it("emit phase with blockers (Meta + pixel missing)", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "emit",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: { ...makeContext(), setup_state: { has_meta: false, has_shopify: true, product_count: 1 } },
      gaps: { hard: [], soft: [], info: [] },
      budgetRec,
      planEmitted: true,
    });
    assertNoBannedChars(result.preamble, "emit-with-blockers preamble");
  });

  it("emit fallback (planEmitted=false)", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "emit",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec,
      planEmitted: false,
    });
    assertNoBannedChars(result.preamble, "emit fallback preamble");
  });

  it("defensive 'Got it' fallback for unknown phase", () => {
    const result = buildSyntheticTriggerResponse({
      phase: "unknown_phase",
      justSubmittedCardType: "budget_schedule",
      workingDraft: makeDraft(),
      contextSnapshot: makeContext(),
      gaps: { hard: [], soft: [], info: [] },
      budgetRec,
    });
    assertNoBannedChars(result.preamble, "defensive fallback preamble");
  });
});
