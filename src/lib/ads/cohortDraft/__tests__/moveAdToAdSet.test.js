import { describe, it, expect } from "vitest";

import { moveAdToAdSet } from "../manualAdEdit";

// Moving an ad changes only its box. The plan's ad count is a campaign total, so the
// plan must not be written at all.

const plan = (adSets = 2, status = "draft") => ({
  id: "plan-1",
  status,
  plan_data: { campaigns: [{ ad_sets: Array.from({ length: adSets }, (_, i) => ({ role: i ? "retargeting" : "cold" })) }] },
});
const ad = (ad_index, ad_set_index) => ({ ad_index, ad_set_index, angle: { text: `angle ${ad_index}` }, status: "complete" });

function mockSupabase({ planRow, creatives }) {
  const writes = { plan: null, creatives: null };
  return {
    writes,
    from(table) {
      if (table === "campaign_plans") {
        return {
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: planRow }) }) }) }),
          update: (payload) => { writes.plan = payload; throw new Error("a move must not write the plan"); },
        };
      }
      return {
        select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { creatives } }) }) }) }),
        upsert: (payload) => ({
          select: () => ({ single: async () => { writes.creatives = payload.creatives; return { data: { creatives: payload.creatives }, error: null }; } }),
        }),
      };
    },
  };
}

describe("moveAdToAdSet", () => {
  it("moves one ad into the target set and leaves every other box and the plan untouched", async () => {
    const supabase = mockSupabase({ planRow: plan(), creatives: [ad(0, 0), ad(1, 0), ad(2, 1)] });
    const result = await moveAdToAdSet({ supabase, userId: "u", planId: "plan-1", adIndex: 1, adSetIndex: 1 });
    expect(result).toMatchObject({ ok: true, adIndex: 1, adSetIndex: 1, moved: true });
    expect(supabase.writes.creatives.map((c) => [c.ad_index, c.ad_set_index])).toEqual([[0, 0], [1, 1], [2, 1]]);
    expect(supabase.writes.plan).toBeNull();
  });

  it("pins the index on a box that never stored one, so inference cannot move it back", async () => {
    const supabase = mockSupabase({ planRow: plan(), creatives: [{ ad_index: 0, ad_set_role: "retargeting" }] });
    const result = await moveAdToAdSet({ supabase, userId: "u", planId: "plan-1", adIndex: 0, adSetIndex: 1 });
    expect(result.ok).toBe(true);
    expect(supabase.writes.creatives[0].ad_set_index).toBe(1);
  });

  it("writes nothing when the ad is already there", async () => {
    const supabase = mockSupabase({ planRow: plan(), creatives: [ad(0, 1)] });
    const result = await moveAdToAdSet({ supabase, userId: "u", planId: "plan-1", adIndex: 0, adSetIndex: 1 });
    expect(result).toMatchObject({ ok: true, moved: false });
    expect(supabase.writes.creatives).toBeNull();
  });

  it("refuses a missing index rather than treating it as 0", async () => {
    const supabase = mockSupabase({ planRow: plan(), creatives: [ad(0, 0)] });
    expect(await moveAdToAdSet({ supabase, userId: "u", planId: "plan-1", adIndex: null, adSetIndex: 1 })).toEqual({ ok: false, error: "ad_not_found" });
    expect(await moveAdToAdSet({ supabase, userId: "u", planId: "plan-1", adIndex: 0, adSetIndex: undefined })).toEqual({ ok: false, error: "ad_set_not_found" });
  });

  it("refuses a set that does not exist, an ad that does not exist, and a plan already on Meta", async () => {
    const creatives = [ad(0, 0)];
    expect(await moveAdToAdSet({ supabase: mockSupabase({ planRow: plan(), creatives }), userId: "u", planId: "p", adIndex: 0, adSetIndex: 5 }))
      .toEqual({ ok: false, error: "ad_set_not_found" });
    expect(await moveAdToAdSet({ supabase: mockSupabase({ planRow: plan(), creatives }), userId: "u", planId: "p", adIndex: 7, adSetIndex: 1 }))
      .toEqual({ ok: false, error: "ad_not_found" });
    expect(await moveAdToAdSet({ supabase: mockSupabase({ planRow: plan(2, "pushed"), creatives }), userId: "u", planId: "p", adIndex: 0, adSetIndex: 1 }))
      .toEqual({ ok: false, error: "plan_already_pushed" });
  });
});
