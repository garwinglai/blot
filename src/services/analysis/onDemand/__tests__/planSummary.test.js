import { describe, it, expect } from "vitest";
import { buildPlanSummary } from "../planSummary";
import { syntheticRawPlan } from "../__fixtures__/syntheticCampaign";

describe("buildPlanSummary", () => {
  it("returns null when there is no plan (imported campaign)", () => {
    expect(buildPlanSummary(null)).toBeNull();
    expect(buildPlanSummary(undefined)).toBeNull();
    expect(buildPlanSummary({})).toBeNull(); // no objective = not a real plan
  });

  const committed = (over = {}) => ({
    ...syntheticRawPlan(),
    commitment: {
      goal_cost_per_result_cents: 5000, goal_cost_basis: "category_estimate", goal_results_over_window: 30,
      expected_cost_per_result_cents: 7000, expected_basis: "category_estimate", expected_results_over_window: 21,
      duration_days: 30, test: { question: "which pulls?" }, ...over,
    },
  });

  it("hands the read the plan's two numbers from the commitment, and no rival bar", () => {
    const s = buildPlanSummary(committed());
    expect(s).toMatchObject({
      goal_cost_per_result_cents: 5000, goal_cost_basis: "category_estimate",
      expected_cost_per_result_cents: 7000, expected_basis: "category_estimate", side_check: null,
    });
    // The pipeline's own target, break-even and projection sit on the raw plan and never reach the read.
    for (const rival of ["target_cpa_cents", "break_even_cpa_cents", "expected_cpa_cents"]) expect(s).not.toHaveProperty(rival);
    expect(s.forecast).toMatchObject({ goal_results_over_window: 30, expected_results_over_window: 21, window_days: 30 });
  });

  it("carries break-even only as the side check, and only when something priced it", () => {
    const s = buildPlanSummary(committed({ side_check: { break_even_per_result_cents: 2212, value_source: "owner_close_rate" } }));
    expect(s.side_check).toEqual({ break_even_per_result_cents: 2212, value_source: "owner_close_rate" });
    expect(s.goal_cost_per_result_cents).toBe(5000);
  });

  it("builds a plain budget display and carries the thesis", () => {
    const s = buildPlanSummary(syntheticRawPlan());
    expect(s.budget).toBe("$110/day");
    expect(s.objective).toBe("OUTCOME_SALES");
    expect(s.geo).toBe("United States");
    expect(s.angle).toBe("Real results in 14 days"); // pulled from the ad set's creative brief
    expect(s.product).toEqual({
      name: "Glow Serum",
      price_cents: 5900,
      margin_percent: 55,
      landing_url: "https://glow.example/products/serum",
    });
  });

  it("compacts the planned audience to role + age + geo (v5 campaigns[].ad_sets)", () => {
    const s = buildPlanSummary(syntheticRawPlan());
    expect(s.audience).toEqual([{ role: "cold", age: "18-65", geo: ["US"] }]);
  });

  it("carries the risks Blot flagged at launch, for the read to check against reality", () => {
    const s = buildPlanSummary(syntheticRawPlan());
    expect(s.flagged_risks).toHaveLength(2);
    expect(s.flagged_risks[0]).toMatchObject({ severity: "warn" });
    expect(s.flagged_risks[0].title).toContain("low-confidence estimate");
    expect(s.flagged_risks.map((r) => r.severity).every((v) => typeof v === "string")).toBe(true);
  });

  it("reads the legacy v4 shape too (top-level ad_sets)", () => {
    const v4 = {
      objective: "OUTCOME_SALES",
      economics: { target_cpa_cents: 1733, expected_cpa_cents: 1900, min_daily_budget_cents: 50000 },
      product_focus: { name: "Blackthorn Candle", price_cents: 4500, margin_percent: 55, landing_page_url: "https://acme.com/x" },
      ad_sets: [
        { name: "Prospecting", audience_type: "cold", targeting: { geo_locations: { countries: ["US"] }, age_range: { min: 18, max: 65 } } },
      ],
    };
    const s = buildPlanSummary(v4);
    expect(s.budget).toBe("$500/day");
    expect(s.product.name).toBe("Blackthorn Candle");
    expect(s.product.landing_url).toBe("https://acme.com/x");
    expect(s.audience).toEqual([{ role: "cold", age: "18-65", geo: ["US"] }]);
  });

  it("has no goal at all, rather than a borrowed one, when nothing was committed", () => {
    const s = buildPlanSummary({ objective: "OUTCOME_SALES", target_cpa_cents: 2500, break_even_cpa_cents: 3190 });
    expect(s).not.toBeNull();
    expect(s.goal_cost_per_result_cents).toBeNull();
    expect(s.expected_cost_per_result_cents).toBeNull();
    expect(s.side_check).toBeNull();
    expect(s.forecast).toBeNull();
    expect(s.audience).toBeNull();
    expect(s.flagged_risks).toBeNull();
    expect(s.angle).toBeNull();
  });

  describe("the offer (the deal) as a revisitable lever", () => {
    it("is null when the campaign ran at full price", () => {
      const s = buildPlanSummary(syntheticRawPlan());
      expect(s.offer).toBeNull();
    });

    it("carries the deal + what it costs so the read can weigh it", () => {
      const pd = { ...syntheticRawPlan(), offer: {
        type: "discount_percent",
        description: "20% off your first order",
        new_customer_only: true,
        economics: { applied: true, base_margin_pct: 55, margin_pct: 35, aov_delta_pct: null },
      } };
      const s = buildPlanSummary(pd);
      expect(s.offer).toEqual({
        type: "discount_percent",
        description: "20% off your first order",
        new_customer_only: true,
        base_margin_pct: 55,
        effective_margin_pct: 35,
        aov_delta_pct: null,
      });
    });

    it("omits economics when the offer had no margin/AOV impact (messaging-only)", () => {
      const pd = { ...syntheticRawPlan(), offer: {
        type: "lead_magnet", description: "Free sizing guide", economics: null,
      } };
      const s = buildPlanSummary(pd);
      expect(s.offer.description).toBe("Free sizing guide");
      expect(s.offer.base_margin_pct).toBeNull();
      expect(s.offer.effective_margin_pct).toBeNull();
    });
  });
});

/**
 * ⚠️ THE LOOP THAT NEVER CLOSED. Blot asks for the close rate and the retention at analysis time
 * and stores them as durable facts on `analysis_ledger` — NOT back onto plan_data. `value_levers`
 * read plan_data alone, so an owner could answer both and every later read still reported
 * `known: false`. Verified live 2026-09-21: every plan in the database has a null close rate at
 * every path and nothing anywhere writes `retained_periods`, so the answered fact is the only route
 * there has ever been to a priced lead.
 *
 * Fixtures are Blot's own product: $59/mo, 75% margin, a $61.70 goal per trial.
 */
describe("value_levers reads what the owner answered", () => {
  const plan = {
    objective: "LEADS",
    product_focus: { price_cents: 5900, margin_percent: 75 },
    commitment: { goal_cost_per_result_cents: 6170 },
  };

  it("stays unpriced when nobody has answered", () => {
    const v = buildPlanSummary(plan).value_levers;
    expect(v.known).toBe(false);
    expect(v.required_multiple).toBe(1.39);
    expect(v.clears_break_even).toBeNull(); // unpriced, NOT unprofitable
    expect(v.close_rate_source).toBeNull();
  });

  it("prices the lead once both facts are answered, and credits the owner", () => {
    // ⚠️ THE UNIT TRAP: `lead_close_rate` is stored as a RATIO (normalizeFactValue turns 25 into
    // 0.25) while resultValueLevers takes a PERCENT. Passing 0.25 through is accepted by its 0-100
    // guard and prices a lead a hundredfold low, so this pins the conversion, not just the wiring.
    const facts = { lead_close_rate: { value: 0.25 }, retained_periods: { value: 6 } };
    const v = buildPlanSummary(plan, facts).value_levers;
    expect(v.known).toBe(true);
    expect(v.close_rate_pct).toBe(25); // not 0.25
    expect(v.periods).toBe(6);
    expect(v.break_even_per_result_cents).toBe(6638); // $44.25 x 25% x 6
    expect(v.clears_break_even).toBe(true); // $61.70 goal clears a $66.38 bar
    expect(v.close_rate_source).toBe("owner_answered_in_analysis");
    expect(v.periods_source).toBe("owner_answered_in_analysis");
  });

  it("names the price lever when the answers say it does not clear", () => {
    const facts = { lead_close_rate: { value: 0.25 }, retained_periods: { value: 3 } };
    const v = buildPlanSummary(plan, facts).value_levers;
    expect(v.break_even_per_result_cents).toBe(3319);
    expect(v.clears_break_even).toBe(false);
    expect(v.required_price_cents).toBe(10969); // test $109.69 instead of $59
    expect(v.required_periods).toBe(5.58);
  });

  it("reads the close rate and value saved on the product, and never the plan's dead fields", () => {
    // Owner call 2026-11-03: one number per product, edited in the product panel.
    expect(buildPlanSummary({ ...plan, close_rate_pct: 10, retained_periods: 6 }).value_levers.close_rate_source).toBeNull();
    const facts = {
      lead_close_rate: { value: 0.25, scope: "product" },
      customer_value_cents: { value: 11800, scope: "product" },
      retained_periods: { value: 6 }, // the product's value already covers the whole stay
    };
    const v = buildPlanSummary(plan, facts).value_levers;
    expect(v.close_rate_pct).toBe(25);
    expect(v.periods).toBe(1);
    expect(v.break_even_per_result_cents).toBe(2213); // $118 x 75% x 25%
    expect(v.close_rate_source).toBe("saved_on_product");
    expect(v.periods_source).toBe("saved_on_product");
  });

  it("ignores a fact that is not a usable number", () => {
    for (const bad of [{ value: 0 }, { value: null }, { value: "a quarter" }, undefined]) {
      const v = buildPlanSummary(plan, { lead_close_rate: bad }).value_levers;
      expect(v.close_rate_pct).toBeNull();
      expect(v.close_rate_source).toBeNull();
    }
  });
});

/**
 * ⚠️ WHAT THE OWNER FIXED BEFORE LAUNCH, OR THE READ INDICTS THEM FOR IT. `fix_before_launch` is
 * immutable — it is what Blot said at the time — so an item dealt with since is still sitting in
 * that list. A read told to check whether each has been resolved had nothing to check against, and
 * would report a landing page the owner rebuilt as something this campaign launched without.
 */
describe("what was handled before launch", () => {
  const plan = {
    objective: "LEADS",
    commitment: {
      goal_cost_per_result_cents: 6170,
      fix_before_launch: [
        { problem: "The landing page loads in 6.4s on mobile.", fix: "Compress the hero image." },
        { problem: "No pixel is installed.", fix: "Add the Meta pixel." },
      ],
    },
    settled_items: { "fix:0": { how: "Re-read their page: 1.9s on mobile now.", at: "2026-09-23T00:00:00Z" } },
  };

  it("reports it beside the list it cannot edit", () => {
    const c = buildPlanSummary(plan).commitment;
    expect(c.handled_before_launch).toEqual([
      { what: "The landing page loads in 6.4s on mobile.", how: "Re-read their page: 1.9s on mobile now.", at: "2026-09-23T00:00:00Z" },
    ]);
    // The immutable record of what Blot said is unchanged.
    expect(c.fix_before_launch).toHaveLength(2);
  });

  // Absent rather than empty, so its presence is the finding and no read checks an empty array.
  it("is absent when nothing has been settled", () => {
    const { settled_items: _drop, ...untouched } = plan;
    expect(buildPlanSummary(untouched).commitment.handled_before_launch).toBeUndefined();
  });
});
