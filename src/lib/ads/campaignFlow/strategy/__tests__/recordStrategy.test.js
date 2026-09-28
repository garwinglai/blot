import { describe, it, expect, vi } from "vitest";
import { recordStrategy } from "../recordStrategy";
import { strategySchema } from "../strategySchema";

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
  hook: "Your ads are tired.", primary_text: "x", headline: "y", description: "z", creative_source: "generate", asset_id: null, from_owner: false,
});

const leads = (over) => strategySchema.parse({
  objective: "LEADS", optimization_event: "LEAD", special_ad_categories: [], objective_why: "they sell through booked calls", daily_budget_cents: 15000,
  budget_origin: "owner_stated", duration_days: 30, duration_why: "a month buys enough leads to read",
  goal_cost_per_result_cents: 2500, goal_cost_basis: "category_estimate", goal_cost_why: "nothing of their own to price it from yet",
  geo: { scope: "national", cities: [], states: [], countries: [], radius_miles: null },
  lead_destination: "INSTANT_FORM", close_rate_pct: null, lead_value_cents: null,
  structure: { customer_list_id: null, retention_ad_set: false, budget_control: "cbo", why: "No customer list to use." },
  bid_posture: "neutral", audience: { mode: "advantage_plus", interests: [], reason: "Broad." },
  buyer: { who: "founders", does_today: "hire freelancers", believes: "creative needs a retainer", friction: "trust", trigger: "a tired ad" },
  awareness: "problem_aware", offer: null, ads: [ad("Tired ads"), ad("No retainer")],
  test_plan: { question: "which reason books more calls", compares: "nothing" },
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

  /**
   * Blot no longer retypes the ads into propose_strategy: they are the agreed set on record,
   * copied in by the server. So what it proposes cannot reach the build, and an ad the owner
   * agreed cannot block the strategy either, since Blot has no field left to fix it with.
   */
  it("builds the ads the owner agreed, not the ones in the proposal", async () => {
    const agreedAd = { ...ad("Tired ads"), picture_direction: "", hook: "Agreed hook" };
    const campaign_angles = {
      version: 1, product_id: "p1", current: 1, agreed_at: "2026-09-15T00:00:00.000Z", agreed_version: 1,
      versions: [{ n: 1, ads: [agreedAd, { ...agreedAd, angle: "No retainer", asset_id: "never-shared" }] }],
    };
    const research = { product_id: "p1", intake: {}, sections: { product: { found: true } } };
    const supabase = fakeSupabase({ campaign_research: research, campaign_angles });
    const out = await recordStrategy({
      supabase, userId: "u1", conversationId: "c1", conversation: { metadata: supabase.row.metadata }, productId: "p1",
      strategy: leads({ ads: [ad("Invented")] }), price: vi.fn(async () => priced), nowIso: "2026-09-15T00:00:00.000Z",
      readers: { loadProduct: async () => ({ id: "p1" }), loadMarket: async () => null, loadPriorKnowledge: async () => null },
    });

    expect(out.recorded).toBe(true);
    const { ads } = supabase.row.metadata.campaign_strategy.versions.at(-1).strategy;
    expect(ads.map((a) => a.hook)).toEqual(["Agreed hook", "Agreed hook"]);
    expect(ads[0]).not.toHaveProperty("picture_direction");
  });
});

/**
 * ⚠️ "WE NEVER ASKED" IS NOT "THEY MEANT SOMETHING ELSE". The guard is right that a cost stated for
 * one objective must not price another — but 66 of the 82 conversations on record have a NULL
 * intake objective, because the owner named a goal ("signups") and never a campaign type. Reading
 * that as a mismatch threw away the owner's own measured cost four times in five, and that figure
 * is the single piece of evidence that outranks a category benchmark (it is what lets a goal rest
 * on `owner_stated` at all — see checkStrategy's HAS_GOAL_EVIDENCE).
 */
describe("the owner's own cost per result reaching the pricing", () => {
  const withIntake = (intake) => ({ product_id: "p1", intake, sections: { product: { found: true } } });
  const priceWith = async (intake) => {
    const supabase = fakeSupabase({ campaign_research: withIntake(intake) });
    const price = vi.fn(async () => priced);
    await recordStrategy({
      supabase, userId: "u1", conversationId: "c1", conversation: { metadata: supabase.row.metadata }, productId: "p1",
      strategy: leads(), readers: { loadProduct: async () => ({ id: "p1" }), loadMarket: async () => null, loadPriorKnowledge: async () => null }, price,
    });
    return price.mock.calls[0][0].statedCpaCents;
  };

  it("passes it through when nobody recorded a campaign type", async () => {
    expect(await priceWith({ objective: null, stated_cost_per_result_cents: 8000, lead_destination: "INSTANT_FORM" })).toBe(8000);
  });

  it("passes it through when the objective matches", async () => {
    expect(await priceWith({ objective: "LEADS", stated_cost_per_result_cents: 8000, lead_destination: "INSTANT_FORM" })).toBe(8000);
  });

  // The real mismatch still drops it: a cost per SALE must not price a leads campaign.
  it("drops it on a genuine mismatch", async () => {
    expect(await priceWith({ objective: "SALES", stated_cost_per_result_cents: 8000, lead_destination: "INSTANT_FORM" })).toBeNull();
  });
});

