import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/ads/business/planAudit", () => ({ appendAuditEntry: vi.fn(async () => {}) }));
const { applyOwnerGoal } = await import("../applyOwnerGoal");

const STRATEGY = {
  objective: "LEADS", daily_budget_cents: 5000, duration_days: 30,
  goal_cost_per_result_cents: 5000, goal_cost_basis: "category_estimate", goal_cost_why: "the good end of the range",
  ads: [{ angle: "hand it off", hook: "h", primary_text: "p", headline: "hh" }],
  test_plan: { question: "which pull?", compares: "angles" },
};
const RECORD = { version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: STRATEGY, math: { results_over_window: 21, expected_cost_cents: 7000 } }] };
const PLAN = { objective: "OUTCOME_LEADS", daily_budget_cents: 5000, schedule: { duration_days: 30 }, commitment: { goal_cost_per_result_cents: 5000, test: { question: "which pull?" }, duration_days: 30 } };

function fakeSupabase(planData) {
  const row = { plan_data: planData };
  const q = {};
  q.select = () => q; q.eq = () => q;
  q.maybeSingle = async () => ({ data: row.plan_data ? { plan_data: row.plan_data } : null, error: null });
  q.update = (patch) => { row.plan_data = patch.plan_data; return { eq: () => ({ eq: async () => ({ error: null }) }) }; };
  return { from: () => q, row };
}

/** recordStrategy as the real one leaves things: a new version on the conversation, the owner's goal priced in. */
const record = vi.fn(async ({ conversation, strategy }) => {
  const priced = { ...strategy, goal_cost_per_result_cents: strategy.owner_goal_cents, goal_cost_basis: "owner_stated" };
  conversation.metadata.campaign_strategy = { ...RECORD, current: 2, versions: [...RECORD.versions, { n: 2, strategy: priced, math: { results_over_window: 21, expected_cost_cents: 7000, goal_cost_cents: strategy.owner_goal_cents } }] };
  return { recorded: true, version: 2, numbers: {} };
});

const apply = (supabase, conversation, over = {}) => applyOwnerGoal({
  supabase, userId: "u1", planId: "pl1", conversationId: "c1", conversation, productId: "p1",
  cents: 6000, why: "They asked for $60.", record, ...over,
});

describe("applyOwnerGoal", () => {
  it("re-records the strategy with only the owner's goal added, and supersedes the commitment", async () => {
    const supabase = fakeSupabase(PLAN);
    const res = await apply(supabase, { metadata: { campaign_strategy: RECORD } });
    expect(res).toMatchObject({ applied: true, goal_cost_per_result_cents: 6000, was_cents: 5000 });
    const passed = record.mock.calls.at(-1)[0].strategy;
    // The ads the owner approved travel through untouched; only the goal is theirs now.
    expect(passed.ads).toEqual(STRATEGY.ads);
    expect(passed.owner_goal_cents).toBe(6000);
    expect(supabase.row.plan_data.commitment).toMatchObject({
      goal_cost_per_result_cents: 6000, goal_cost_basis: "owner_stated", goal_cost_why: "They asked for $60.", expected_cost_per_result_cents: 7000,
    });
    // The old promise is kept, so reads made against it still say what they graded.
    expect(supabase.row.plan_data.commitment.superseded).toHaveLength(1);
  });

  it("re-derives Blot's goal on a re-price, clearing any goal of the owner's", async () => {
    const supabase = fakeSupabase(PLAN);
    const reprice = vi.fn(async ({ conversation, strategy }) => {
      conversation.metadata.campaign_strategy = { ...RECORD, current: 2, versions: [...RECORD.versions, { n: 2, strategy: { ...strategy, goal_cost_per_result_cents: 2212, goal_cost_basis: "break_even" }, math: { expected_cost_cents: 7000 } }] };
      return { recorded: true, version: 2, numbers: {} };
    });
    const res = await apply(supabase, { metadata: { campaign_strategy: RECORD } }, { cents: null, reprice: true, record: reprice });
    expect(reprice.mock.calls[0][0].strategy.owner_goal_cents).toBeNull();
    expect(res).toMatchObject({ applied: true, goal_cost_per_result_cents: 2212, was_cents: 5000 });
    expect(supabase.row.plan_data.commitment).toMatchObject({ goal_cost_per_result_cents: 2212, goal_cost_basis: "break_even" });
  });

  it("applies after a read too", async () => {
    const supabase = fakeSupabase({ ...PLAN, living_state: { analysis_count: 3 } });
    expect((await apply(supabase, { metadata: { campaign_strategy: RECORD } })).applied).toBe(true);
  });

  it("writes nothing when the strategy check refuses the re-recorded strategy", async () => {
    const supabase = fakeSupabase(PLAN);
    const refuse = vi.fn(async () => ({ recorded: false, fix_these: ["No concepts are chosen for this campaign yet."] }));
    const res = await apply(supabase, { metadata: { campaign_strategy: RECORD } }, { record: refuse });
    expect(res).toMatchObject({ applied: false, fix_these: ["No concepts are chosen for this campaign yet."] });
    expect(supabase.row.plan_data).toBe(PLAN);
  });

  it("says so rather than throwing when there is no strategy", async () => {
    const res = await apply(fakeSupabase(PLAN), { metadata: {} });
    expect(res).toMatchObject({ applied: false, error: "no_strategy" });
  });
});
