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
    // Budget is conversational now — the guard points at set_budget, not a card.
    expect(result.message).toMatch(/set_budget/);
  });

  it("rejects a budget card request and redirects to set_budget (budget is conversational)", async () => {
    const tool = makeTool({ workingDraft: { user_inputs: { product_id_choice: "p1" } } });
    for (const card_type of ["budget_schedule", "budget", "schedule"]) {
      const result = JSON.parse(
        await tool.execute({ card_type, reason: "Set the budget", chat_reasoning: VALID_CHAT_REASONING })
      );
      expect(result.ok).toBe(false);
      expect(result.error).toBe("budget_is_conversational");
      expect(result.message).toMatch(/set_budget/);
      expect(result.message).toMatch(/no budget card/i);
    }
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
        card_type: "product_pick",
        reason: "Re-pick product",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(false);
    expect(result.error).toBe("field_already_filled");
    expect(result.message).toMatch(/propose_plan_document/);
  });

  it("passes through to success when the card's field is NOT filled", async () => {
    const tool = makeTool({
      workingDraft: { user_inputs: {} }, // nothing picked yet
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "product_pick",
        reason: "Pick the product to advertise",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(true);
    expect(result.intake_card_request.card_type).toBe("product_pick");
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
  // Dogfood scenario: a product card is already pending and the user asks a
  // question in chat. The LLM (helpfully) re-requests the same card — a
  // duplicate above-the-prose card pops up. This guard rejects the duplicate
  // and tells the LLM to reference the existing card instead. (product_pricing
  // has no INTAKE_FIELDS entry, so the already-filled guard skips it — the
  // pending guard is what stops pricing-card duplicates.)

  it("rejects when same card_type is pending in the latest assistant message", async () => {
    const tool = makeTool({
      workingDraft: { user_inputs: { product_id_choice: "p1" } },
      latestPendingIntakeCardType: "product_pricing",
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "product_pricing",
        product_id: "p1",
        reason: "Re-surface pricing after the user asked a question",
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

  it("does NOT reject when card_type differs from pending", async () => {
    // product_pricing pending; LLM correctly surfaces a different card. Passes.
    const tool = makeTool({
      workingDraft: { user_inputs: {} },
      latestPendingIntakeCardType: "product_pricing",
    });

    const result = JSON.parse(
      await tool.execute({
        card_type: "product_pick",
        reason: "Pick the product",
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
        card_type: "product_pricing",
        product_id: "p1",
        reason: "Fresh request, nothing pending",
        chat_reasoning: VALID_CHAT_REASONING,
      })
    );

    expect(result.ok).toBe(true);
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
