import { describe, it, expect } from "vitest";
import { syncPlanCounts } from "../tools/sharedHelpers";

// Minimal supabase mock that records campaign_plans.update payloads. The
// helper calls: from("campaign_plans").update({plan_data}).eq().eq() and
// awaits the result, so the chain must be awaitable after the eq() calls.
function buildSupabaseMock() {
  const updates = [];
  const supabase = {
    from(table) {
      return {
        update(payload) {
          updates.push({ table, payload });
          const chain = {
            eq() { return chain; },
            then(resolve) { resolve({ error: null }); },
          };
          return chain;
        },
      };
    },
  };
  return { supabase, updates };
}

const PLAN_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";

describe("syncPlanCounts — propagate creative-phase counts back to the plan", () => {
  it("fixes the 1→2 drift: updates v4 creative_capacity angles to the committed set", async () => {
    const { supabase, updates } = buildSupabaseMock();
    // Plan promised 1 angle / 2 ads; user committed 2 angles / 2 ads.
    const planData = {
      creative_capacity: { total_creatives: 2, suggested_angles: 1, variants_per_angle: 2, confidence: "tight" },
    };
    await syncPlanCounts(supabase, USER_ID, PLAN_ID, planData, { adCount: 2, angleCount: 2 });

    expect(updates).toHaveLength(1);
    const cc = updates[0].payload.plan_data.creative_capacity;
    expect(cc.total_creatives).toBe(2);
    expect(cc.suggested_angles).toBe(2); // was 1 — now matches what we build
    expect(cc.variants_per_angle).toBe(1); // ceil(2/2)
    expect(cc.confidence).toBe("tight"); // untouched fields preserved
  });

  it("updates the v5 test_structure shape when present", async () => {
    const { supabase, updates } = buildSupabaseMock();
    const planData = {
      test_structure: { ad_count: 6, angles_planned: 3, ads_per_angle: 2, structure_option: "A" },
    };
    await syncPlanCounts(supabase, USER_ID, PLAN_ID, planData, { adCount: 4, angleCount: 4 });

    const ts = updates[0].payload.plan_data.test_structure;
    expect(ts.ad_count).toBe(4);
    expect(ts.angles_planned).toBe(4);
    expect(ts.ads_per_angle).toBe(1); // ceil(4/4)
    expect(ts.structure_option).toBe("A"); // preserved
  });

  it("updates BOTH shapes when both exist so every read path agrees", async () => {
    const { supabase, updates } = buildSupabaseMock();
    const planData = {
      test_structure: { ad_count: 2, angles_planned: 1 },
      creative_capacity: { total_creatives: 2, suggested_angles: 1 },
    };
    await syncPlanCounts(supabase, USER_ID, PLAN_ID, planData, { adCount: 3, angleCount: 2 });

    const pd = updates[0].payload.plan_data;
    expect(pd.test_structure.ad_count).toBe(3);
    expect(pd.test_structure.angles_planned).toBe(2);
    expect(pd.creative_capacity.total_creatives).toBe(3);
    expect(pd.creative_capacity.suggested_angles).toBe(2);
  });

  it("clamps angles ≤ ads (the standing invariant)", async () => {
    const { supabase, updates } = buildSupabaseMock();
    const planData = { creative_capacity: { total_creatives: 1, suggested_angles: 1 } };
    await syncPlanCounts(supabase, USER_ID, PLAN_ID, planData, { adCount: 3, angleCount: 5 });

    const cc = updates[0].payload.plan_data.creative_capacity;
    expect(cc.total_creatives).toBe(3);
    expect(cc.suggested_angles).toBe(3); // clamped from 5 down to ad count
    expect(cc.variants_per_angle).toBe(1);
  });

  it("no-ops (no write) when the plan carries neither shape", async () => {
    const { supabase, updates } = buildSupabaseMock();
    await syncPlanCounts(supabase, USER_ID, PLAN_ID, {}, { adCount: 2, angleCount: 2 });
    expect(updates).toHaveLength(0);
  });

  it("no-ops on invalid counts rather than writing garbage", async () => {
    const { supabase, updates } = buildSupabaseMock();
    const planData = { creative_capacity: { total_creatives: 2, suggested_angles: 1 } };
    await syncPlanCounts(supabase, USER_ID, PLAN_ID, planData, { adCount: 2, angleCount: 0 });
    expect(updates).toHaveLength(0);
  });
});
