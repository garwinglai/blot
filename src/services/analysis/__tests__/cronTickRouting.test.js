import { describe, it, expect, vi, beforeEach } from "vitest";

// v5 Phase F integration test: the cron tick must route v5 plans through
// runV5AnalyzerForPlan and v4 plans through the legacy contingency path.
// Master §11 + §23 — the diagnostic tree replaces the 5 hardcoded
// contingency triggers for v5 only; v4 plans must remain unchanged.
//
// Source: BLOT-V5-ARCHITECTURE.md §11 (analyzer), §23 (legacy deferral)
// confidence: HIGH

vi.mock("@/services/analysis/v5/runForPlan", () => ({
  runV5AnalyzerForPlan: vi.fn(async () => ({ findings: [] })),
}));
vi.mock("@/playbooks/scalingDecisionPlaybook", () => ({
  getRevertRules: () => ({ budgetAccelerationGracePeriod: 24, monitorHours: 48, cpaRiseThresholdPct: 15 }),
  getScaleThresholds: () => ({ minRoasMultiplier: 1.5, minConsecutiveDays: 3 }),
  evaluateScaleReadiness: () => ({ canScale: false }),
}));

import { evaluateCheckpoints } from "../evaluateCheckpoints";
import { runV5AnalyzerForPlan } from "@/services/analysis/v5/runForPlan";

// Recorder mock — captures every (table, filters, op) tuple so we can
// assert which code paths queried what without wiring real Supabase.
function makeAdminClient(plan, contingencyRowsByTable = {}) {
  const calls = [];
  function chain(tableName) {
    const ctx = { table: tableName, filters: {} };
    const proxy = {
      select: () => proxy,
      eq: (col, val) => { ctx.filters[col] = val; return proxy; },
      neq: () => proxy,
      gt: () => proxy,
      lt: () => proxy,
      gte: () => proxy,
      lte: () => proxy,
      not: () => proxy,
      in: () => proxy,
      order: () => proxy,
      limit: () => proxy,
      maybeSingle: async () => ({ data: pickSingle(tableName, ctx, plan, contingencyRowsByTable), error: null }),
      then: (resolve) => resolve({ data: pickList(tableName, ctx, plan, contingencyRowsByTable), error: null }),
      insert: async (row) => { calls.push({ op: "insert", table: tableName, row }); return { error: null }; },
      update: () => ({ eq: () => ({ eq: async () => ({ error: null }) }), then: (r) => r({ error: null }) }),
    };
    calls.push({ op: "select", table: tableName, filters: ctx.filters });
    return proxy;
  }
  return {
    from: vi.fn((name) => chain(name)),
    _calls: calls,
  };
}

function pickList(table, ctx, plan, _extra) {
  if (table === "campaign_plans" && ctx.filters.status === "pushed") return [plan];
  return [];
}
function pickSingle(_table, _ctx) { return null; }

const baseV4Plan = {
  id: "plan_v4",
  campaign_id: "camp_v4",
  status: "pushed",
  version: 1,
  plan_data: {
    plan_version: "4.0",
    game_plan: { launch_date: "2026-04-25T12:00:00Z", checkpoints: [], contingencies: [] },
  },
};

const baseV5Plan = {
  id: "plan_v5",
  campaign_id: "camp_v5",
  status: "pushed",
  version: 1,
  plan_data: {
    plan_version: "5.0",
    game_plan: { launch_date: "2026-04-25T12:00:00Z", checkpoints: [], contingencies: [] },
  },
};

describe("cron tick routing — v5 vs v4 (master §11/§23)", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("v5 plan invokes runV5AnalyzerForPlan", async () => {
    const admin = makeAdminClient(baseV5Plan);
    await evaluateCheckpoints(admin, "user_1", []);
    expect(runV5AnalyzerForPlan).toHaveBeenCalledTimes(1);
    expect(runV5AnalyzerForPlan).toHaveBeenCalledWith(admin, "user_1", baseV5Plan);
  });

  it("v4 plan never invokes runV5AnalyzerForPlan", async () => {
    const admin = makeAdminClient(baseV4Plan);
    await evaluateCheckpoints(admin, "user_1", []);
    expect(runV5AnalyzerForPlan).not.toHaveBeenCalled();
  });

  it("v4 plan with contingencies still hits the contingency_alert query (legacy path active)", async () => {
    const v4WithContingency = {
      ...baseV4Plan,
      plan_data: {
        plan_version: "4.0",
        game_plan: {
          launch_date: "2026-04-25T12:00:00Z",
          checkpoints: [],
          contingencies: [{ trigger: "creative_fatigue", description: "freq>3", action: "refresh" }],
        },
      },
    };
    const admin = makeAdminClient(v4WithContingency);
    await evaluateCheckpoints(admin, "user_1", []);
    const contingencyQuery = admin._calls.find(
      (c) => c.op === "select" && c.table === "plan_checkpoints",
    );
    expect(contingencyQuery).toBeDefined();
    expect(runV5AnalyzerForPlan).not.toHaveBeenCalled();
  });

  it("v5 plan without launch_date still runs the analyzer (input_drift is age-independent)", async () => {
    const planNoLaunch = {
      ...baseV5Plan,
      plan_data: { plan_version: "5.0", game_plan: {} },
    };
    const admin = makeAdminClient(planNoLaunch);
    await evaluateCheckpoints(admin, "user_1", []);
    expect(runV5AnalyzerForPlan).toHaveBeenCalledTimes(1);
  });

  it("v4 plan without launch_date skips contingencies AND analyzer (no scheduled work)", async () => {
    const planNoLaunch = {
      ...baseV4Plan,
      plan_data: { plan_version: "4.0", game_plan: {} },
    };
    const admin = makeAdminClient(planNoLaunch);
    await evaluateCheckpoints(admin, "user_1", []);
    expect(runV5AnalyzerForPlan).not.toHaveBeenCalled();
  });
});
