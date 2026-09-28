import { describe, it, expect, vi, beforeEach } from "vitest";

const recordStrategy = vi.fn();
vi.mock("@/lib/ads/campaignFlow/strategy/recordStrategy", () => ({ recordStrategy: (...a) => recordStrategy(...a) }));
vi.mock("@/lib/ads/business/planAudit", () => ({ appendAuditEntry: vi.fn(async () => {}) }));

const { createReviseGoalTool } = await import("../reviseGoal");

const STRATEGY = {
  objective: "LEADS", daily_budget_cents: 5000, duration_days: 30,
  goal_cost_per_result_cents: 7000, goal_cost_basis: "category_estimate", goal_cost_why: "benchmark",
  ads: [{ angle: "hand it off", hook: "h", primary_text: "p", headline: "hh" }],
  test_plan: { question: "which pull?", compares: "angles" },
};
const RECORD = { version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: STRATEGY, math: { results_over_window: 21 } }] };

function fakeSupabase(planData) {
  const row = { plan_data: planData };
  const writes = [];
  const q = {};
  q.select = () => q; q.eq = () => q;
  q.maybeSingle = async () => ({ data: { plan_data: row.plan_data, status: "draft" }, error: null });
  q.update = (patch) => { writes.push(patch); row.plan_data = patch.plan_data; return { eq: () => ({ eq: async () => ({ error: null }) }) }; };
  return { from: () => q, row, writes, rpc: async () => ({ error: null }) };
}

const PLAN = { objective: "OUTCOME_LEADS", daily_budget_cents: 5000, schedule: { duration_days: 30 }, commitment: { goal_cost_per_result_cents: 7000, test: { question: "which pull?" }, duration_days: 30 } };

const run = (supabase, conversation, args) => createReviseGoalTool({
  supabase, userId: "u1", planId: "pl1", conversationId: "c1", conversation,
  mentionScope: { activeProductId: "p1" }, adCurrency: "USD",
}).execute(args).then(JSON.parse);

const GOOD = { goal_cost_per_result_cents: 8000, goal_cost_why: "They asked to aim for $80 a lead, what their own ads paid last month." };

/** recordStrategy, as the real one leaves things: a new version on the conversation, the owner's goal priced in. */
const recordsVersion = ({ conversation, strategy }) => {
  const priced = { ...strategy, goal_cost_per_result_cents: strategy.owner_goal_cents, goal_cost_basis: "owner_stated" };
  conversation.metadata.campaign_strategy = { ...RECORD, current: 2, versions: [...RECORD.versions, { n: 2, strategy: priced, math: { results_over_window: 21, goal_cost_cents: strategy.owner_goal_cents } }] };
  return { recorded: true, version: 2, numbers: { results_over_window: 21 }, tradeoffs: [] };
};

describe("revise_goal", () => {
  // Braced: a function returned from beforeEach runs as a cleanup hook, and mockReset returns the mock.
  beforeEach(() => { recordStrategy.mockReset(); });

  it("re-runs the WHOLE strategy with only the owner's goal added, and supersedes the commitment", async () => {
    recordStrategy.mockImplementation(async (args) => recordsVersion(args));
    const supabase = fakeSupabase(PLAN);
    const conversation = { metadata: { campaign_strategy: RECORD } };
    const res = await run(supabase, conversation, GOOD);

    expect(res.revised).toBe(true);
    expect(res.was_cents).toBe(7000);
    // ⚠️ The ads the owner approved travel through untouched.
    const passed = recordStrategy.mock.calls[0][0].strategy;
    expect(passed.ads).toEqual(STRATEGY.ads);
    // The owner's figure rides in as their goal; recordStrategy prices everything else from the market.
    expect(passed.owner_goal_cents).toBe(8000);
    // The old promise is kept, not overwritten.
    expect(supabase.row.plan_data.commitment).toMatchObject({ goal_cost_per_result_cents: 8000, goal_cost_basis: "owner_stated", goal_cost_why: GOOD.goal_cost_why });
    expect(supabase.row.plan_data.commitment.superseded).toHaveLength(1);
  });

  it("writes nothing when the strategy check refuses the re-recorded strategy", async () => {
    recordStrategy.mockResolvedValue({ recorded: false, fix_these: ["No concepts are chosen for this campaign yet."] });
    const supabase = fakeSupabase(PLAN);
    const res = await run(supabase, { metadata: { campaign_strategy: RECORD } }, GOOD);
    expect(res.revised).toBe(false);
    expect(res.fix_these[0]).toMatch(/No concepts/);
    expect(supabase.writes).toHaveLength(0);
  });

  /**
   * ⚠️ ONCE A READ HAS GRADED THE CAMPAIGN THE BAR STAYS. A bar that drifts with the data is one
   * Blot can never miss, and owning a miss out loud is what earns trust.
   */
  it("refuses once the campaign has been graded against this goal", async () => {
    const supabase = fakeSupabase({ ...PLAN, living_state: { thesis_status: "holding", updated_at: "2026-09-25", analysis_count: 3 } });
    const res = await run(supabase, { metadata: { campaign_strategy: RECORD } }, GOOD);
    expect(res.revised).toBe(false);
    expect(res.error).toBe("already_graded");
    expect(recordStrategy).not.toHaveBeenCalled();
    expect(supabase.writes).toHaveLength(0);
  });

  /**
   * ⚠️ EVERY PLAN IS BORN WITH A living_state — seedLivingState writes one at build with
   * `updated_by: "plan_build"` and `analysis_count: 0`, true of all 15 plans on record. Gating on
   * its existence made this tool refuse 100% of the time, and only a live run found it.
   */
  it("still allows the re-set on a freshly built plan that has never been read", async () => {
    recordStrategy.mockImplementation(async (args) => recordsVersion(args));
    const supabase = fakeSupabase({ ...PLAN, living_state: { thesis_status: "too_early", updated_by: "plan_build", analysis_count: 0 } });
    const res = await run(supabase, { metadata: { campaign_strategy: RECORD } }, GOOD);
    expect(res.revised).toBe(true);
  });

  it("says so rather than throwing when there is no strategy to re-goal", async () => {
    const res = await run(fakeSupabase(PLAN), { metadata: {} }, GOOD);
    expect(res.revised).toBe(false);
    expect(res.error).toBe("no_strategy");
  });
});
