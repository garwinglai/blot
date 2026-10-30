import { describe, it, expect } from "vitest";
import { importedPlanData, createImportedPlan, isImportedPlan } from "../importedPlan";
import { buildPlanSummary } from "../onDemand/planSummary";
import { planLaunchDate } from "../writeProductLearnings";

const DETAIL = { name: "Spring Sale", objective: "OUTCOME_SALES", startTime: "2026-03-01T00:00:00Z", endTime: null };
const ENTITY = "bd5153b5-bc80-4fad-864b-5d60a4db8717";

function fakeAdmin(result) {
  const calls = {};
  return {
    calls,
    from: (table) => ({
      insert: (row) => {
        calls.table = table;
        calls.row = row;
        return { select: () => ({ single: () => Promise.resolve(result(row)) }) };
      },
    }),
  };
}

describe("importedPlanData", () => {
  // The plan this replaced back-cast a goal, a break-even, a forecast and a store AOV from what the
  // campaign already cost, and each was later read as real.
  it("records what Meta says the campaign is and invents nothing", () => {
    const pd = importedPlanData(DETAIL, "meta_1");
    expect(pd).toMatchObject({ source: "meta_inferred", objective: "OUTCOME_SALES", meta_campaign_id: "meta_1", living_state: null });
    for (const key of ["commitment", "predictions", "game_plan", "assessment", "targets", "recommendations", "aov_cents", "margin_percent"]) {
      expect(pd).not.toHaveProperty(key);
    }
    expect(planLaunchDate(pd)).toBe("2026-03-01T00:00:00Z");
    expect(pd.schedule.duration_days).toBeNull(); // open-ended on Meta
  });

  it("keeps the flight the owner set when Meta has an end date", () => {
    const pd = importedPlanData({ ...DETAIL, endTime: "2026-03-31T00:00:00Z" }, "meta_1");
    expect(pd.schedule.duration_days).toBe(30);
  });
});

describe("createImportedPlan", () => {
  it("saves it as live on Meta, linked both ways, so clearing chats cannot delete it", async () => {
    const admin = fakeAdmin((row) => ({ data: { id: "p1", plan_data: row.plan_data, version: 1, audit_log: [] }, error: null }));
    const row = await createImportedPlan(admin, { userId: "u1", entityId: ENTITY, metaCampaignId: "meta_1", campaignDetail: DETAIL });
    expect(row.id).toBe("p1");
    expect(admin.calls.row).toMatchObject({ user_id: "u1", campaign_id: "meta_1", campaign_entity_id: ENTITY, status: "pushed", source: "meta_inferred" });
  });

  it("returns null without the campaign row to attach to, and on a failed insert", async () => {
    const admin = fakeAdmin(() => ({ data: null, error: { message: "boom" } }));
    expect(await createImportedPlan(admin, { userId: "u1", entityId: null, metaCampaignId: "meta_1" })).toBeNull();
    expect(admin.calls.row).toBeUndefined();
    expect(await createImportedPlan(admin, { userId: "u1", entityId: ENTITY, metaCampaignId: "meta_1" })).toBeNull();
  });
});

describe("buildPlanSummary on an outside campaign", () => {
  it("hands the read only its own thread, never a strategy or a bar", () => {
    const fresh = importedPlanData(DETAIL, "meta_1");
    expect(isImportedPlan(fresh)).toBe(true);
    expect(buildPlanSummary(fresh)).toEqual({ built_outside_blot: true, goal: null, living_state: null });

    const later = { ...fresh, living_state: { thesis_status: "holding", phase: "reading", decided: [], watching_for: [{ watch: "cost per sale under $40", decision: "raise the budget" }] } };
    const summary = buildPlanSummary(later);
    expect(Object.keys(summary).sort()).toEqual(["built_outside_blot", "goal", "living_state"]);
    expect(summary.living_state.watching_for).toHaveLength(1);
  });

  // Rows the old generator wrote carry a goal and forecast it made up. They must not reach the read.
  it("ignores the made-up numbers on an old generated plan", () => {
    const old = { source: "meta_inferred", objective: "OUTCOME_SALES", predictions: { breakEvenCpaCents: 3800 }, aov_cents: 9000, assessment: { headline: "Hitting plan triggers" } };
    expect(buildPlanSummary(old)).toEqual({ built_outside_blot: true, goal: null, living_state: null });
  });

  // The goal card: once the owner sets a goal, the read grades against it and knows what it rests on.
  it("carries the goal the owner set, and whether it was Blot's suggestion", () => {
    const pd = importedPlanData(DETAIL, "meta_1");
    const accepted = { goal_cost_per_result_cents: { value: 3800, suggested: 38, why: "Your best week cost $34.", at: "2026-10-29T00:00:00Z" } };
    expect(buildPlanSummary(pd, accepted).goal).toEqual({ cost_per_result_cents: 3800, basis: "blot_suggestion_accepted", why: "Your best week cost $34.", set_at: "2026-10-29T00:00:00Z" });
    const typed = { goal_cost_per_result_cents: { value: 3000, suggested: 38, why: "Your best week cost $34.", at: "2026-10-29T00:00:00Z" } };
    expect(buildPlanSummary(pd, typed).goal).toEqual({ cost_per_result_cents: 3000, basis: "owner_stated", set_at: "2026-10-29T00:00:00Z" });
  });
});
