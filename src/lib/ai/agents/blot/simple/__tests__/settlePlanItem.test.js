import { describe, it, expect, vi } from "vitest";
import { createSettlePlanItemTool } from "../settlePlanItem";
import { SETTLED_KEY } from "@/lib/ads/plan/planOpenItems";

vi.mock("@/lib/ads/business/planAudit", () => ({ appendAuditEntry: vi.fn(async () => {}) }));

const COMMITMENT = {
  goal_cost_per_result_cents: 4100,
  fix_before_launch: [{ problem: "The landing page loads in 6.4s on mobile.", fix: "Compress the hero image." }],
  still_open: [{ missing: "What share of leads become customers", changes: "What a lead can cost." }],
};

/**
 * ⚠️ THE ROW THIS FAKE HOLDS IS THE ONE THE TOOL RE-READS, not the one it was constructed with.
 * `ctx.plan` is a turn-old copy and the owner edits ad sets in the panel while Blot is talking, so
 * a tool that writes plan_data back from that copy reverts their edit. Mutating the row between
 * construction and execute is what proves the tool re-reads.
 */
function fakeSupabase(planData) {
  const row = { plan_data: planData };
  const writes = [];
  const q = {};
  q.select = () => q;
  q.eq = () => q;
  q.maybeSingle = async () => ({ data: { plan_data: row.plan_data }, error: null });
  q.update = (patch) => { writes.push(patch); row.plan_data = patch.plan_data; return { eq: () => ({ eq: async () => ({ error: null }) }) }; };
  return { from: () => q, row, writes };
}

const run = (supabase, plan, args) => createSettlePlanItemTool({ supabase, userId: "u1", planId: "pl1", plan })
  .execute(args).then(JSON.parse);

describe("settle_plan_item", () => {
  it("records what settled the item and says what is left", async () => {
    const supabase = fakeSupabase({ objective: "OUTCOME_LEADS", commitment: COMMITMENT });
    const out = await run(supabase, supabase.row.plan_data, { item_id: "fix:0", how: "Re-read their page: 1.9s on mobile now." });
    expect(out.ok).toBe(true);
    expect(supabase.row.plan_data[SETTLED_KEY]["fix:0"].how).toBe("Re-read their page: 1.9s on mobile now.");
    expect(out.still_outstanding).toEqual([{ id: "open:0", what: "What share of leads become customers" }]);
    // The record of what Blot said survives the fix.
    expect(supabase.row.plan_data.commitment.fix_before_launch).toHaveLength(1);
  });

  it("writes against the plan as it stands now, not the copy the turn started with", async () => {
    const stale = { objective: "OUTCOME_LEADS", commitment: COMMITMENT, ad_sets: [{ id: "a" }] };
    const supabase = fakeSupabase({ ...stale, ad_sets: [{ id: "a" }, { id: "b" }] });
    await run(supabase, stale, { item_id: "fix:0", how: "Checked the page, it is fast now." });
    // The ad set added while Blot was talking is still there.
    expect(supabase.row.plan_data.ad_sets).toHaveLength(2);
  });

  it("hands back the real list rather than writing a made-up id", async () => {
    const supabase = fakeSupabase({ objective: "OUTCOME_LEADS", commitment: COMMITMENT });
    const out = await run(supabase, supabase.row.plan_data, { item_id: "fix:7", how: "Something I imagined." });
    expect(out.ok).toBe(false);
    expect(out.error).toBe("not_an_open_item");
    expect(out.open_items.map((i) => i.id)).toEqual(["fix:0", "open:0"]);
    expect(supabase.writes).toHaveLength(0);
  });

  it("says nothing is holding the launch up once the list is clear", async () => {
    const one = { objective: "OUTCOME_LEADS", commitment: { ...COMMITMENT, still_open: [] } };
    const supabase = fakeSupabase(one);
    const out = await run(supabase, one, { item_id: "fix:0", how: "Page rebuilt and re-read." });
    expect(out.still_outstanding).toEqual([]);
    expect(out.say_to_user).toContain("nothing is holding the launch up");
  });
});
