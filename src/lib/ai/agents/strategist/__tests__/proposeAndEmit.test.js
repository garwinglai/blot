/**
 * articulateProposedPlan — the shared plan-articulation core called by both
 * the synthetic-trigger path and the conversational runBlot continuation once
 * all hard gaps are closed. Mocks the LLM articulator + sanity check so the
 * branching (happy path / sanity-fail fallback / throw / no-viable-path) is
 * pinned without hitting the model.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const mockArticulate = vi.fn();
const mockSanity = vi.fn();
const mockMinimalSafe = vi.fn();

vi.mock("../decisionContext", () => ({
  computeDecisionContext: () => ({ stub: "decision_context" }),
}));
vi.mock("../llmPlanGenerator", () => ({
  proposePlanWithLLM: (...args) => mockArticulate(...args),
}));
vi.mock("../sanityCheck", () => ({
  sanityCheck: (...args) => mockSanity(...args),
}));
vi.mock("../llmPlanGenerator/minimalSafeFallback", () => ({
  buildMinimalSafePlan: (...args) => mockMinimalSafe(...args),
}));

import { articulateProposedPlan } from "../proposeAndEmit";

const baseDraft = { user_inputs: { product_id_choice: "p1", budget_intent: { confirmed_at: "x" } } };
const ctx = { business: { products: [{ id: "p1" }] } };

beforeEach(() => {
  mockArticulate.mockReset();
  mockSanity.mockReset();
  mockMinimalSafe.mockReset();
});

describe("articulateProposedPlan", () => {
  it("stamps proposed_plan on the draft when the articulator returns a sane plan", async () => {
    mockArticulate.mockResolvedValue({ plan: { campaigns: [{ id: "c1" }] }, source: "llm_articulated" });
    mockSanity.mockReturnValue({ ok: true });

    const res = await articulateProposedPlan({ workingDraft: baseDraft, contextSnapshot: ctx, budgetRec: null });

    expect(res.ok).toBe(true);
    expect(res.workingDraft.blot_decisions.proposed_plan).toEqual({ campaigns: [{ id: "c1" }] });
    expect(res.workingDraft.blot_decisions.proposed_plan_meta.source).toBe("llm_articulated");
    expect(res.workingDraft.blot_decisions.decision_context).toEqual({ stub: "decision_context" });
    expect(mockMinimalSafe).not.toHaveBeenCalled();
    // Original draft is not mutated.
    expect(baseDraft.blot_decisions).toBeUndefined();
  });

  it("falls back to the minimal-safe plan when the articulated plan fails sanity", async () => {
    mockArticulate.mockResolvedValue({ plan: { bad: true }, source: "llm_articulated" });
    mockSanity.mockReturnValue({ ok: false, errors: ["bad structure"] });
    mockMinimalSafe.mockReturnValue({ campaigns: [{ id: "safe" }] });

    const res = await articulateProposedPlan({ workingDraft: baseDraft, contextSnapshot: ctx });

    expect(res.ok).toBe(true);
    expect(res.workingDraft.blot_decisions.proposed_plan).toEqual({ campaigns: [{ id: "safe" }] });
    expect(res.workingDraft.blot_decisions.proposed_plan_meta.source).toBe("minimal_safe_fallback");
    expect(res.workingDraft.blot_decisions.proposed_plan_meta.sanity_errors).toEqual(["bad structure"]);
  });

  it("falls back to minimal-safe when the articulator returns no plan", async () => {
    mockArticulate.mockResolvedValue({ plan: null, source: null });
    mockMinimalSafe.mockReturnValue({ campaigns: [{ id: "safe" }] });

    const res = await articulateProposedPlan({ workingDraft: baseDraft, contextSnapshot: ctx });

    expect(res.ok).toBe(true);
    expect(res.workingDraft.blot_decisions.proposed_plan).toEqual({ campaigns: [{ id: "safe" }] });
    expect(mockSanity).not.toHaveBeenCalled(); // no plan → no sanity check
  });

  it("returns ok:false with NO proposed_plan when the articulator THROWS (matches synthetic semantics)", async () => {
    mockArticulate.mockRejectedValue(new Error("LLM down"));

    const res = await articulateProposedPlan({ workingDraft: baseDraft, contextSnapshot: ctx });

    expect(res.ok).toBe(false);
    expect(res.workingDraft).toBe(baseDraft); // returns the original, unchanged
    // A throw must NOT trigger the minimal-safe fallback (only a returned-null/invalid plan does).
    expect(mockMinimalSafe).not.toHaveBeenCalled();
  });

  it("returns ok:false / no_viable_path when neither the articulator nor the fallback yields a plan", async () => {
    mockArticulate.mockResolvedValue({ plan: null, source: null });
    mockMinimalSafe.mockReturnValue(null);

    const res = await articulateProposedPlan({ workingDraft: baseDraft, contextSnapshot: ctx });

    expect(res.ok).toBe(false);
    expect(res.source).toBe("no_viable_path");
  });
});
