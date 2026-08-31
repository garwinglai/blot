import { describe, it, expect } from "vitest";

import { removeAdSetFromPlan } from "../manualAdEdit";

/**
 * The bug this covers: removing an ad set only ever edited plan_data, so the ads
 * on the cohort row kept an ad_set_index pointing at a set that no longer
 * existed. getCreativeAdSetIndex clamped them into a surviving set and the
 * "deleted" ads reappeared under it. Each test below is one half of the fix —
 * this set's ads are GONE, and the ones after it SHIFT DOWN.
 */

function planData({ adSets = 2 } = {}) {
  return {
    plan_version: "5.0",
    objective: "SALES",
    budget_period: "daily",
    daily_budget_cents: 6000,
    test_structure: { ad_count: 4 },
    campaigns: [{
      objective: "OUTCOME_SALES",
      budget_level: "campaign",
      ad_sets: Array.from({ length: adSets }, (_, i) => ({
        role: i === 0 ? "cold" : "retargeting",
        ad_set_id_local: `local_${i}`,
        daily_budget_cents: 3000,
        targeting: { countries: ["US"], geo_locations: { countries: ["US"] } },
      })),
    }],
  };
}

const ad = (ad_index, ad_set_index) => ({
  ad_index,
  ad_set_index,
  angle: { text: `angle ${ad_index}` },
  status: "complete",
});

/**
 * Mock supabase covering the three reads/writes this function makes: load the
 * plan, load the cohort, then update the plan and upsert the cohort. Captures
 * whatever is written so the assertions read the real payload.
 */
function mockSupabase({ plan, creatives, planUpdateFails = false }) {
  const writes = { plan: null, creatives: null };
  return {
    writes,
    from(table) {
      if (table === "campaign_plans") {
        return {
          select: () => ({
            eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: plan }) }) }),
          }),
          update: (payload) => ({
            eq: () => ({
              eq: () => ({
                select: () => ({
                  single: async () => {
                    if (planUpdateFails) return { data: null, error: { message: "boom" } };
                    writes.plan = payload.plan_data;
                    return { data: { id: plan.id, plan_data: payload.plan_data }, error: null };
                  },
                }),
              }),
            }),
          }),
        };
      }
      if (table === "creative_cohort_drafts") {
        return {
          select: () => ({
            eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { creatives } }) }) }),
          }),
          upsert: (payload) => ({
            select: () => ({
              single: async () => {
                writes.creatives = payload.creatives;
                return { data: { creatives: payload.creatives }, error: null };
              },
            }),
          }),
        };
      }
      // conversations — the ledger append, best-effort and not under test.
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
        update: () => ({ eq: async () => ({ data: null, error: null }) }),
      };
    },
  };
}

const base = { userId: "u1", planId: "p1" };

describe("removeAdSetFromPlan", () => {
  it("deletes the ads that belonged to the removed set", async () => {
    const plan = { id: "p1", status: "draft", plan_data: planData(), conversation_id: null };
    const supabase = mockSupabase({ plan, creatives: [ad(0, 0), ad(1, 0), ad(2, 1)] });

    const res = await removeAdSetFromPlan({ supabase, ...base, adSetIndex: 0 });

    expect(res.ok).toBe(true);
    expect(res.removedAds.sort()).toEqual([0, 1]);
    expect(supabase.writes.creatives.map((c) => c.ad_index)).toEqual([2]);
  });

  it("shifts the surviving ads down so they still point at their own set", async () => {
    const plan = { id: "p1", status: "draft", plan_data: planData({ adSets: 3 }), conversation_id: null };
    const supabase = mockSupabase({ plan, creatives: [ad(0, 0), ad(1, 1), ad(2, 2)] });

    const res = await removeAdSetFromPlan({ supabase, ...base, adSetIndex: 1 });

    expect(res.ok).toBe(true);
    expect(res.removedAds).toEqual([1]);
    // ad 0 stays on set 0; ad 2 was on set 2 and the set below it went away.
    expect(supabase.writes.creatives).toEqual([
      expect.objectContaining({ ad_index: 0, ad_set_index: 0 }),
      expect.objectContaining({ ad_index: 2, ad_set_index: 1 }),
    ]);
  });

  it("drops the ad set from plan_data and moves the plan's ad count", async () => {
    const plan = { id: "p1", status: "draft", plan_data: planData(), conversation_id: null };
    const supabase = mockSupabase({ plan, creatives: [ad(0, 0), ad(1, 0), ad(2, 1)] });

    await removeAdSetFromPlan({ supabase, ...base, adSetIndex: 0 });

    expect(supabase.writes.plan.campaigns[0].ad_sets).toHaveLength(1);
    expect(supabase.writes.plan.test_structure.ad_count).toBe(2); // 4 - 2 removed
  });

  it("refuses to remove the only ad set", async () => {
    const plan = { id: "p1", status: "draft", plan_data: planData({ adSets: 1 }), conversation_id: null };
    const supabase = mockSupabase({ plan, creatives: [ad(0, 0)] });

    const res = await removeAdSetFromPlan({ supabase, ...base, adSetIndex: 0 });

    expect(res).toEqual({ ok: false, error: "last_ad_set" });
    expect(supabase.writes.creatives).toBeNull();
  });

  it("refuses an index that isn't there", async () => {
    const plan = { id: "p1", status: "draft", plan_data: planData(), conversation_id: null };
    const supabase = mockSupabase({ plan, creatives: [] });

    expect(await removeAdSetFromPlan({ supabase, ...base, adSetIndex: 7 }))
      .toEqual({ ok: false, error: "ad_set_not_found" });
    expect(await removeAdSetFromPlan({ supabase, ...base, adSetIndex: null }))
      .toEqual({ ok: false, error: "ad_set_not_found" });
  });

  it("refuses a plan already pushed to Meta", async () => {
    const plan = { id: "p1", status: "pushed", plan_data: planData(), conversation_id: null };
    const supabase = mockSupabase({ plan, creatives: [ad(0, 0)] });

    const res = await removeAdSetFromPlan({ supabase, ...base, adSetIndex: 0 });

    expect(res).toEqual({ ok: false, error: "plan_already_pushed" });
    expect(supabase.writes.creatives).toBeNull();
  });

  it("keeps the ads when the plan write fails", async () => {
    // The whole reason the plan is written first. A failure here must not leave
    // an ad set standing with its ads already deleted.
    const plan = { id: "p1", status: "draft", plan_data: planData(), conversation_id: null };
    const supabase = mockSupabase({ plan, creatives: [ad(0, 0), ad(1, 1)], planUpdateFails: true });

    const res = await removeAdSetFromPlan({ supabase, ...base, adSetIndex: 0 });

    expect(res).toEqual({ ok: false, error: "plan_write_failed" });
    expect(supabase.writes.creatives).toBeNull();
  });
});
