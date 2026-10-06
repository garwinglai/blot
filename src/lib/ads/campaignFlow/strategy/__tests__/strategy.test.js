import { describe, it, expect } from "vitest";
import { strategySchema } from "../strategySchema";
import { computeStrategyMath } from "../strategyMath";
import { checkStrategy, withSourcedFindings } from "../checkStrategy";
import { checkTestPlan } from "../checkTestPlan";
import { readStrategyRecord, currentStrategy } from "../strategyRecord";

const BLOT = { id: "p1", title: "Blot", product_type: "subscription", price_cents: 5900, margin_percent: 75 };

const ad = (over = {}) => ({
  angle: "Fire your agency", angle_strategy: "cost_value", buyer_reason: "they pay $3k a month for slow work",
  awareness: "solution_aware", hook: "Your agency costs more than your ads.", primary_text: "x", headline: "y", description: "z",
  creative_source: "generate", asset_id: null, from_owner: false, ...over,
});

const offer = (over = {}) => ({ type: "discount_percent", description: "20% off", margin_impact_pct_points: 20, aov_impact_pct: null, new_customer_only: false, applies_to_ad_index: null, ...over });

const strategy = (over = {}) => strategySchema.parse({
  objective: "SALES", optimization_event: { LEADS: "LEAD", TRAFFIC: "LINK_CLICK" }[over.objective] || "PURCHASE", special_ad_categories: [], objective_why: "purchases are what the pixel records", daily_budget_cents: 30000,
  budget_origin: "owner_stated", duration_days: 14, duration_why: "two weeks buys 50 sales, enough to read each ad",
  goal_cost_per_result_cents: 4000, goal_cost_basis: "category_estimate", goal_cost_why: "the category projection is all this account has yet",
  geo: { scope: "national", cities: [], states: [], countries: [], radius_miles: null },
  lead_destination: null, close_rate_pct: null, lead_value_cents: null,
  structure: { customer_list_id: null, retention_ad_set: false, budget_control: "cbo", why: "No customer list to use." },
  bid_posture: "neutral", audience: { mode: "advantage_plus", interests: [], reason: "Broad lets Meta find buyers from the creative." },
  buyer: { who: "owners", does_today: "run ads themselves", believes: "agencies are the only upgrade", friction: "trust", trigger: "a bad month" },
  awareness: "solution_aware", offer: null,
  ads: [ad(), ad({ angle: "Launch in a minute", angle_strategy: "time_saving" })],
  test_plan: { question: "which angle brings buyers cheaper", compares: "angles" },
  structure_why: "two ads, one per angle, so each gets half the budget",
  findings: [{ claim: "Their page has no proof above the fold", source: "page" }],
  opening: "A test.", tradeoffs: "", fix_before_launch: [], still_open: [], 
  watch_plan: [{ stretch: "Every day", watch: "Whether it spends and the ads are live", triggers: [{ kind: "delivery", condition: "spend is under half the daily budget for two days", action: "check the ads and budget" }] }],
  change_summary: null, ...over,
});

const priced = { projected: { cents: 4000, range: { low: 3200, mid: 4000, high: 4800 }, source: "category_research" }, break_even_per_sale_cents: 4425, weekly_results: 52.5, learning_floor_daily_cents: 28570, days_to_learning_events: 7, budget_verdict: "adequate" };
const NOW = "2026-09-14T12:00:00.000Z";

describe("computeStrategyMath", () => {
  it("splits the budget across ads and says whether each can be read", () => {
    const m = computeStrategyMath({ strategy: strategy(), priced, product: BLOT, nowIso: NOW });
    expect(m).toMatchObject({ ad_count: 2, angle_count: 2, per_ad_daily_cents: 15000, results_over_window: 105, results_per_ad: 52, each_ad_readable: true });
    // A calculator of how much data the window brings in, with no dates: calls come when the data gets there.
    for (const dated of ["start_date", "learning_read_date", "decision_date", "days_until_results_call", "days_until_views_call", "learning_days"]) {
      expect(m).not.toHaveProperty(dated);
    }
    expect(m.break_even_per_result_cents).toBe(4425);
    expect(m.pause_above_cents).toBeGreaterThan(m.scale_below_cents);
  });

  it("prices views off the category projection, and off the account's own delivery only when nothing else priced them", () => {
    const delivery = { cpm_cents: 15341, impressions: 2413, ad_sets: 2 };
    const p = { ...priced, projected: { ...priced.projected, cpm_cents: 1500 } };
    expect(computeStrategyMath({ strategy: strategy(), priced: p, product: BLOT, nowIso: NOW, delivery }))
      .toMatchObject({ cpm_cents: 1500, cpm_basis: "category_estimate" });
    expect(computeStrategyMath({ strategy: strategy(), priced, product: BLOT, nowIso: NOW, delivery }))
      .toMatchObject({ cpm_cents: 15341, cpm_basis: "account_delivery" });
  });

  it("counts awareness in people reached, and reads learning at what one person costs", () => {
    const reach = { projected: { cents: 1000, range: { low: 800, mid: 1000, high: 1400 }, source: "category_research" }, break_even_per_sale_cents: 4425 };
    const m = computeStrategyMath({ strategy: strategy({ objective: "AWARENESS", optimization_event: "REACH" }), priced: reach, product: BLOT, nowIso: NOW });
    // $300 a day for 14 days at $10 per 1,000 people reached.
    expect(m).toMatchObject({ expected_cost_cents: 1000, goal_cost_cents: 800, results_over_window: 420000, clears_learning: true });
  });

  it("says how much data other windows and ad counts would bring in, so each call can be argued", () => {
    const m = computeStrategyMath({ strategy: strategy(), priced, product: BLOT, nowIso: NOW });
    // $300 a day at $40 a result.
    expect(m.results_by_window_days).toEqual({ 14: 105, 28: 210, 60: 450, 90: 675 });
    expect(m.results_per_ad_by_ad_count).toMatchObject({ 1: 105, 2: 52, 4: 26, 6: 17 });
  });

  it("moves break-even when the offer costs margin", () => {
    const m = computeStrategyMath({ strategy: strategy({ offer: offer() }), priced, product: BLOT, nowIso: NOW });
    expect(m.offer_moves_break_even_cents).toBeLessThan(0);
    expect(m.break_even_per_result_cents).toBe(4425 + m.offer_moves_break_even_cents);
  });

  it("prices a lead only off what the owner said", () => {
    const leads = strategy({ objective: "LEADS", lead_destination: "WEBSITE", close_rate_pct: 25 });
    expect(computeStrategyMath({ strategy: leads, priced, product: BLOT, nowIso: NOW }).break_even_per_result_cents).toBe(1106);
    const worth = { ...leads, close_rate_pct: null, lead_value_cents: 2000 };
    expect(computeStrategyMath({ strategy: worth, priced: { ...priced, revenue_per_order_cents: 5900 }, product: BLOT, nowIso: NOW }).break_even_per_result_cents).toBe(1500);
    // Nobody said either, and nothing is borrowed to cover the gap.
    const unknown = computeStrategyMath({ strategy: { ...leads, close_rate_pct: null }, priced, product: BLOT, nowIso: NOW });
    expect(unknown.break_even_per_result_cents).toBeNull();
  });

  /**
   * ⚠️ AN UNPRICED LEAD USED TO COST THE PLAN ITS RULES. With no owner-stated close rate there
   * is no per-lead break-even, and `buildScalePauseRules` anchored on that alone — so the plan
   * shipped both rule arrays empty with `rules_unavailable_reason: "no_per_result_break_even"`
   * and told the owner it could not say when to scale or pause. The goal needs no close rate
   * and the media plan was sized from it, so it anchors them instead, labelled as a goal.
   */
  it("still says when to scale and pause on a lead campaign nobody has priced", () => {
    const leads = strategy({ objective: "LEADS", lead_destination: "WEBSITE", close_rate_pct: null });
    const m = computeStrategyMath({ strategy: leads, priced, product: BLOT, nowIso: NOW });
    expect(m.break_even_per_result_cents).toBeNull();
    expect(m.rules_unavailable_reason).toBeNull();
    // ⚠️ The label a surface needs to not read a plan target as a profit guarantee.
    expect(m.rules_anchor_source).toBe("goal");
    expect(m.rules_anchor_cents).toBe(m.goal_cost_cents);
    // $40 goal → scale under $40/1.5, pause over 2x.
    expect(m.scale_below_cents).toBe(Math.round(m.goal_cost_cents / 1.5));
    expect(m.pause_above_cents).toBe(m.goal_cost_cents * 2);
    // And when the owner HAS priced a lead, the profit line wins and says which it is.
    const priced25 = computeStrategyMath({ strategy: { ...leads, close_rate_pct: 25 }, priced, product: BLOT, nowIso: NOW });
    expect(priced25.rules_anchor_source).toBe("break_even");
    expect(priced25.rules_anchor_cents).toBe(1106);
    // The two anchors are 3.6x apart on the same campaign, which is why the label is not optional.
    expect(priced25.scale_below_cents).toBeLessThan(m.scale_below_cents);
  });
});

describe("checkStrategy", () => {
  const sections = { page: { read: false, site_copy: [] }, creatives: { shared: [{ asset_id: "a1" }] }, economics: { priced: true } };

  describe("the page link, by Meta's rule", () => {
    const base = { test_plan: { question: "q", compares: "nothing" }, findings: [{ claim: "x", source: "owner" }] };
    const run = (s, extra = {}) => checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced, ...extra });

    it("sends leads to a form when there is no page, unless the owner asked for their site", () => {
      const site = strategy({ ...base, objective: "LEADS", lead_destination: "WEBSITE", close_rate_pct: 25 });
      expect(run(site).errors).toContain("The product has no page link, so leads can't go to a website. lead_destination is INSTANT_FORM unless the owner asks for their site.");
      const asked = run(site, { ownerDestination: "WEBSITE" });
      expect(asked.errors).toEqual([]);
      expect(asked.warnings.map((w) => w.code)).toContain("page_link_required");
      expect(run(strategy({ ...base, objective: "LEADS", lead_destination: "INSTANT_FORM", close_rate_pct: 25 })).warnings.map((w) => w.code)).not.toContain("page_link_required");
    });

    it("explains the Instant Form it chose when the owner didn't pick one", () => {
      const form = strategy({ ...base, objective: "LEADS", lead_destination: "INSTANT_FORM", close_rate_pct: 25 });
      expect(run(form).warnings.find((w) => w.code === "instant_form_without_page").say).toMatch(/^The product has no page link, so leads go to an Instant Form: a short form/);
      expect(run(form, { ownerDestination: "INSTANT_FORM" }).warnings.map((w) => w.code)).not.toContain("instant_form_without_page");
    });

    it("says a sales campaign can't launch without one, and doesn't block the strategy", () => {
      const { errors, warnings } = run(strategy(base));
      expect(errors).toEqual([]);
      expect(warnings.find((w) => w.code === "page_link_required").say).toMatch(/Meta won't launch the campaign until one is added/);
      expect(run(strategy(base), { pageUrl: "https://blot.dev" }).warnings.map((w) => w.code)).not.toContain("page_link_required");
    });
  });

  it("refuses a finding cited to research that does not exist", () => {
    const s = strategy();
    const { errors } = checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced });
    expect(errors[0]).toMatch(/cited to page/);
  });

  it("drops an unsourced finding instead of sending the strategy back, while another is left", () => {
    const s = { findings: [{ claim: "No past campaigns, so benchmarks.", source: "history" }, { claim: "They said it.", source: "owner" }] };
    expect(withSourcedFindings(s, {}).findings).toEqual([{ claim: "They said it.", source: "owner" }]);
    const alone = { findings: [{ claim: "Made up.", source: "history" }] };
    expect(withSourcedFindings(alone, {})).toBe(alone);
  });

  /**
   * ⚠️ THE PICTURES ARE NOT BLOT'S TO FIX HERE. Each ad's picture is what the owner said at
   * the images step, held there to what they really shared (verifyImageChoices). An error
   * on one now would send Blot round a loop it has no field to break.
   */
  it("leaves the picture sources to the images step", () => {
    const s = strategy({ test_plan: { question: "q", compares: "nothing" }, findings: [{ claim: "x", source: "owner" }], ads: [ad({ creative_source: "owner_asset", asset_id: "zzz" })] });
    const { errors } = checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced });
    expect(errors).toEqual([]);
  });

  it("refuses an event the objective can't optimize for, and anything but LEAD on an Instant Form", () => {
    const errorsFor = (over) => {
      const s = strategy({ findings: [{ claim: "x", source: "owner" }], ...over });
      return checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced }).errors;
    };
    expect(errorsFor({ optimization_event: "LEAD" }).join(" ")).toMatch(/not an event a SALES campaign/);
    expect(errorsFor({ optimization_event: "ADD_TO_CART" }).join(" ")).not.toMatch(/event/);
  });

  /** A legal declaration: the industry's own category is a floor, and the restricted three rule out what Meta won't run. */
  describe("special ad categories", () => {
    const realEstate = { ...sections, brand: { ...(sections.brand || {}), special_ad_categories: { industry_required: ["HOUSING"], question: null } } };
    const errorsFor = (over, sec = realEstate) => {
      const s = strategy({ findings: [{ claim: "x", source: "owner" }], ...over });
      return checkStrategy({ strategy: s, sections: sec, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced }).errors;
    };

    it("refuses a campaign that leaves off the category its industry requires", () => {
      expect(errorsFor({ special_ad_categories: [] }).join(" ")).toMatch(/requires Meta's HOUSING/);
      expect(errorsFor({ special_ad_categories: ["HOUSING", "FINANCIAL_PRODUCTS_SERVICES"] })).toEqual([]);
    });

    it("refuses interests and a radius under 15 miles under a restricted category", () => {
      const bound = { mode: "interest_bound", interests: ["Homebuyers"], reason: "r" };
      expect(errorsFor({ special_ad_categories: ["HOUSING"], audience: bound }).join(" ")).toMatch(/no detailed interest targeting/);
      const near = { scope: "local", cities: [], states: [], countries: [], radius_miles: 5 };
      expect(errorsFor({ special_ad_categories: ["HOUSING"], geo: near }).join(" ")).toMatch(/at least 15 miles/);
    });

    it("lets a category the campaign itself makes apply stand on any industry", () => {
      expect(errorsFor({ special_ad_categories: ["EMPLOYMENT"] }, sections)).toEqual([]);
    });
  });

  /** The structure is Blot's call, made from the lists research found. It can't name one that isn't there. */
  describe("the ad set structure", () => {
    const lists = (list) => ({ ...sections, account: { ...(sections.account || {}), customers: { lists: [list], repeat_purchase_rate_pct: 30 } } });
    const reachable = { id: "l1", name: "Shopify customers", reachable: true };
    const errorsFor = (structure, sec) => {
      const s = strategy({ findings: [{ claim: "x", source: "owner" }], structure: { budget_control: "cbo", why: "w", ...structure } });
      return checkStrategy({ strategy: s, sections: sec, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced }).errors;
    };

    it("takes a retention ad set on a list Meta can reach", () => {
      expect(errorsFor({ customer_list_id: "l1", retention_ad_set: true, budget_control: "abo" }, lists(reachable))).toEqual([]);
    });

    it("refuses a list research never found, one Meta can't reach, and retention with no list", () => {
      expect(errorsFor({ customer_list_id: "nope", retention_ad_set: false }, lists(reachable))[0]).toMatch(/not one of their lists/);
      expect(errorsFor({ customer_list_id: "l1", retention_ad_set: false }, lists({ ...reachable, reachable: false }))[0]).toMatch(/no Meta audience yet/);
      expect(errorsFor({ customer_list_id: null, retention_ad_set: true }, lists(reachable))[0]).toMatch(/needs customer_list_id/);
    });
  });

  it("computes the two numbers itself and never takes a goal from the model", () => {
    // A goal the model wrote is dropped by the schema: the pair comes from the evidence.
    const st = strategy({ goal_cost_per_result_cents: 900, goal_cost_basis: "owner_stated" });
    expect(st).not.toHaveProperty("goal_cost_per_result_cents");
    const m = computeStrategyMath({ strategy: st, priced, product: BLOT, nowIso: NOW });
    // Expected is what the market charges; the goal is the good end of the same range.
    expect(m).toMatchObject({ expected_cost_cents: 4000, goal_cost_cents: 3200, goal_cost_basis: "category_estimate" });
    // Volume is what the budget buys at the EXPECTED cost, never at the goal.
    expect(m.results_over_window).toBe(105);
    expect(m.goal_results_over_window).toBe(131);
    // An owner's own goal replaces the bar and nothing else.
    const owned = computeStrategyMath({ strategy: { ...st, owner_goal_cents: 2500 }, priced, product: BLOT, nowIso: NOW });
    expect(owned).toMatchObject({ expected_cost_cents: 4000, goal_cost_cents: 2500, goal_cost_basis: "owner_stated", results_over_window: 105 });
  });

  it("refuses an audience that describes a narrowing the campaign would not have", () => {
    const check = (audience) => {
      const s = strategy({ audience, findings: [{ claim: "x", source: "owner" }] });
      return checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced }).errors;
    };
    // Meta delivers past interests under Advantage+, so naming them there promises a narrowing nobody gets.
    expect(check({ mode: "advantage_plus", interests: ["Yoga", "Pilates"], reason: "Seeded." })[0])
      .toContain("Yoga, Pilates would not be sent");
    expect(check({ mode: "interest_bound", interests: [], reason: "Bound." })[0])
      .toContain("names no interests");
    expect(check({ mode: "advantage_plus", interests: [], reason: "Meta finds them." })).toEqual([]);
    expect(check({ mode: "interest_bound", interests: ["Yoga"], reason: "Niche." })).toEqual([]);
  });

  it("refuses a city campaign with no city, and an offer pinned past the set", () => {
    const withPhoto = { ...sections, creatives: { shared: [{ asset_id: "a1", kind: "photo" }], references: [] } };
    const s = strategy({
      test_plan: { question: "q", compares: "nothing" }, 
      findings: [{ claim: "x", source: "owner" }],
      ads: [ad({ creative_source: "owner_asset", asset_id: "a1" })],
      geo: { scope: "city", cities: [], states: [], countries: [], radius_miles: null },
      offer: offer({ applies_to_ad_index: 3 }),
    });
    const { errors } = checkStrategy({ strategy: s, sections: withPhoto, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced });
    expect(errors).toEqual([
      "A city campaign needs its cities.",
      "The offer is pinned to ad index 3, but there are only 1 ads.",
    ]);
  });

  it("warns about tradeoffs without blocking", () => {
    const s = strategy({ test_plan: { question: "q", compares: "nothing" }, findings: [{ claim: "x", source: "owner" }], daily_budget_cents: 5000, ads: [ad(), ad({ angle: "Cheaper than a hire" })] });
    const thin = { ...priced, budget_verdict: "inadequate" };
    const { errors, warnings } = checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced: thin, product: BLOT, nowIso: NOW }), priced: thin, pageUrl: "https://blot.dev" });
    expect(errors).toEqual([]);
    // Learning is read at the goal: $50 a day at a $40 goal is 8.75 results a week, well under the 50 Meta wants.
    // ⚠️ `few_results_overall` USED TO BE ASSERTED HERE AND WAS THE CONTRADICTION, NOT A CATCH.
    // 14 days at that pace is ~17 sales, and the analyzer prices a result at 10 — so it would
    // call that cost readable while this warning told the owner it was "not yet a number to plan
    // on". The warning now fires under 10, where the analyzer agrees with it.
    expect(warnings.map((w) => w.code)).toEqual(["duplicate_motivation", "budget_below_learning_floor"]);
  });

  /**
   * Live 2026-09-16: the check sent back any window too short for a call, so Blot stretched
   * the window to fit the math and picked 14, 21 or 30 days on the same data. The window is
   * the owner's horizon now: a call it won't reach is said, and the call comes when the data does.
   */
  it("says what a window won't reach instead of stretching the window to fit the math", () => {
    const s = strategy({ findings: [{ claim: "x", source: "owner" }], daily_budget_cents: 20000, goal_cost_per_result_cents: 13600, ads: [ad(), ad({ angle: "B" }), ad({ angle: "C" }), ad({ angle: "D" })] });
    const p = { ...priced, projected: { ...priced.projected, cents: 13600, range: { low: 11000, mid: 13600, high: 16000 }, cpm_cents: 1500 } };
    const check = (plan) => checkStrategy({ strategy: { ...s, test_plan: plan }, sections, math: computeStrategyMath({ strategy: { ...s, test_plan: plan }, priced: p, product: BLOT, nowIso: NOW }), priced: p });
    // $200 a day at $136 is 20 sales over 14 days: 5 per angle across 4, and a call takes 25 each.
    const angles = check({ question: "q", compares: "angles" });
    expect(angles.errors).toEqual([]);
    // ⚠️ AND IT SAYS HOW LONG. This used to stop at "the call comes once the data gets there",
    // which reads as a short wait. It is 70 days on a 14-day window, and an owner deciding
    // whether to fund the run needs that figure, the free lever (one fewer side splits the same
    // budget fewer ways), and the fact that a learning-limited count settles slowly.
    expect(angles.warnings.find((w) => w.code === "call_after_window").say).toBe(
      "At the goal cost each angle brings in about 5 sales over the 14-day window, and calling a winner takes about 25 each."
      + " At this pace that is about 70 days, so the window gives an early read and the call lands after it."
      + " Comparing 3 instead of 4 splits the same budget fewer ways and gets there in about 53 days."
      + " While delivery is learning-limited that count settles slowly, so treat the first call as a lean and let it hold for a few days before acting on it.",
    );
    // The lever is only offered when there is a side to drop. Two sides compared is already the
    // floor, so a plan there hears the pace and nothing it cannot act on.
    const twoSided = strategy({ findings: [{ claim: "x", source: "owner" }], daily_budget_cents: 20000, goal_cost_per_result_cents: 13600, ads: [ad(), ad({ angle: "B" })], test_plan: { question: "q", compares: "angles" } });
    const twoSay = checkTestPlan({ strategy: twoSided, math: computeStrategyMath({ strategy: twoSided, priced: p, product: BLOT, nowIso: NOW }) })
      .warnings.find((w) => w.code === "call_after_window").say;
    expect(twoSay).toContain("At this pace that is about");
    expect(twoSay).not.toContain("splits the same budget fewer ways");
    // ⚠️ THIS PLAN USED TO BE TOLD ABOUT VIEWS INSTEAD. While `judged_on` existed, a plan
    // that had forecast an early click-rate call got a warning about how long the ATTENTION
    // read would take, and was never told its window would not reach a call on results —
    // the one thing it most needed to hear. Every comparison is judged on results now, so
    // both warnings land.
    const early = check({ question: "q", compares: "ads" });
    expect(early.errors).toEqual([]);
    expect(early.warnings.find((w) => w.code === "call_after_window")).toBeTruthy();
    expect(early.warnings.find((w) => w.code === "attention_read_after_window")).toBeUndefined();
    // 20 sales over the window clears the 10 it takes to price one, so there is nothing to warn
    // about here — the window is short for a WINNER (5 per angle against 25), which is exactly
    // what call_after_window above says. Two floors, two warnings, and only the true one fires.
    expect(early.warnings.find((w) => w.code === "few_results_overall")).toBeUndefined();
    // And it still fires when the whole window genuinely cannot price one result.
    const tiny = check({ question: "q", compares: "nothing" });
    const tinyMath = computeStrategyMath({ strategy: { ...s, daily_budget_cents: 3000, test_plan: { question: "q", compares: "nothing" } }, priced: p, product: BLOT, nowIso: NOW });
    expect(tinyMath.results_over_window).toBeLessThan(10);
    expect(checkTestPlan({ strategy: { ...s, daily_budget_cents: 3000, test_plan: { question: "q", compares: "nothing" } }, math: tinyMath })
      .warnings.find((w) => w.code === "few_results_overall").say)
      .toContain("is an early signal to adjust from");
    expect(tiny.errors).toEqual([]);
    // Comparing sides still needs two of them: that one is a contradiction.
    const one = strategy({ findings: [{ claim: "x", source: "owner" }], ads: [ad()], test_plan: { question: "q", compares: "angles" } });
    expect(checkStrategy({ strategy: one, sections, math: computeStrategyMath({ strategy: one, priced, product: BLOT, nowIso: NOW }), priced }).errors)
      .toContain("The test plan compares angles, but the strategy has one angle. Compare nothing, or add a second angle.");
  });

  it("sends back a sentence Blot's copy repeats across angles, for any brand", () => {
    const close = (angle, text, over) => ad({ angle, primary_text: text, ...over });
    const check = (ads) => {
      const s = strategy({ test_plan: { question: "q", compares: "nothing" }, findings: [{ claim: "x", source: "owner" }], ads });
      return checkStrategy({ strategy: s, sections, math: computeStrategyMath({ strategy: s, priced, product: BLOT, nowIso: NOW }), priced }).errors;
    };
    expect(check([
      close("Comfort", "Soft merino wool all day. Wildly comfortable, super natural. Free returns, always. Shop now."),
      close("Materials", "Made from wool, not plastic. Wildly comfortable, super natural. Free returns, always. Shop now."),
      close("Comfort", "Cool in summer, warm in winter. Wildly comfortable, super natural."),
    ])).toEqual([
      "\"Wildly comfortable, super natural\" is in Ad 1, Ad 2 and Ad 3, which argue different angles, so they end on the same argument. Keep it in the ad whose angle it serves and give the others their own.",
    ]);
    expect(check([close("Comfort", "Soft all day. You approve every move."), close("Comfort", "Light as air. You approve every move.")])).toEqual([]);
    expect(check([close("Comfort", "Soft all day. You approve every move.", { from_owner: true }), close("Price", "Half the cost. You approve every move.")])).toEqual([]);
  });

  it("refuses a monthly price in the copy that isn't the subscription's", () => {
    const withPrice = strategy({ findings: [{ claim: "x", source: "owner" }], ads: [ad({ primary_text: "$50/month after a 7-day free trial." }), ad({ angle: "B", headline: "Just $59 a month" })] });
    const product = { found: true, type: "subscription", title: "Blot", price_display: "$59" };
    const { errors } = checkStrategy({ strategy: withPrice, sections: { ...sections, product }, math: computeStrategyMath({ strategy: withPrice, priced, product: BLOT, nowIso: NOW }), priced });
    expect(errors).toContain("Ad 1's copy says $50 a month, but Blot is $59 a month. Use that price or leave the price out.");
    // A stranger knowing what is sold is the reviewer's question now, not a rule on the copy.
    expect(errors.join(" ")).not.toContain("never names Blot");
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
    expect(say(above("own_history"), "projected_cost_above_break_even")).toMatch(/has to bring it down before more budget pays off/);
  });
});

describe("strategy record", () => {
  it("reads only version 2 for the same product", () => {
    const record = { version: 2, product_id: "p1", current: 2, versions: [{ n: 1 }, { n: 2 }] };
    const conversation = { metadata: { campaign_strategy: record } };
    expect(readStrategyRecord(conversation, { productId: "p2" })).toBeNull();
    expect(readStrategyRecord({ metadata: { campaign_strategy: { version: 1, product_id: "p1" } } }, { productId: "p1" })).toBeNull();
    expect(currentStrategy(readStrategyRecord(conversation, { productId: "p1" })).n).toBe(2);
  });
});
