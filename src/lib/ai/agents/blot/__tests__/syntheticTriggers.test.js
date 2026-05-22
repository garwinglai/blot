/**
 * Synthetic trigger tests — verify deterministic state transitions for
 * planResume / planCancel and that planResume properly delegates to
 * runIntakeTurn for the prose + card surface.
 *
 * planResume's intake-card logic is now LLM-driven via runIntakeTurn
 * (Phase 3 of the intake-conversation refactor). These tests stay
 * trigger-level — runIntakeTurn is mocked so we verify the right
 * arguments flow in (workingDraft, contextSnapshot, mode, etc.) and
 * the right surfaces flow back out. runIntakeTurn's own behavior is
 * pinned in src/lib/ai/agents/blot/intakeConversation/__tests__/.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

// Mock runIntakeTurn before importing planResume so the import binds the mock.
const mockRunIntakeTurn = vi.fn();
vi.mock("../intakeConversation", () => ({
  runIntakeTurn: (...args) => mockRunIntakeTurn(...args),
}));

// Mock loadStrategistContext — planResume loads context up-front so the LLM
// has grounding. We feed a controlled snapshot here.
const mockLoadContext = vi.fn();
vi.mock("../../strategist/loadContext", () => ({
  loadStrategistContext: (...args) => mockLoadContext(...args),
}));

// Mock computeBudgetRecommendation — only called when the next field is
// budget_intent. Returns null by default to keep most tests simple.
const mockBudgetRec = vi.fn();
vi.mock("../../strategist/computeBudgetRecommendation", () => ({
  computeBudgetRecommendation: (...args) => mockBudgetRec(...args),
}));

import { runPlanResumeTrigger } from "../syntheticTriggers/planResume";
import { runPlanCancelTrigger } from "../syntheticTriggers/planCancel";

function makeFakeSupabase() {
  const calls = { updates: [], inserts: [] };
  const insertedId = () => `msg-${calls.inserts.length}`;
  function from(table) {
    return {
      update(payload) {
        return {
          eq() {
            return {
              eq() {
                calls.updates.push({ table, payload });
                return Promise.resolve({ data: null, error: null });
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

describe("runPlanResumeTrigger", () => {
  let sb;
  beforeEach(() => {
    sb = makeFakeSupabase();
    mockRunIntakeTurn.mockReset();
    mockLoadContext.mockReset();
    mockBudgetRec.mockReset();
    // Sensible defaults for the happy path — tests can override per case.
    mockLoadContext.mockResolvedValue({ context_snapshot: { business: {} } });
    mockRunIntakeTurn.mockResolvedValue({
      workingDraft: { user_inputs: { product_id_choice: "p1" }, detour_count: 0 },
      assistantMessage: { id: "msg-1", role: "assistant", content: "Picked up." },
      intakeCardRequest: { card_type: "budget_schedule", product_id: "p1" },
      isComplete: false,
      prose: "Picked up.",
      tokens: { prompt: 100, completion: 10, total: 110 },
    });
  });

  it("returns error when no working_draft exists", async () => {
    const result = await runPlanResumeTrigger({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: { metadata: {} },
    });
    expect(result.ok).toBe(false);
    expect(result.error).toBe("no_active_plan");
    // Resume bails before loading context or calling the LLM.
    expect(mockLoadContext).not.toHaveBeenCalled();
    expect(mockRunIntakeTurn).not.toHaveBeenCalled();
  });

  it("resets detour_count, loads context, and delegates to runIntakeTurn", async () => {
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
    expect(result.cardType).toBe("budget_schedule");

    // Context loaded with plan mode + SALES objective (matches planStart).
    expect(mockLoadContext).toHaveBeenCalledTimes(1);
    expect(mockLoadContext.mock.calls[0][0].mode).toBe("plan");
    expect(mockLoadContext.mock.calls[0][0].objective).toBe("SALES");

    // runIntakeTurn called with mode=next_step + zeroed detour_count.
    expect(mockRunIntakeTurn).toHaveBeenCalledTimes(1);
    const turnArgs = mockRunIntakeTurn.mock.calls[0][0];
    expect(turnArgs.mode).toBe("next_step");
    expect(turnArgs.workingDraft.detour_count).toBe(0);
    expect(turnArgs.assistantMessagePath).toBe("blot_synthetic_plan_resume");
  });

  it("computes budgetRec only when next required field is budget_intent", async () => {
    mockBudgetRec.mockResolvedValue({
      recommended_daily_cents: 4000,
      break_even_cpa_cents: 18000,
    });

    // Product + audience + geo all set → next required is budget_intent →
    // budgetRec computed. The reordered intake puts budget last so we have
    // to fill the others first to land on budget as the next step.
    await runPlanResumeTrigger({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: {
        metadata: {
          working_draft: {
            user_inputs: {
              product_id_choice: "p1",
              customer_list_choice: "cold_prospecting",
              geo_intent: { country_code: "US" },
            },
          },
        },
      },
    });

    expect(mockBudgetRec).toHaveBeenCalledTimes(1);
    const turnArgs = mockRunIntakeTurn.mock.calls[0][0];
    expect(turnArgs.budgetRec).toBeDefined();
    expect(turnArgs.budgetRec.recommended_daily_cents).toBe(4000);
  });

  it("skips budgetRec computation when next field isn't budget_intent", async () => {
    // Empty draft → next required is product_id_choice, not budget.
    await runPlanResumeTrigger({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: {
        metadata: { working_draft: { user_inputs: {} } },
      },
    });

    expect(mockBudgetRec).not.toHaveBeenCalled();
    const turnArgs = mockRunIntakeTurn.mock.calls[0][0];
    expect(turnArgs.budgetRec).toBeNull();
  });

  it("continues with null contextSnapshot when context load throws", async () => {
    mockLoadContext.mockRejectedValueOnce(new Error("strategist_context_down"));

    const result = await runPlanResumeTrigger({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: {
        metadata: { working_draft: { user_inputs: { product_id_choice: "p1" } } },
      },
    });

    expect(result.ok).toBe(true);
    const turnArgs = mockRunIntakeTurn.mock.calls[0][0];
    expect(turnArgs.contextSnapshot).toBeNull();
    // budgetRec also skipped (gated on contextSnapshot presence).
    expect(mockBudgetRec).not.toHaveBeenCalled();
  });

  it("returns error when runIntakeTurn itself throws", async () => {
    mockRunIntakeTurn.mockRejectedValueOnce(new Error("intake_turn_blew_up"));

    const result = await runPlanResumeTrigger({
      supabase: sb,
      userId: "u1",
      conversationId: "c1",
      conversation: {
        metadata: { working_draft: { user_inputs: { product_id_choice: "p1" } } },
      },
    });

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/intake_turn_blew_up/);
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
