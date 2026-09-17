import { describe, it, expect } from "vitest";
import { toBuildInput } from "../toBuildInput";
import { campaignPlanInputSchema } from "@/lib/ai/agents/blot/simple/proposeCampaignPlan";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const ASSET = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const ad = (over = {}) => ({
  angle: "Fire your agency", angle_strategy: "cost_value", buyer_reason: "they pay $3k a month for slow work",
  awareness: "solution_aware", hook: "Your agency costs more than your ads.", primary_text: "Body", headline: "Head",
  creative_source: "generate", asset_id: null, from_owner: false, ...over,
});

const strategy = (over = {}) => ({
  objective: "SALES", objective_why: "purchases are what the pixel records", daily_budget_cents: 30000,
  budget_origin: "owner_stated", duration_days: 14,
  goal_cost_per_result_cents: 4000, goal_cost_basis: "category_estimate", goal_cost_why: "the category projection is all this account has yet",
  geo: { scope: "national", cities: [], states: [], countries: [], radius_miles: null },
  lead_destination: null, close_rate_pct: null, lead_value_cents: null,
  bid_posture: "neutral", audience: { mode: "advantage_plus", interests: [], reason: "Broad lets Meta find buyers from the creative." },
  buyer: { who: "owners", does_today: "x", believes: "x", friction: "x", trigger: "x" },
  awareness: "solution_aware", offer: null,
  ads: [ad(), ad({ angle: "Launch in a minute", angle_strategy: "time_saving" })],
  findings: [{ claim: "x", source: "page" }],
  opening: "A test.", tradeoffs: "", fix_before_launch: [], still_open: [], 
  watch_plan: [{ stretch: "Every day", watch: "Whether it spends", triggers: [{ kind: "delivery", condition: "spend stalls", action: "check it" }] }],
  change_summary: null, ...over,
});

const research = (intake = {}) => ({ intake: { goal: "more sales at a profit", objective: "SALES", stated_cost_per_result_cents: 4400, ...intake } });

const build = (over = {}, intake) => toBuildInput({ strategy: strategy(over), research: research(intake), productId: PRODUCT });

describe("toBuildInput planArgs", () => {
  it("carries the agreed plan and nothing the strategy left empty", () => {
    const { planArgs } = build();
    expect(planArgs).toEqual({
      product_id: PRODUCT,
      objective: "SALES",
      objective_origin: "user_stated",
      daily_budget_cents: 30000,
      budget_origin: "user_stated",
      duration_days: 14,
      audience_type: "cold",
      geo_scope: "national",
      stated_cpa_cents: 4400,
      ad_count: 2,
      user_creative_count: 0,
      provided_creative_count: 2,
      campaign_goal: "more sales at a profit",
      bid_posture: "neutral",
      targeting_reason: "Broad lets Meta find buyers from the creative.",
    });
  });

  it("parses against the plan pipeline's input schema", () => {
    const { planArgs } = build({
      objective: "LEADS", lead_destination: "INSTANT_FORM", close_rate_pct: 20,
      geo: { scope: "city", cities: [{ name: "Atlanta", region: "GA", country: null }], states: [], countries: [], radius_miles: null },
      audience: { mode: "interest_bound", interests: ["Yoga"], reason: "Yoga buyers only." },
      offer: { type: "lead_magnet", description: "Free guide", margin_impact_pct_points: null, aov_impact_pct: null, new_customer_only: false, applies_to_ad_index: 1 },
    });
    const { provided_creative_count: _floor, ...schemaArgs } = planArgs;
    const parsed = campaignPlanInputSchema.parse(schemaArgs);
    expect(Object.keys(parsed).sort()).toEqual(Object.keys(schemaArgs).sort());
  });

  it("reads a budget Blot recommended and the owner agreed as a deferral, never an inference", () => {
    expect(build({ budget_origin: "blot_recommended" }).planArgs.budget_origin).toBe("user_deferred");
  });

  it("passes the leads fields only when the strategy has them", () => {
    const { planArgs } = build({ objective: "LEADS", lead_destination: "WEBSITE", close_rate_pct: 25, lead_value_cents: null }, { objective: "LEADS" });
    expect(planArgs).toMatchObject({ objective: "LEADS", lead_destination: "WEBSITE", close_rate_pct: 25 });
    expect(planArgs).not.toHaveProperty("lead_value_cents");
  });

  it("uses the owner's stated cost per result only for the objective they stated it for", () => {
    expect(build({}, { objective: "SALES" }).planArgs.stated_cpa_cents).toBe(4400);
    expect(build({ objective: "LEADS" }, { objective: "SALES" }).planArgs).not.toHaveProperty("stated_cpa_cents");
    expect(toBuildInput({ strategy: strategy(), research: null, productId: PRODUCT }).planArgs).not.toHaveProperty("stated_cpa_cents");
  });

  it("maps each geo scope to its own companion field", () => {
    const geo = (g) => build({ geo: { cities: [], states: [], countries: [], radius_miles: null, ...g } }).planArgs;

    const city = geo({ scope: "city", cities: [{ name: "Portland", region: "OR", country: null }, { name: "Toronto", region: null, country: "CA" }] });
    expect(city.geo_cities).toEqual([{ name: "Portland", region: "OR" }, { name: "Toronto", country: "CA" }]);

    expect(geo({ scope: "regional", states: ["CA", "NY"] })).toMatchObject({ geo_scope: "regional", geo_states: ["CA", "NY"] });
    expect(geo({ scope: "international", countries: ["US", "CA"] })).toMatchObject({ geo_countries: ["US", "CA"] });
    expect(geo({ scope: "national", countries: ["GB"] }).geo_countries).toEqual(["GB"]);

    const local = geo({ scope: "local", radius_miles: 15, states: ["CA"] });
    expect(local).toMatchObject({ geo_scope: "local", geo_radius_miles: 15 });
    expect(local).not.toHaveProperty("geo_states");

    const national = geo({ scope: "national" });
    expect(national).not.toHaveProperty("geo_countries");
    expect(national).not.toHaveProperty("geo_radius_miles");
  });

  it("carries the offer field for field, pin included", () => {
    const offer = { type: "guarantee", description: "Money back in 60 days", margin_impact_pct_points: 3, aov_impact_pct: null, new_customer_only: true, applies_to_ad_index: 1 };
    expect(build({ offer }).planArgs.offer).toEqual(offer);
    expect(build().planArgs).not.toHaveProperty("offer");
  });

  it("sends interests only when Blot bound delivery to them", () => {
    const bound = { mode: "interest_bound", interests: ["Yoga", "Pilates"], reason: "Niche enough to bind." };
    expect(build({ audience: bound }).planArgs.seed_interests).toEqual(["Yoga", "Pilates"]);
    // Under Advantage+ Meta delivers past them, so they would describe an audience nobody has.
    expect(build({ audience: { ...bound, mode: "advantage_plus" } }).planArgs).not.toHaveProperty("seed_interests");
    expect(build().planArgs).not.toHaveProperty("seed_interests");
  });
});

describe("toBuildInput angles and asset mapping", () => {
  const ads = [
    ad({ angle: "Price", creative_source: "owner_asset", asset_id: ASSET }),
    ad({ angle: "Speed", angle_strategy: "time_saving", hook: "Live in a minute." }),
    ad({ angle: "Price", creative_source: "owner_reference", asset_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }),
    ad({ angle: "Proof", creative_source: "owner_reference", asset_id: null }),
  ];

  it("gives every ad its own angle entry, in strategy order, even when two share an angle", () => {
    const { angles } = build({ ads });
    expect(angles.map((a) => a.label)).toEqual(["Price", "Speed", "Price", "Proof"]);
    expect(angles.every((a) => a.ad_count_in_angle === 1 && a.recommended_format === "image")).toBe(true);
    expect(angles[1]).toEqual({
      label: "Speed", angle_strategy: "time_saving", buyer_reason: "they pay $3k a month for slow work",
      awareness: "solution_aware", hook: "Live in a minute.", recommended_format: "image", ad_count_in_angle: 1,
    });
  });

  it("drops each owner's finished ad into its own box and maps nothing else", () => {
    const { assetMapping, planArgs } = build({ ads });
    expect(assetMapping).toEqual([{ ad_index: 0, source: "library", asset_id: ASSET, use: "drop_in" }]);
    expect(planArgs).toMatchObject({ ad_count: 4, user_creative_count: 1, provided_creative_count: 4 });
  });
});
