import { describe, it, expect, vi } from "vitest";
import { createFillCampaignDraftTool } from "../fillCampaignDraft";
import { fakeDraftDb } from "@/lib/ads/cohortDraft/__tests__/fakeDraftDb";
import { seedManualPlan } from "@/lib/ads/plan/seedManualPlan";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";

const PLAN_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

/**
 * Minimal supabase double. Captures the campaign_plans update so the tests can
 * assert what actually WOULD land, and answers the cohort read with nothing.
 */
function makeSupabase({ updateError = null, creatives = [] } = {}) {
  const captured = { update: null };
  return {
    captured,
    rpc: vi.fn(async () => ({ error: null })),
    from(table) {
      if (table === "campaign_plans") {
        return {
          update(payload) {
            captured.update = payload;
            return { eq: () => ({ eq: async () => ({ error: updateError }) }) };
          },
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
        };
      }
      // The plan's ads, through the draft store.
      return fakeDraftDb({ drafts: [{ plan_id: PLAN_ID, user_id: "u1", creatives }] }).from(table);
    },
  };
}

function makeTool(overrides = {}) {
  const supabase = overrides.supabase || makeSupabase();
  const emitted = [];
  const tool = createFillCampaignDraftTool({
    supabase,
    userId: "u1",
    planId: PLAN_ID,
    plan: overrides.plan || seedManualPlan({ objective: "OUTCOME_SALES" }),
    emitSSE: (e) => emitted.push(e),
    ...overrides.ctx,
  });
  return { tool, supabase, emitted };
}

const run = async (tool, changes, summary = "Filling in the basics.") =>
  JSON.parse(await tool.execute({ changes, summary }));

describe("fill_campaign_draft", () => {
  it("writes the field and reports the merged plan", async () => {
    const { tool, supabase } = makeTool();
    const out = await run(tool, [{ field: "budget_cents", new_value: 5000, why: "clears the learning floor" }]);
    expect(out.applied).toBe(true);
    expect(supabase.captured.update.plan_data.budget_cents).toBe(5000);
  });

  it("fans a semantic field across the ad sets, same as the approval card", async () => {
    const { tool, supabase } = makeTool();
    await run(tool, [{ field: "region", new_value: "CA", why: "they only ship to Canada" }]);
    const adSet = getAdSets(supabase.captured.update.plan_data)[0];
    expect(adSet.targeting.geo_locations.countries).toEqual(["CA"]);
  });

  /**
   * The receipt is what "what did you change?" is answered from, so it has to be
   * read off the DATA. A receipt built from the tool's own arguments would
   * happily report a field the merge silently ignored.
   */
  describe("the receipt", () => {
    it("reports the real before → after", async () => {
      const { tool } = makeTool();
      const out = await run(tool, [{ field: "budget_cents", new_value: 5000, why: "floor" }]);
      const row = out.receipt.find((r) => r.field === "Budget");
      expect(row).toEqual({ field: "Budget", from: "$0/day", to: "$50/day" });
    });

    it("stays empty when a change resolves to no actual difference", async () => {
      const plan = seedManualPlan({ objective: "OUTCOME_SALES" });
      plan.objective = "OUTCOME_LEADS";
      plan.campaigns[0].objective = "OUTCOME_LEADS";
      const { tool } = makeTool({ plan });
      const out = await run(tool, [{ field: "objective", new_value: "OUTCOME_LEADS", why: "already leads" }]);
      expect(out.receipt).toEqual([]);
    });
  });

  describe("what it refuses", () => {
    it("will not write ad copy or angles — those are a conversation", async () => {
      const { tool, supabase } = makeTool();
      const out = await run(tool, [{ field: "test_angles", new_value: 3, why: "three angles" }]);
      expect(out.error).toBe("unsupported_fields");
      expect(supabase.captured.update).toBeNull();
    });

    it("will not add or remove ad sets — that is the owner's structural call", async () => {
      const { tool, supabase } = makeTool();
      const out = await run(tool, [{ field: "add_ad_set", new_value: { role: "prospecting" }, why: "test a second audience" }]);
      expect(out.error).toBe("unsupported_fields");
      expect(supabase.captured.update).toBeNull();
    });

    it("refuses the whole call when one field is off-limits, rather than half-applying", async () => {
      const { tool, supabase } = makeTool();
      const out = await run(tool, [
        { field: "budget_cents", new_value: 5000, why: "floor" },
        { field: "test_angles", new_value: 3, why: "angles" },
      ]);
      expect(out.error).toBe("unsupported_fields");
      expect(supabase.captured.update).toBeNull();
    });

    it("does nothing without a draft in scope", async () => {
      const { tool } = makeTool({ ctx: { planId: null, plan: null } });
      const out = await run(tool, [{ field: "budget_cents", new_value: 5000, why: "floor" }]);
      expect(out.error).toBe("no_draft_in_context");
    });
  });

  /**
   * ⚠️ A FAILED WRITE MUST NOT COME BACK LOOKING LIKE A SUCCESS. The model reads
   * this result and tells the owner what it did; "applied" on a write that threw
   * is how Blot reports work that never happened.
   */
  it("says plainly when the write failed, and lifts the form's dim", async () => {
    const supabase = makeSupabase({ updateError: { message: "boom" } });
    const { tool, emitted } = makeTool({ supabase });
    const out = await run(tool, [{ field: "budget_cents", new_value: 5000, why: "floor" }]);
    expect(out.applied).toBeUndefined();
    expect(out.error).toBe("write_failed");
    expect(out.hint).toContain("do NOT describe the change as if it landed");
    expect(emitted.at(-1)).toMatchObject({ type: "plan_filled", failed: true });
  });

  describe("the form's loading state", () => {
    it("dims on the way in and clears on the way out", async () => {
      const { tool, emitted } = makeTool();
      await run(tool, [{ field: "budget_cents", new_value: 5000, why: "floor" }]);
      expect(emitted.map((e) => e.type)).toEqual(["plan_filling", "plan_filled"]);
      expect(emitted[1].plan_data.budget_cents).toBe(5000);
    });

    it("never dims for a call it refuses outright", async () => {
      const { tool, emitted } = makeTool();
      await run(tool, [{ field: "test_angles", new_value: 3, why: "angles" }]);
      expect(emitted).toEqual([]);
    });
  });

  it("hands back what is still missing, counting the ad boxes", async () => {
    const completeAd = {
      ad_index: 0,
      ad_set_index: 0,
      angle: { label: "Speed" },
      asset_id: "11111111-1111-1111-1111-111111111111",
      cta: "SHOP_NOW",
      copy: { primary_texts: [{ text: "hi" }], headlines: [{ text: "yo" }] },
      landing_url: "https://shop.example.com/speed",
    };
    const supabase = makeSupabase({ creatives: [completeAd] });
    const { tool } = makeTool({ supabase });
    const out = await run(tool, [{ field: "budget_cents", new_value: 5000, why: "floor" }]);
    // Budget is set now, so it is gone from the list; schedule and region are not.
    expect(out.still_missing.join(" ")).not.toContain("Budget");
    expect(out.still_missing.join(" ")).toContain("Schedule");
    expect(out.still_missing.join(" ")).not.toContain("At least one finished ad");
  });
});
