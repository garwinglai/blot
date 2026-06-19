import { describe, it, expect } from "vitest";
import { createLockCreativeAnglesTool } from "../generateCreativeSet";

// Mock supabase covering the chains lock_creative_angles touches:
//   campaign_plans  select…maybeSingle (verifyPlan) + update…eq…eq (syncPlanCounts)
//   creative_cohort_drafts  select…maybeSingle (loadDraft) + upsert (writeDraft)
function buildSupabaseMock({ plan, draftCreatives = [], draftState = {} }) {
  const planUpdates = [];
  const cohortUpserts = [];
  const supabase = {
    from(table) {
      const chain = {
        _table: table,
        select() { return this; },
        eq() { return this; },
        in() { return this; },
        maybeSingle: async () => {
          if (table === "campaign_plans") return { data: plan, error: null };
          if (table === "creative_cohort_drafts") {
            return { data: { creatives: draftCreatives, locked_state: draftState }, error: null };
          }
          return { data: null, error: null };
        },
        upsert: async (payload) => {
          cohortUpserts.push(payload);
          return { error: null };
        },
        update(payload) {
          planUpdates.push(payload);
          const u = { eq() { return u; }, then(res) { res({ error: null }); } };
          return u;
        },
      };
      return chain;
    },
  };
  return { supabase, planUpdates, cohortUpserts };
}

const PLAN_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";

// Minimal angle — tool.execute doesn't re-validate the zod schema (the SDK does
// that before execute); execute only reads label / ad_count_in_angle.
const angle = (label) => ({
  label, ad_count_in_angle: 0, angle_strategy: "pain",
  buyer_reason: "x", rationale: "x", anchor_quote: "x",
  anchor_source: "review", competitor_differentiation: "x",
});

function lockInput(labels) {
  return {
    rationale: "why this set, grounded in anchors and constraints here",
    buyer_reason_map: "drivers and objections, one line mapping each angle to its distinct reason here",
    angles: labels.map(angle),
  };
}

describe("lock_creative_angles — writes the decided angle count back to the plan", () => {
  it("a 2-ad / 1-angle lock records suggested_angles=1 on the plan (no drift)", async () => {
    // Plan committed 2 ads, angles TBD (suggested_angles null) — the new model.
    const plan = {
      id: PLAN_ID,
      user_id: USER_ID,
      status: "approved",
      plan_data: { creative_capacity: { total_creatives: 2, suggested_angles: null } },
    };
    const { supabase, planUpdates, cohortUpserts } = buildSupabaseMock({ plan });
    const tool = createLockCreativeAnglesTool({ supabase, userId: USER_ID, creativePhasePlanId: PLAN_ID });

    const res = JSON.parse(await tool.execute(lockInput(["Saves money"])));
    expect(res.ok).toBe(true);
    expect(res.ad_count).toBe(2); // from the plan, not the LLM's split
    expect(res.angle_count).toBe(1);

    // The plan now records the angle count Blot decided — brief stops saying TBD.
    const cc = planUpdates.at(-1).plan_data.creative_capacity;
    expect(cc.total_creatives).toBe(2);
    expect(cc.suggested_angles).toBe(1);
    expect(cc.variants_per_angle).toBe(2); // ceil(2/1)

    // confirmed_counts seeded for the building step.
    const phaseState = cohortUpserts.at(-1).locked_state.phase_state;
    expect(phaseState.confirmed_counts).toEqual({ ad_count: 2, angle_count: 1 });
  });

  it("distributes the plan's ad count across multiple angles and records the angle count", async () => {
    const plan = {
      id: PLAN_ID,
      user_id: USER_ID,
      status: "approved",
      plan_data: { creative_capacity: { total_creatives: 4, suggested_angles: null } },
    };
    const { supabase, planUpdates } = buildSupabaseMock({ plan });
    const tool = createLockCreativeAnglesTool({ supabase, userId: USER_ID, creativePhasePlanId: PLAN_ID });

    const res = JSON.parse(await tool.execute(lockInput(["Saves money", "Won't leak"])));
    expect(res.ad_count).toBe(4);
    expect(res.angle_count).toBe(2);

    const cc = planUpdates.at(-1).plan_data.creative_capacity;
    expect(cc.total_creatives).toBe(4);
    expect(cc.suggested_angles).toBe(2);
    expect(cc.variants_per_angle).toBe(2); // ceil(4/2)
  });
});
