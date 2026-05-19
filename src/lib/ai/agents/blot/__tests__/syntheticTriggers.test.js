/**
 * Synthetic trigger tests — verify deterministic state transitions for
 * planResume / planCancel and the shared surfaceNextIntakeCard helper.
 *
 * Uses an in-memory fake supabase client so the tests stay fast and don't
 * depend on the real database. We only need .from(table).update().eq().eq()
 * and .from(table).insert().select().single() to chain, returning recorded
 * payloads we can assert on.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { runPlanResumeTrigger } from "../syntheticTriggers/planResume";
import { runPlanCancelTrigger } from "../syntheticTriggers/planCancel";
import { surfaceNextIntakeCard } from "../syntheticTriggers/surfaceNextCard";

function makeFakeSupabase() {
  const calls = { updates: [], inserts: [] };
  const insertedId = () => `msg-${calls.inserts.length}`;
  function from(table) {
    return {
      update(payload) {
        const result = { data: null, error: null };
        return {
          eq() {
            return {
              // Trigger chain ends after two .eq() calls. Promise.resolve()
              // here so `await update().eq().eq()` resolves to `{ data, error }`.
              eq() {
                calls.updates.push({ table, payload });
                return Promise.resolve(result);
              },
            };
          },
        };
      },
      insert(payload) {
        const row = { ...payload, id: insertedId() };
        calls.inserts.push({ table, row });
        return {
          select() {
            return {
              single() {
                return Promise.resolve({ data: row, error: null });
              },
            };
          },
        };
      },
    };
  }
  return { from, calls };
}

describe("surfaceNextIntakeCard", () => {
  let sb;
  beforeEach(() => { sb = makeFakeSupabase(); });

  it("surfaces product_pick when working_draft is empty", async () => {
    const result = await surfaceNextIntakeCard({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: { metadata: {} },
      workingDraft: { user_inputs: {} },
    });
    expect(result.cardType).toBe("product_pick");
    expect(result.isComplete).toBe(false);
    expect(result.assistantMessage.metadata.intake_card_request.card_type).toBe("product_pick");
  });

  it("surfaces budget_schedule when product is set", async () => {
    const result = await surfaceNextIntakeCard({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: { metadata: {} },
      workingDraft: { user_inputs: { product_id_choice: { product_id: "p1" } } },
    });
    expect(result.cardType).toBe("budget_schedule");
    expect(result.assistantMessage.metadata.intake_card_request.product_id).toBe("p1");
  });

  it("returns isComplete=true and no card when all required fields are set", async () => {
    const result = await surfaceNextIntakeCard({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: { metadata: {} },
      workingDraft: {
        user_inputs: {
          product_id_choice: "p1",
          budget_intent: { confirmed_at: "2026-05-18T00:00:00Z" },
          customer_list_choice: "cold_prospecting",
          geo_intent: { country_code: "US" },
        },
      },
    });
    expect(result.isComplete).toBe(true);
    expect(result.cardType).toBe(null);
    expect(result.assistantMessage.metadata.intake_card_request).toBeUndefined();
  });

  it("persists working_draft via conversations.update", async () => {
    await surfaceNextIntakeCard({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: { metadata: { campaign_id: "keep-me" } },
      workingDraft: { user_inputs: {} },
    });
    const update = sb.calls.updates.find((u) => u.table === "conversations");
    expect(update).toBeDefined();
    expect(update.payload.metadata.working_draft).toBeDefined();
    // Preserves unrelated metadata keys.
    expect(update.payload.metadata.campaign_id).toBe("keep-me");
    expect(update.payload.metadata.mode).toBe("plan");
  });
});

describe("runPlanResumeTrigger", () => {
  let sb;
  beforeEach(() => { sb = makeFakeSupabase(); });

  it("returns error when no working_draft exists", async () => {
    const result = await runPlanResumeTrigger({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: { metadata: {} },
    });
    expect(result.ok).toBe(false);
    expect(result.error).toBe("no_active_plan");
  });

  it("resets detour_count and surfaces next card", async () => {
    const result = await runPlanResumeTrigger({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: {
        metadata: {
          working_draft: {
            user_inputs: { product_id_choice: "p1" },
            detour_count: 5,
          },
        },
      },
    });
    expect(result.ok).toBe(true);
    expect(result.workingDraft.detour_count).toBe(0);
    expect(result.cardType).toBe("budget_schedule");
  });
});

describe("runPlanCancelTrigger", () => {
  let sb;
  beforeEach(() => { sb = makeFakeSupabase(); });

  it("returns error when no working_draft exists", async () => {
    const result = await runPlanCancelTrigger({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: { metadata: {} },
    });
    expect(result.ok).toBe(false);
  });

  it("clears working_draft but preserves other metadata", async () => {
    await runPlanCancelTrigger({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: {
        metadata: {
          working_draft: { user_inputs: {} },
          campaign_id: "preserve-me",
          notification_context: { type: "x" },
        },
      },
    });
    const update = sb.calls.updates.find((u) => u.table === "conversations");
    // Cancel now writes working_draft: null (matches strategist's
    // clearWorkingDraft pattern) rather than removing the key.
    expect(update.payload.metadata.working_draft).toBeNull();
    expect(update.payload.metadata.campaign_id).toBe("preserve-me");
    expect(update.payload.metadata.notification_context).toEqual({ type: "x" });
    expect(update.payload.metadata.mode).toBe("converse");
  });

  it("inserts a confirmation assistant message", async () => {
    const result = await runPlanCancelTrigger({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: { metadata: { working_draft: { user_inputs: {} } } },
    });
    expect(result.ok).toBe(true);
    const insert = sb.calls.inserts.find((i) => i.table === "chat_messages");
    expect(insert.row.role).toBe("assistant");
    expect(insert.row.content).toMatch(/canceled/i);
  });
});
