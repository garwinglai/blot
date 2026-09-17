import { describe, it, expect, vi } from "vitest";
import { recordStrategy } from "../recordStrategy";
import { strategyInputSchema } from "../strategySchema";

function fakeSupabase(metadata) {
  const row = { metadata };
  const chain = {
    select: () => chain, eq: () => chain,
    maybeSingle: async () => ({ data: { metadata: row.metadata }, error: null }),
    update: (patch) => { row.metadata = patch.metadata; return { eq: () => ({ eq: async () => ({ error: null }) }) }; },
  };
  return { from: () => chain, row };
}

const ad = (angle) => ({
  angle, angle_strategy: "pain", buyer_reason: "their ads wear out", awareness: "problem_aware",
  hook: "Your ads are tired.", primary_text: "x", headline: "y", creative_source: "generate", asset_id: null, from_owner: false,
});

const leads = (over) => strategyInputSchema.parse({
  objective: "LEADS", objective_why: "they sell through booked calls", daily_budget_cents: 15000,
  budget_origin: "owner_stated", duration_days: 30, duration_why: "a month buys enough leads to read",
  goal_cost_per_result_cents: 2500, goal_cost_basis: "category_estimate", goal_cost_why: "nothing of their own to price it from yet",
  geo: { scope: "national", cities: [], states: [], countries: [], radius_miles: null },
  lead_destination: "INSTANT_FORM", close_rate_pct: null, lead_value_cents: null,
  bid_posture: "neutral", audience: { mode: "advantage_plus", interests: [], reason: "Broad." },
  buyer: { who: "founders", does_today: "hire freelancers", believes: "creative needs a retainer", friction: "trust", trigger: "a tired ad" },
  awareness: "problem_aware", offer: null, ads: [ad("Tired ads"), ad("No retainer")],
  test_plan: { question: "which reason books more calls", compares: "nothing", judged_on: "results" },
  structure_why: "two angles", findings: [{ claim: "They close 1 in 4 calls", source: "owner" }], opening: "A test.", tradeoffs: "", fix_before_launch: [], still_open: [], watch_plan: [{ stretch: "Every day", watch: "Whether it spends and the ads are live", triggers: [{ kind: "delivery", condition: "spend is under half the daily budget for two days", action: "check the ads and budget" }] }], change_summary: null, ...over,
});

const priced = {
  projected: { cents: 23000, source: "category_research" }, revenue_per_order_cents: 180000, break_even_per_sale_cents: 99000,
  weekly_results: 4.6, learning_floor_daily_cents: 165000, days_to_learning_events: 7, budget_verdict: "inadequate",
};

describe("recordStrategy", () => {
  it("sends back a lead destination the owner didn't choose", async () => {
    const research = { product_id: "p1", intake: { close_rate_pct: 10, lead_destination: "WEBSITE" }, sections: { product: { found: true } } };
    const supabase = fakeSupabase({ campaign_research: research });
    const price = vi.fn(async () => priced);
    const out = await recordStrategy({
      supabase, userId: "u1", conversationId: "c1", conversation: { metadata: supabase.row.metadata }, productId: "p1",
      strategy: leads(), readers: { loadProduct: async () => ({ id: "p1" }), loadMarket: async () => null, loadPriorKnowledge: async () => null }, price,
    });
    expect(out).toEqual({ recorded: false, fix_these: ["The owner chose their website for where leads go, so lead_destination is WEBSITE."] });
    expect(price).not.toHaveBeenCalled();
  });

  /** Live 2026-09-14 (d3505d73): the $1,800 price went in as a lead's worth, so a lead broke even at $990 instead of $247.50. */
  it("judges a lead on the numbers the owner said, whatever the proposal carries", async () => {
    const research = { product_id: "p1", intake: { close_rate_pct: 25, lead_value_cents: null }, sections: { product: { found: true } } };
    const supabase = fakeSupabase({ campaign_research: research });
    const price = vi.fn(async () => priced);
    const readers = { loadProduct: async () => ({ id: "p1", price_cents: 180000, margin_percent: 55 }), loadMarket: async () => null, loadPriorKnowledge: async () => null };

    const out = await recordStrategy({
      supabase, userId: "u1", conversationId: "c1", conversation: { metadata: supabase.row.metadata }, productId: "p1",
      strategy: leads({ close_rate_pct: 25, lead_value_cents: 180000 }), readers, price, nowIso: "2026-09-15T00:00:00.000Z",
    });

    expect(out.recorded).toBe(true);
    expect(price).toHaveBeenCalledWith(expect.objectContaining({ closeRatePct: 25, leadValueCents: null }));
    const saved = supabase.row.metadata.campaign_strategy.versions.at(-1);
    expect(saved.strategy).toMatchObject({ close_rate_pct: 25, lead_value_cents: null });
    expect(saved.math.break_even_per_result_cents).toBe(24750);
  });
});
