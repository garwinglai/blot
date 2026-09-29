import { describe, it, expect } from "vitest";
import { createReviseGoalTool } from "../reviseGoal";

const PLAN = {
  objective: "OUTCOME_LEADS", daily_budget_cents: 5000, schedule: { duration_days: 30 },
  commitment: { goal_cost_per_result_cents: 5000, expected_cost_per_result_cents: 7000, test: { question: "which pull?" }, duration_days: 30 },
};

function fakeSupabase(planData) {
  const writes = [];
  const q = {};
  q.select = () => q; q.eq = () => q;
  q.maybeSingle = async () => ({ data: planData ? { plan_data: planData } : null, error: null });
  q.update = (patch) => { writes.push(patch); return q; };
  return { from: () => q, writes };
}

const run = (supabase, args) => createReviseGoalTool({
  supabase, userId: "u1", planId: "pl1", conversationId: "c1", mentionScope: { activeProductId: "p1" },
}).execute(args).then(JSON.parse);

const ASK = { goal_cost_per_result_cents: 6000, reprice: false, goal_cost_why: "They asked to aim for $60 a lead, what their own ads paid last month." };

/**
 * ⚠️ A GOAL CHANGE IS NEVER SILENT. The tool only proposes: the card shows the old and new goal and
 * what the window buys at each, and the goal moves when the owner approves it (applyOwnerGoal).
 */
describe("revise_goal", () => {
  it("proposes the new goal as a card and writes nothing", async () => {
    const supabase = fakeSupabase(PLAN);
    const res = await run(supabase, ASK);
    expect(res.proposed).toBe(true);
    expect(res.pending_action).toMatchObject({
      action: "set_goal",
      payload: {
        plan_id: "pl1", conversation_id: "c1", product_id: "p1",
        was_cents: 5000, goal_cents: 6000, expected_cents: 7000,
        results_was: 30, results_now: 25, window_days: 30, result_noun: "lead",
      },
    });
    expect(supabase.writes).toHaveLength(0);
  });

  it("works after a read too: the old goal is kept, so there is nothing to refuse", async () => {
    const res = await run(fakeSupabase({ ...PLAN, living_state: { analysis_count: 3 } }), ASK);
    expect(res.proposed).toBe(true);
  });

  it("proposes nothing when the goal would not change", async () => {
    const res = await run(fakeSupabase(PLAN), { ...ASK, goal_cost_per_result_cents: 5000 });
    expect(res).toMatchObject({ proposed: false, error: "same_goal" });
  });

  it("says so rather than inventing a goal on a plan that never recorded one", async () => {
    const res = await run(fakeSupabase({ objective: "OUTCOME_LEADS" }), ASK);
    expect(res).toMatchObject({ proposed: false, error: "no_goal" });
  });
});

/**
 * ⚠️ A CLOSE RATE MOVES A LEADS GOAL. When the owner says what share of leads pay, the goal is
 * re-derived (dry run, nothing saved) so leads pay for themselves where the market allows, and the
 * card carries the market's best beside it.
 */
describe("revise_goal re-pricing from what a result is worth", async () => {
  const { vi } = await import("vitest");
  const recordStrategy = vi.fn();
  vi.doMock("@/lib/ads/campaignFlow/strategy/recordStrategy", () => ({ recordStrategy: (...a) => recordStrategy(...a) }));
  vi.resetModules();
  const { createReviseGoalTool: create } = await import("../reviseGoal");
  const STRATEGY = { objective: "LEADS", owner_goal_cents: 9000 };
  const conversation = { metadata: { campaign_strategy: { version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: STRATEGY }] } } };
  const run = (supabase, args) => create({
    supabase, userId: "u1", planId: "pl1", conversationId: "c1", conversation, mentionScope: { activeProductId: "p1" },
  }).execute(args).then(JSON.parse);

  it("dry-runs the strategy without the owner's own goal, and proposes the break-even goal", async () => {
    recordStrategy.mockResolvedValue({ dry_run: true, math: { goal_cost_cents: 2212, plan_goal: { goal: { realistic: { cost_per_result_cents: 5000 } } } } });
    const supabase = fakeSupabase(PLAN);
    const res = await run(supabase, { goal_cost_per_result_cents: null, reprice: true, goal_cost_why: "A quarter of your leads become paying customers." });
    const call = recordStrategy.mock.calls.at(-1)[0];
    expect(call).toMatchObject({ persist: false, strategy: { owner_goal_cents: null } });
    expect(res.pending_action.payload).toMatchObject({ was_cents: 5000, goal_cents: 2212, realistic_cents: 5000, reprice: true });
    expect(supabase.writes).toHaveLength(0);
  });

  it("says the goal already stands when the close rate clears it", async () => {
    recordStrategy.mockResolvedValue({ dry_run: true, math: { goal_cost_cents: 5000, plan_goal: { goal: { realistic: null } } } });
    const res = await run(fakeSupabase(PLAN), { goal_cost_per_result_cents: null, reprice: true, goal_cost_why: "Half your leads become paying customers." });
    expect(res).toMatchObject({ proposed: false, error: "same_goal" });
  });
});
