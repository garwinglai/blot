import { describe, it, expect, vi } from "vitest";
import { createConfirmCountsTool } from "../tools/confirmCounts";

// Build a minimal supabase mock that records every call. Tools call
// verifyPlan (campaign_plans select), readPhaseStateOnly + patchPhaseState
// (creative_cohort_drafts select + upsert).
function buildSupabaseMock({ plan, draftState = {}, draftCreatives = [] } = {}) {
  const upserts = [];
  const supabase = {
    from(table) {
      const chain = {
        _table: table,
        _filters: {},
        _isHead: false,
        select(_cols, opts = {}) {
          this._isHead = opts.head === true;
          return this;
        },
        eq(col, val) { this._filters[col] = val; return this; },
        in() { return this; },
        order() { return this; },
        limit() { return this; },
        maybeSingle: async function () {
          if (table === "campaign_plans") {
            return { data: plan || null, error: null };
          }
          if (table === "creative_cohort_drafts") {
            return {
              data: { creatives: draftCreatives, locked_state: draftState },
              error: null,
            };
          }
          return { data: null, error: null };
        },
        single: async function () {
          return await this.maybeSingle();
        },
        upsert: async function (payload) {
          upserts.push({ table, payload });
          return { data: null, error: null };
        },
      };
      return chain;
    },
  };
  return { supabase, upserts };
}

const PLAN_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";
const validPlan = {
  id: PLAN_ID,
  user_id: USER_ID,
  status: "approved",
  plan_data: {},
};

describe("confirm_counts tool", () => {
  it("rejects when ctx has no plan_id", async () => {
    const { supabase } = buildSupabaseMock({ plan: null });
    const tool = createConfirmCountsTool({ supabase, userId: USER_ID });
    const res = JSON.parse(await tool.execute({ ad_count: 8, angle_count: 4 }));
    expect(res.error).toBe("no_plan_in_context");
  });

  it("rejects when plan is not found", async () => {
    const { supabase } = buildSupabaseMock({ plan: null });
    const tool = createConfirmCountsTool({ supabase, userId: USER_ID, creativePhasePlanId: PLAN_ID });
    const res = JSON.parse(await tool.execute({ ad_count: 8, angle_count: 4 }));
    expect(res.error).toBe("plan_not_found");
  });

  it("rejects ad_count < angle_count (each angle needs an ad)", async () => {
    const { supabase } = buildSupabaseMock({ plan: validPlan });
    const tool = createConfirmCountsTool({ supabase, userId: USER_ID, creativePhasePlanId: PLAN_ID });
    const res = JSON.parse(await tool.execute({ ad_count: 2, angle_count: 4 }));
    expect(res.error).toBe("ad_count_below_angle_count");
  });

  it("persists confirmed_counts + closes counts_confirmed on success", async () => {
    const { supabase, upserts } = buildSupabaseMock({ plan: validPlan });
    const tool = createConfirmCountsTool({ supabase, userId: USER_ID, creativePhasePlanId: PLAN_ID });
    const res = JSON.parse(await tool.execute({ ad_count: 8, angle_count: 4 }));
    expect(res.ok).toBe(true);
    expect(res.confirmed_counts).toEqual({ ad_count: 8, angle_count: 4 });
    // Upsert payload should include the new phase_state on locked_state
    const cohortUpsert = upserts.find((u) => u.table === "creative_cohort_drafts");
    expect(cohortUpsert).toBeDefined();
    const phaseState = cohortUpsert.payload.locked_state.phase_state;
    expect(phaseState.confirmed_counts).toEqual({ ad_count: 8, angle_count: 4 });
    const countsGap = phaseState.hard_gaps.find((g) => g.id === "counts_confirmed");
    expect(countsGap.status).toBe("closed");
    expect(countsGap.closed_at).toBeTruthy();
    // Angles gap should still be open
    const anglesGap = phaseState.hard_gaps.find((g) => g.id === "angles_confirmed");
    expect(anglesGap.status).toBe("open");
  });
});
