import { describe, it, expect } from "vitest";
import { buildLifecycleActions } from "../buildLifecycleActions";

describe("buildLifecycleActions", () => {
  it("creates kill_ad actions for ad losers", () => {
    const actions = buildLifecycleActions({
      adEvals: { losers: [{ id: "ad1", reason: "50% worse" }], winners: [], inconclusive: [] },
    });
    expect(actions).toHaveLength(1);
    expect(actions[0].actionType).toBe("kill_ad");
    expect(actions[0].entityType).toBe("ad");
    expect(actions[0].entityId).toBe("ad1");
    expect(actions[0].severity).toBe("warning");
  });

  it("creates kill_adset actions for ad set losers", () => {
    const actions = buildLifecycleActions({
      adSetEvals: { losers: [{ id: "as1", reason: "high CPA" }], winners: [], expired: [], notReady: [] },
    });
    expect(actions).toHaveLength(1);
    expect(actions[0].actionType).toBe("kill_adset");
  });

  it("creates promote_winner actions for ad set winners", () => {
    const actions = buildLifecycleActions({
      adSetEvals: { winners: [{ id: "as2", reason: "top performer", preservePostId: true }], losers: [], expired: [], notReady: [] },
    });
    expect(actions).toHaveLength(1);
    expect(actions[0].actionType).toBe("promote_winner");
    expect(actions[0].proposedValue.preservePostId).toBe(true);
  });

  it("creates scale_budget action when budget advisor says increase", () => {
    const actions = buildLifecycleActions({
      budgetEval: { shouldIncrease: true, shouldReduce: false, newBudgetCents: 11500, campaignId: "c1", reasoning: "healthy" },
    });
    expect(actions).toHaveLength(1);
    expect(actions[0].actionType).toBe("scale_budget");
    expect(actions[0].severity).toBe("info");
    expect(actions[0].proposedValue.new_budget_cents).toBe(11500);
  });

  it("creates reduce_budget action with critical severity", () => {
    const actions = buildLifecycleActions({
      budgetEval: { shouldIncrease: false, shouldReduce: true, newBudgetCents: 8700, campaignId: "c1", reasoning: "CPA spike" },
    });
    expect(actions).toHaveLength(1);
    expect(actions[0].actionType).toBe("reduce_budget");
    expect(actions[0].severity).toBe("critical");
  });

  it("creates refresh_creative action when brief says refresh", () => {
    const actions = buildLifecycleActions({
      refreshBrief: { shouldRefresh: true, brief: { angles: ["curiosity"], reason: "fatigue", hookPatterns: ["hook1"] } },
    });
    expect(actions).toHaveLength(1);
    expect(actions[0].actionType).toBe("refresh_creative");
    expect(actions[0].proposedValue.suggested_angles).toContain("curiosity");
  });

  it("returns empty array when no evaluator has actionable results", () => {
    const actions = buildLifecycleActions({
      adEvals: { losers: [], winners: [], inconclusive: [] },
      adSetEvals: { losers: [], winners: [], expired: [], notReady: [] },
      budgetEval: { shouldIncrease: false, shouldReduce: false },
      refreshBrief: { shouldRefresh: false },
    });
    expect(actions).toHaveLength(0);
  });

  it("handles undefined inputs gracefully", () => {
    const actions = buildLifecycleActions({});
    expect(actions).toHaveLength(0);
  });

  it("combines actions from multiple evaluators", () => {
    const actions = buildLifecycleActions({
      adEvals: { losers: [{ id: "ad1", reason: "bad" }], winners: [], inconclusive: [] },
      budgetEval: { shouldIncrease: true, newBudgetCents: 11500, campaignId: "c1", reasoning: "good" },
      refreshBrief: { shouldRefresh: true, brief: { angles: ["benefit"], reason: "fatigue", hookPatterns: [] } },
    });
    expect(actions).toHaveLength(3);
    const types = actions.map((a) => a.actionType);
    expect(types).toContain("kill_ad");
    expect(types).toContain("scale_budget");
    expect(types).toContain("refresh_creative");
  });
});
