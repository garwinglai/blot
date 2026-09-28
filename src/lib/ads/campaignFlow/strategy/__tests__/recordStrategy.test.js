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

/** What the owner chose before the build: two angles, a concept under each, and a picture source for each. */
const option = (label) => ({ label, argument: "a", buyer_reason: "their ads wear out", angle_strategy: "pain", awareness: "problem_aware" });
const concept = (id, angle, i) => ({ id, angle, hook: `${angle}, the hook`, idea: "i", angle_index: i });
const CONCEPTS = [concept("1a", "Tired ads", 0), concept("2a", "No retainer", 1)];
const CHOSEN = {
  campaign_angle_pick: { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, options: [option("Tired ads"), option("No retainer")] }], chosen_at: "t", chosen_version: 1, chosen: [option("Tired ads"), option("No retainer")] },
  campaign_concepts: { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, concepts: CONCEPTS }], chosen_at: "t", chosen_version: 1, chosen: CONCEPTS, chosen_by: "owner" },
  campaign_images: { version: 1, product_id: "p1", asked_at: "t", concept_ids: ["1a", "2a"], choices: [{ concept_id: "1a", source: "generate" }, { concept_id: "2a", source: "describe", description: "a founder asleep at the desk" }] },
};
// What Blot writes for each ad at the build: the copy, by concept id.
const COPY = [
  { concept_id: "1a", primary_text: "x", headline: "y", description: "z" },
  { concept_id: "2a", primary_text: "x2", headline: "y2", description: "z2" },
];

const leads = (over) => ({ ...strategySchema.parse({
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
}), ads: over?.copy || COPY });

const priced = {
  projected: { cents: 23000, source: "category_research" }, revenue_per_order_cents: 180000, break_even_per_sale_cents: 99000,
  weekly_results: 4.6, learning_floor_daily_cents: 165000, days_to_learning_events: 7, budget_verdict: "inadequate",
};

describe("recordStrategy", () => {
  it("sends back a lead destination the owner didn't choose", async () => {
    const research = { product_id: "p1", intake: { close_rate_pct: 10, lead_destination: "WEBSITE" }, sections: { product: { found: true } } };
    const supabase = fakeSupabase({ campaign_research: research, ...CHOSEN });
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
    const supabase = fakeSupabase({ campaign_research: research, ...CHOSEN });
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
   * ⚠️ BLOT WRITES THE COPY, THE OWNER'S CHOICES FILL THE REST. The hook is the concept's word
   * for word, the angle and its motivation are the angle they picked, and the picture is
   * what they said at the images step, so nothing they chose can drift on the way to Meta.
   */
  it("builds each ad from what the owner chose, with Blot's copy on it", async () => {
    const research = { product_id: "p1", intake: { lead_destination: "INSTANT_FORM" }, sections: { product: { found: true } } };
    const supabase = fakeSupabase({ campaign_research: research, ...CHOSEN });
    const out = await recordStrategy({
      supabase, userId: "u1", conversationId: "c1", conversation: { metadata: supabase.row.metadata }, productId: "p1",
      strategy: leads(), price: vi.fn(async () => priced), nowIso: "2026-09-15T00:00:00.000Z",
      readers: { loadProduct: async () => ({ id: "p1" }), loadMarket: async () => null, loadPriorKnowledge: async () => null },
    });

    expect(out.recorded).toBe(true);
    const { ads } = supabase.row.metadata.campaign_strategy.versions.at(-1).strategy;
    expect(ads.map((a) => a.hook)).toEqual(["Tired ads, the hook", "No retainer, the hook"]);
    expect(ads.map((a) => a.primary_text)).toEqual(["x", "x2"]);
    expect(ads[0]).toMatchObject({ angle: "Tired ads", angle_strategy: "pain", concept_id: "1a", creative_source: "generate", picture_direction: null });
    expect(ads[1]).toMatchObject({ picture_direction: "a founder asleep at the desk" });
  });

  it("sends back copy that misses a chosen concept or names one nobody chose", async () => {
    const research = { product_id: "p1", intake: { lead_destination: "INSTANT_FORM" }, sections: { product: { found: true } } };
    const supabase = fakeSupabase({ campaign_research: research, ...CHOSEN });
    const out = await recordStrategy({
      supabase, userId: "u1", conversationId: "c1", conversation: { metadata: supabase.row.metadata }, productId: "p1",
      strategy: leads({ copy: [COPY[0], { ...COPY[1], concept_id: "9z" }] }), price: vi.fn(async () => priced),
      readers: { loadProduct: async () => ({ id: "p1" }), loadMarket: async () => null, loadPriorKnowledge: async () => null },
    });
    expect(out.recorded).toBe(false);
    expect(out.fix_these.join(" ")).toContain("Missing: 2a");
    expect(out.fix_these.join(" ")).toContain("9z");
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
    const supabase = fakeSupabase({ campaign_research: withIntake(intake), ...CHOSEN });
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

