/**
 * request_intake_card safety rail tests.
 *
 * Two guards live in the tool's execute(): the existing sub_niche guard and
 * the new already-filled guard (added Phase 1 of the intake-conversation
 * refactor). These tests pin both — if either guard breaks, the LLM can
 * loop on filled cards (already-filled) or surface compliance UI in the
 * wrong industries (sub_niche).
 *
 * The tool's execute fn takes ({ card_type, product_id, reason, chat_reasoning })
 * and reads ctx.workingDraft + ctx.contextSnapshot. We exercise it directly.
 */

import { describe, it, expect } from "vitest";
import { createIntakeCardTools } from "../requestIntakeCard";

function makeTool(ctx) {
  return createIntakeCardTools(ctx).request_intake_card;
}

const VALID_CHAT_REASONING = "Strategist explanation that's long enough to satisfy the schema's minimum length requirement.";

describe("request_intake_card — already-filled guard", () => {
  it("rejects budget_schedule when budget_intent is already confirmed", async () => {
    const tool = makeTool({
      workingDraft: {
        user_inputs: {
          product_id_choice: "p1",
          budget_intent: { confirmed_at: "2026-05-19T00:00:00Z", daily_cents: 5000 },
        },
      },
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "budget_schedule",
        reason: "Need to size the budget",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(false);
    expect(result.error).toBe("field_already_filled");
    expect(result.message).toMatch(/Budget is already filled/);
    // Points the LLM at the actual next field (Audience).
    expect(result.message).toMatch(/Next required: Audience/);
    expect(result.message).toMatch(/card_type="customer_list"/);
  });

  it("rejects product_pick when product_id_choice is set", async () => {
    const tool = makeTool({
      workingDraft: { user_inputs: { product_id_choice: "p1" } },
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "product_pick",
        reason: "Pick a product",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(false);
    expect(result.error).toBe("field_already_filled");
    expect(result.message).toMatch(/Product is already filled/);
    // Next required after product is audience (customer_list).
    expect(result.message).toMatch(/card_type="customer_list"/);
  });

  it("when every required field is filled, message tells LLM to propose the plan instead", async () => {
    const tool = makeTool({
      workingDraft: {
        user_inputs: {
          product_id_choice: "p1",
          budget_intent: { confirmed_at: "x" },
          customer_list_choice: "cold_prospecting",
          geo_intent: { country_code: "US" },
        },
      },
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "budget_schedule",
        reason: "Re-do budget",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(false);
    expect(result.error).toBe("field_already_filled");
    expect(result.message).toMatch(/propose_plan_document/);
  });

  it("passes through to success when the card's field is NOT filled", async () => {
    const tool = makeTool({
      workingDraft: { user_inputs: { product_id_choice: "p1" } },
      // No industry → sub_niche guard would also reject; pick a non-gated card.
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "budget_schedule",
        product_id: "p1",
        reason: "Set the budget",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(true);
    expect(result.intake_card_request.card_type).toBe("budget_schedule");
  });

  it("skips the already-filled guard for non-schema cards (catalog)", async () => {
    // catalog is a SOFT upgrade card — not in INTAKE_FIELDS. The guard
    // should skip it entirely so SOFT cards stay surface-able anytime.
    const tool = makeTool({
      workingDraft: {
        user_inputs: {
          product_id_choice: "p1",
          budget_intent: { confirmed_at: "x" },
          customer_list_choice: "cold_prospecting",
          geo_intent: { country_code: "US" },
        },
      },
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "catalog",
        reason: "Connect catalog for richer creative",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(true);
    expect(result.intake_card_request.card_type).toBe("catalog");
  });

  it("skips the already-filled guard for legacy aliases (budget / schedule)", async () => {
    // Legacy aliases don't reverse-map via fieldForCard (only budget_schedule
    // does). They predate the merged card and route to the same UI but bypass
    // the schema-based guard. Behavior preserved for in-flight conversations.
    const tool = makeTool({
      workingDraft: {
        user_inputs: { budget_intent: { confirmed_at: "x", daily_cents: 5000 } },
      },
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "budget",
        reason: "Legacy budget card",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    // Should succeed (no guard rejection) since "budget" is a legacy alias.
    expect(result.ok).toBe(true);
  });

  it("handles missing ctx.workingDraft gracefully (treats inputs as empty)", async () => {
    const tool = makeTool({}); // no workingDraft

    const result = JSON.parse(
      await tool.execute({
        card_type: "product_pick",
        reason: "Pick a product",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    // No workingDraft → no fields filled → guard doesn't fire → success.
    expect(result.ok).toBe(true);
  });
});

describe("request_intake_card — already-pending guard", () => {
  // Dogfood scenario: user submits audience, synthetic trigger surfaces
  // budget card. User then asks "what do you recommend?" in chat. LLM
  // (helpfully) calls request_intake_card for budget_schedule AGAIN — a
  // duplicate above-the-prose card pops up. This guard rejects the
  // duplicate and tells the LLM to reference the existing card instead.

  it("rejects when same card_type is pending in the latest assistant message", async () => {
    const tool = makeTool({
      workingDraft: { user_inputs: { product_id_choice: "p1" } },
      latestPendingIntakeCardType: "budget_schedule",
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "budget_schedule",
        reason: "Re-surface budget after user asked for a recommendation",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(false);
    expect(result.error).toBe("card_already_pending");
    // The rejection message must teach the LLM what to do instead.
    expect(result.message).toMatch(/already pending/);
    expect(result.message).toMatch(/Do NOT call request_intake_card again/);
    expect(result.message).toMatch(/card above/);
    expect(result.message).toMatch(/Resume on the planning pill/);
    // Must explicitly forbid the "card below" framing that produced the bug.
    expect(result.message).toMatch(/Do not say "card below\."/);
  });

  it("collapses budget/schedule aliases to budget_schedule for the comparison", async () => {
    // Legacy alias "budget" should still trigger the pending guard when
    // budget_schedule is the pending card. Without alias collapsing, the
    // LLM could bypass the guard by calling the legacy name.
    const tool = makeTool({
      workingDraft: { user_inputs: { product_id_choice: "p1" } },
      latestPendingIntakeCardType: "budget_schedule",
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "budget", // legacy alias
        reason: "Try the legacy alias",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(false);
    expect(result.error).toBe("card_already_pending");
  });

  it("does NOT reject when card_type differs from pending", async () => {
    // Customer_list pending; LLM correctly moves on to budget. Should pass.
    const tool = makeTool({
      workingDraft: { user_inputs: { product_id_choice: "p1" } },
      latestPendingIntakeCardType: "customer_list",
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "budget_schedule",
        reason: "Move forward to budget",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(true);
  });

  it("does NOT reject when no card is pending", async () => {
    // No prior intake_card_request in history → ctx has null. Tool succeeds.
    const tool = makeTool({
      workingDraft: { user_inputs: { product_id_choice: "p1" } },
      // latestPendingIntakeCardType omitted (undefined)
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "budget_schedule",
        reason: "Fresh request, nothing pending",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(true);
  });

  it("also gates product_pricing duplicates (no schema field, but pending guard applies)", async () => {
    // product_pricing has no INTAKE_FIELDS entry so the already-filled
    // guard skips it. The pending guard fills that gap — pricing card
    // duplicates would otherwise sneak through.
    const tool = makeTool({
      workingDraft: { user_inputs: { product_id_choice: "p1" } },
      latestPendingIntakeCardType: "product_pricing",
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "product_pricing",
        product_id: "p1",
        reason: "Try to resurface pricing",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(false);
    expect(result.error).toBe("card_already_pending");
  });
});

describe("request_intake_card — sub_niche guard (existing behavior preserved)", () => {
  it("rejects sub_niche when industry has no Special Ad Category definition", async () => {
    const tool = makeTool({
      workingDraft: { user_inputs: { product_id_choice: "p1" } },
      contextSnapshot: { business: { industry: "Sporting Goods" } },
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "sub_niche",
        reason: "Pick a sub-niche",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(false);
    expect(result.error).toBe("sub_niche_not_applicable");
  });
});
