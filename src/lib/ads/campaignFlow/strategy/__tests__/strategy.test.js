import { describe, it, expect } from "vitest";
import { strategyInputSchema } from "../strategySchema";
import { computeStrategyMath } from "../strategyMath";
import { checkStrategy } from "../checkStrategy";
import { readStrategyRecord, currentStrategy, isAgreed } from "../strategyRecord";

const BLOT = { id: "p1", title: "Blot", product_type: "subscription", price_cents: 5900, margin_percent: 75 };

const ad = (over = {}) => ({
  angle: "Fire your agency", angle_strategy: "cost_value", buyer_reason: "they pay $3k a month for slow work",
  awareness: "solution_aware", hook: "Your agency costs more than your ads.", primary_text: "x", headline: "y",
  creative_source: "generate", asset_id: null, from_owner: false, ...over,
});

const offer = (over = {}) => ({ type: "discount_percent", description: "20% off", margin_impact_pct_points: 20, aov_impact_pct: null, new_customer_only: false, applies_to_ad_index: null, ...over });

const strategy = (over = {}) => strategyInputSchema.parse({
  objective: "SALES", objective_why: "purchases are what the pixel records", daily_budget_cents: 30000,
  budget_origin: "owner_stated", duration_days: 14, duration_why: "two weeks buys 50 sales, enough to read each ad",
  geo: { scope: "national", cities: [], states: [], countries: [], radius_miles: null },
  lead_destination: null, close_rate_pct: null, lead_value_cents: null,
  bid_posture: "neutral", seed_interests: [], targeting_reason: "Broad lets Meta find buyers from the creative.",
  buyer: { who: "owners", does_today: "run ads themselves", believes: "agencies are the only upgrade", friction: "trust", trigger: "a bad month" },
  awareness: "solution_aware", offer: null,
  ads: [ad(), ad({ angle: "Launch in a minute", angle_strategy: "time_saving" })],
  structure_why: "two ads, one per angle, so each gets half the budget",
  findings: [{ claim: "Their page has no proof above the fold", source: "page" }],
  change_summary: null, ...over,
});

const priced = { projected: { cents: 4000, range: { low: 3200, mid: 4000, high: 4800 }, source: "category_research" }, break_even_per_sale_cents: 4425, weekly_results: 52.5, learning_floor_daily_cents: 28570, days_to_learning_events: 7, budget_verdict: "adequate" };
const NOW = "2026-09-14T12:00:00.000Z";

describe("computeStrategyMath", () => {
  it("splits the budget across ads and says whether each can be read", () => {
    const m = computeStrategyMath({ strategy: strategy(), priced, product: BLOT, nowIso: NOW });
    expect(m).toMatchObject({ ad_count: 2, angle_count: 2, per_ad_daily_cents: 15000, results_over_test: 105, results_per_ad: 52, each_ad_readable: true });
    expect(m).toMatchObject({ start_date: "2026-09-15", learning_read_date: "2026-09-22", decision_date: "2026-09-29" });
    expect(m.break_even_per_result_cents).toBe(4425);
    expect(m.pause_above_cents).toBeGreaterThan(m.scale_below_cents);
  });

  it("prices the lengths and ad counts it did not choose, so each call can be argued", () => {
    const m = computeStrategyMath({ strategy: strategy(), priced, product: BLOT, nowIso: NOW });
    // $300 a day at $40 a result.
    expect(m.results_by_test_length_days).toEqual({ 14: 105, 28: 210, 60: 450, 90: 675 });
    expect(m.results_per_ad_by_ad_count).toMatchObject({ 1: 105, 2: 52, 4: 26, 6: 17 });
    // Two ads at 25 results each is 50 results, 50 × $40 / $300 a day.
    expect(m.days_until_each_ad_readable).toBe(7);
  });

  it("moves break-even when the offer costs margin", () => {
    const m = computeStrategyMath({ strategy: strategy({ offer: offer() }), priced, product: BLOT, nowIso: NOW });
    expect(m.offer_moves_break_even_cents).toBeLessThan(0);
    expect(m.break_even_per_result_cents).toBe(4425 + m.offer_moves_break_even_cents);
  });

  it("prices a lead off the close rate or its stated worth, and emits no rules without either", () => {
    const leads = strategy({ objective: "LEADS", lead_destination: "WEBSITE", close_rate_pct: 25 });
    expect(computeStrategyMath({ strategy: leads, priced, product: BLOT, nowIso: NOW }).break_even_per_result_cents).toBe(1106);
    const worth = { ...leads, close_rate_pct: null, lead_value_cents: 2000 };
    expect(computeStrategyMath({ strategy: worth, priced: { ...priced, revenue_per_order_cents: 5900 }, product: BLOT, nowIso: NOW }).break_even_per_result_cents).toBe(1500);
    const unknown = computeStrategyMath({ strategy: { ...leads, close_rate_pct: null }, priced, product: BLOT, nowIso: NOW });
    expect(unknown.break_even_per_result_cents).toBeNull();
    expect(unknown.rules_unavailable_reason).toBe("no_per_result_break_even");
  });
});

describe("checkStrategy", () => {
  const sections = { page: { read: false, site_copy: [] }, creatives: { shared: [{ asset_id: "a1" }] }, economics: { priced: true } };

  it("refuses a finding cited to research that does not exist", () => {
    const s = strategy();
    const { errors } = checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced });
    expect(errors[0]).toMatch(/cited to page/);
  });

  it("refuses an image the owner never shared", () => {
    const s = strategy({ findings: [{ claim: "x", source: "owner" }], ads: [ad({ creative_source: "owner_asset", asset_id: "zzz" })] });
    const { errors } = checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced });
    expect(errors).toEqual(["Ad 1 uses asset zzz, which the owner never shared in this conversation."]);
  });

  it("refuses one finished ad of theirs run as two ads", () => {
    const withAd = { ...sections, creatives: { shared: [{ asset_id: "a1", kind: "finished_ad" }] } };
    const ads = [ad({ creative_source: "owner_asset", asset_id: "a1" }), ad({ angle: "B", creative_source: "owner_asset", asset_id: "a1" })];
    const s = strategy({ findings: [{ claim: "x", source: "owner" }], ads });
    const { errors } = checkStrategy({ strategy: s, sections: withAd, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced });
    expect(errors).toEqual(["Ad 2 runs asset a1 as it is, and so does Ad 1. One image runs as one ad."]);
  });

  it("refuses a raw photo run as a finished ad, a city campaign with no city, and an offer pinned past the set", () => {
    const withPhoto = { ...sections, creatives: { shared: [{ asset_id: "a1", kind: "photo" }], references: [] } };
    const s = strategy({
      findings: [{ claim: "x", source: "owner" }],
      ads: [ad({ creative_source: "owner_asset", asset_id: "a1" })],
      geo: { scope: "city", cities: [], states: [], countries: [], radius_miles: null },
      offer: offer({ applies_to_ad_index: 3 }),
    });
    const { errors } = checkStrategy({ strategy: s, sections: withPhoto, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced });
    expect(errors).toEqual([
      "Ad 1 would run asset a1 as it is, but it is a photo, not a finished ad. Run it as it is only when the owner asked (from_owner); otherwise make an ad from it with owner_reference.",
      "A city campaign needs its cities.",
      "The offer is pinned to ad index 3, but there are only 1 ads.",
    ]);
  });

  it("warns about tradeoffs without blocking", () => {
    const s = strategy({ findings: [{ claim: "x", source: "owner" }], daily_budget_cents: 5000, ads: [ad(), ad({ angle: "Cheaper than a hire" })] });
    const thin = { ...priced, budget_verdict: "inadequate" };
    const { errors, warnings } = checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced: thin, product: BLOT, nowIso: NOW }), priced: thin });
    expect(errors).toEqual([]);
    expect(warnings.map((w) => w.code)).toEqual(["duplicate_motivation", "budget_below_learning_floor", "ads_too_thin_to_read_individually"]);
  });

  /** Live 2026-09-14 (9ab58ecb): 4 ads over 14 days at about 5 sales each, defended as "longer just delays the decision". */
  it("says what would make thin ads readable: fewer ads, or the days these ads need", () => {
    const s = strategy({ findings: [{ claim: "x", source: "owner" }], daily_budget_cents: 20000, ads: [ad(), ad({ angle: "B" }), ad({ angle: "C" }), ad({ angle: "D" })] });
    const p = { ...priced, projected: { ...priced.projected, cents: 13600 } };
    const { warnings } = checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced: p, product: BLOT, nowIso: NOW }), priced: p });
    // $200 a day at $136 is 20 sales over 14 days: 5 per ad with 4, and 25 per ad needs 68 days.
    expect(warnings.find((w) => w.code === "ads_too_thin_to_read_individually").say)
      .toBe("Each ad gets about 5 results over 14 days, short of the 25 it takes to pick a winner, so the read is directional. No ad count or length within six weeks reaches 25 at this budget, so read the angles together.");
    const cheaper = { ...p, projected: { ...p.projected, cents: 4000 } };
    const { warnings: w2 } = checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced: cheaper, product: BLOT, nowIso: NOW }), priced: cheaper });
    expect(w2.find((w) => w.code === "ads_too_thin_to_read_individually").say).toContain("2 ads over the same 14 days would give each 35, or these 4 ads would need 20 days.");
  });

  it("refuses a monthly price in the copy that isn't the subscription's", () => {
    const withPrice = strategy({ findings: [{ claim: "x", source: "owner" }], ads: [ad({ primary_text: "$50/month after a 7-day free trial." }), ad({ angle: "B", headline: "Just $59 a month" })] });
    const product = { found: true, type: "subscription", title: "Blot", price_display: "$59" };
    const { errors } = checkStrategy({ strategy: withPrice, sections: { ...sections, product }, math: computeStrategyMath({ strategy: withPrice, priced, product: BLOT, nowIso: NOW }), priced });
    expect(errors).toEqual(["Ad 1's copy says $50 a month, but Blot is $59 a month. Use that price or leave the price out."]);
  });

  /** Live 2026-09-14 (a474751b): benchmark costs were argued as "you won't profit from this run". */
  it("frames a benchmark cost as a gap for the test to close, and the owner's own history as the result", () => {
    const s = strategy({ findings: [{ claim: "x", source: "owner" }], daily_budget_cents: 5000 });
    const above = (source) => {
      const p = { ...priced, projected: { ...priced.projected, cents: 13000, source }, budget_verdict: "inadequate" };
      return checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced: p, product: BLOT, nowIso: NOW }), priced: p }).warnings;
    };
    const say = (warnings, code) => warnings.find((w) => w.code === code)?.say;
    expect(say(above("category_research"), "projected_cost_above_break_even")).toMatch(/^The benchmark cost per result is above break-even. That is the gap the test has to close/);
    expect(say(above("category_research"), "budget_below_learning_floor")).toMatch(/^At the benchmark cost/);
    expect(say(above("own_history"), "projected_cost_above_break_even")).toMatch(/loses money/);
  });
});

describe("strategy record", () => {
  it("reads only version 2 for the same product", () => {
    const record = { version: 2, product_id: "p1", current: 2, versions: [{ n: 1 }, { n: 2 }], agreed_at: "t", agreed_version: 1 };
    const conversation = { metadata: { campaign_strategy: record } };
    expect(readStrategyRecord(conversation, { productId: "p2" })).toBeNull();
    expect(readStrategyRecord({ metadata: { campaign_strategy: { version: 1, product_id: "p1" } } }, { productId: "p1" })).toBeNull();
    expect(currentStrategy(readStrategyRecord(conversation, { productId: "p1" })).n).toBe(2);
    expect(isAgreed(record)).toBe(false);
  });
});
