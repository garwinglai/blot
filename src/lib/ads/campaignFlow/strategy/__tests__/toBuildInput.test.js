import { describe, it, expect } from "vitest";
import { toBuildInput } from "../toBuildInput";
import { campaignPlanInputSchema } from "@/lib/ai/agents/blot/simple/proposeCampaignPlan";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const ASSET = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const ad = (over = {}) => ({
  angle: "Fire your agency", angle_strategy: "cost_value", buyer_reason: "they pay $3k a month for slow work",
  awareness: "solution_aware", hook: "Your agency costs more than your ads.", primary_text: "Body", headline: "Head", description: "Desc",
  creative_source: "generate", asset_id: null, from_owner: false, ...over,
});

const strategy = (over = {}) => ({
  objective: "SALES", optimization_event: { LEADS: "LEAD", TRAFFIC: "LINK_CLICK" }[over.objective] || "PURCHASE", special_ad_categories: [], objective_why: "purchases are what the pixel records", daily_budget_cents: 30000,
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

  /** The list the strategy chose is what the builder excludes from prospecting and, with retention, targets. */
  it("sends the customer list the strategy chose, and none when it chose none", () => {
    const LIST = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const { planArgs } = build({ structure: { customer_list_id: LIST, retention_ad_set: true, budget_control: "abo", why: "They reorder." } });
    expect(planArgs).toMatchObject({ audience_type: "warm", customer_list_id: LIST });
    const { provided_creative_count: _floor, ...schemaArgs } = planArgs;
    expect(campaignPlanInputSchema.parse(schemaArgs)).toMatchObject({ audience_type: "warm", customer_list_id: LIST });
    expect(build({ structure: { customer_list_id: null, retention_ad_set: false, budget_control: "cbo", why: "No list." } }).planArgs)
      .toMatchObject({ audience_type: "cold" });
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

  const REF = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const creativesSaying = (use) => ({ version: 1, product_id: PRODUCT, at: "t", images: [{ asset_id: REF, use, note: null }] });
  const mapWith = (creatives) => toBuildInput({ strategy: strategy({ ads }), research: research(), productId: PRODUCT, creatives }).assetMapping;

  /**
   * ⚠️ AN owner_reference WITH AN asset_id USED TO BIND NOTHING AT ALL. Only owner_asset
   * was mapped, and researchReferenceMapping covers only the other reference case (an Ad
   * Library ad dragged in, which travels by url and has no assets row). So a picture the
   * owner shared and asked to have something built from fell through both, reached
   * applyAssetMapping as nothing, and the box generated from scratch — the silent drop
   * that function's own comments warn about. Nothing could ask for that use until the
   * assets step existed, which is why it never surfaced.
   */
  it("binds every picture of theirs, the finished ad and the reference alike", () => {
    const { assetMapping, planArgs } = build({ ads });
    expect(assetMapping).toEqual([
      { ad_index: 0, source: "library", asset_id: ASSET, use: "drop_in" },
      { ad_index: 2, source: "library", asset_id: REF, use: "like_this" },
    ]);
    // Ad 4 is the OTHER reference case: no asset_id, so it binds by url in strategyBuild.
    expect(planArgs).toMatchObject({ ad_count: 4, user_creative_count: 1, provided_creative_count: 4 });
  });

  /**
   * The fidelity is what the owner agreed about that PICTURE at the assets step, so it
   * comes off that record and not off the ad. "Rebuild it for my product" keeps the
   * layout; anything else restages the idea, because copying a layout is the stronger
   * claim and has to have been asked for.
   */
  it("replicates a layout only when the owner asked for that picture to be rebuilt", () => {
    expect(mapWith(creativesSaying("remake_for_product"))[1].use).toBe("replicate");
    expect(mapWith(creativesSaying("inspiration"))[1].use).toBe("like_this");
    // No record at all (an older conversation) restages rather than copies.
    expect(mapWith(null)[1].use).toBe("like_this");
  });
});

/**
 * ⚠️ AN ANGLE CAN CARRY MORE THAN ONE AD, AND THE BOXES STILL HAVE TO LINE UP.
 *
 * The grouping is carried by a shared `angle` label on a FLAT array, because position is
 * identity the whole way down: `seedCreativesFromAngles` walks these entries in order
 * handing each one box, `seedStrategyBoxes` binds `ads[box.ad_index]`'s copy to it, and
 * the picture directions the owner gave are merged by position. So this stays one entry
 * per AD — collapsing it to one entry per ANGLE would give every ad in an angle the
 * first one's hook and picture.
 */
describe("an angle carrying two ads", () => {
  const grouped = {
    ads: [
      ad({ hook: "Your agency costs more than your ads." }),
      ad({ hook: "$3,000 a month for two ads and a report." }),
      ad({ angle: "Launch in a minute", angle_strategy: "time_saving", buyer_reason: "they lose a week per launch", hook: "Live before your coffee goes cold." }),
    ],
  };

  it("keeps one entry per ad, so each one keeps its own hook", () => {
    const { angles } = build(grouped);
    expect(angles.map((a) => a.label)).toEqual(["Fire your agency", "Fire your agency", "Launch in a minute"]);
    expect(angles.map((a) => a.hook)).toEqual([
      "Your agency costs more than your ads.",
      "$3,000 a month for two ads and a report.",
      "Live before your coffee goes cold.",
    ]);
    // Each entry seeds exactly one box; the angle's size is read off the repeated label.
    expect(angles.every((a) => a.ad_count_in_angle === 1)).toBe(true);
  });

  // Two ads arguing one case share everything the ANGLE owns and nothing the AD owns.
  it("gives an angle's ads the same motivation and the same buyer reason", () => {
    const { angles } = build(grouped);
    expect(angles[0].angle_strategy).toBe(angles[1].angle_strategy);
    expect(angles[0].buyer_reason).toBe(angles[1].buyer_reason);
    expect(angles[2].angle_strategy).not.toBe(angles[0].angle_strategy);
  });

  // The plan is sized on ADS, which is what the budget is split across.
  it("counts ads, not angles, for the plan", () => {
    expect(build(grouped).planArgs.ad_count).toBe(3);
  });
});
