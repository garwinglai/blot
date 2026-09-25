import { describe, it, expect } from "vitest";
import { buildPlanSummary } from "../planSummary";
import { syntheticRawPlan } from "../__fixtures__/syntheticCampaign";

describe("buildPlanSummary", () => {
  it("returns null when there is no plan (imported campaign)", () => {
    expect(buildPlanSummary(null)).toBeNull();
    expect(buildPlanSummary(undefined)).toBeNull();
    expect(buildPlanSummary({})).toBeNull(); // no objective = not a real plan
  });

  it("pulls the bar and the projection with its confidence + provenance (v5 shape)", () => {
    const s = buildPlanSummary(syntheticRawPlan());
    expect(s.break_even_cpa_cents).toBe(3190); // truth — the profit line
    expect(s.target_cpa_cents).toBe(2500);
    expect(s.expected_cpa_cents).toBe(2200);
    expect(s.expected_cpa_confidence).toBe("low"); // the read must weight the projection by this
    expect(s.expected_cpa_source).toBe("funnel_estimator_sourced"); // provenance to weight by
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

  it("reads the legacy v4 shape too (CPA under economics, top-level ad_sets)", () => {
    const v4 = {
      objective: "OUTCOME_SALES",
      economics: { target_cpa_cents: 1733, expected_cpa_cents: 1900, min_daily_budget_cents: 50000 },
      product_focus: { name: "Blackthorn Candle", price_cents: 4500, margin_percent: 55, landing_page_url: "https://acme.com/x" },
      ad_sets: [
        { name: "Prospecting", audience_type: "cold", targeting: { geo_locations: { countries: ["US"] }, age_range: { min: 18, max: 65 } } },
      ],
    };
    const s = buildPlanSummary(v4);
    expect(s.target_cpa_cents).toBe(1733);
    expect(s.expected_cpa_cents).toBe(1900);
    expect(s.budget).toBe("$500/day");
    expect(s.product.name).toBe("Blackthorn Candle");
    expect(s.product.landing_url).toBe("https://acme.com/x");
    expect(s.audience).toEqual([{ role: "cold", age: "18-65", geo: ["US"] }]);
  });

  it("degrades to nulls when strategic fields are absent (a bare plan)", () => {
    const s = buildPlanSummary({ objective: "OUTCOME_SALES" });
    expect(s).not.toBeNull();
    expect(s.break_even_cpa_cents).toBeNull();
    expect(s.expected_cpa_cents).toBeNull();
    expect(s.audience).toBeNull();
    expect(s.flagged_risks).toBeNull();
    expect(s.angle).toBeNull();
  });

  // Upper-funnel objectives have no sale, so the ledger must never carry a
  // purchase CPA — future Blot would grade reach against a sale bar. The bar is
  // cost-per-result, which may be null until a test grounds it (honest baseline).
  describe("upper-funnel objectives — no phantom CPA reaches the ledger", () => {
    const awareness = (econ = {}) => ({
      objective: "OUTCOME_AWARENESS",
      daily_budget_cents: 5000,
      economics: { expected_cost_per_result_cents: 800, projected_weekly_results: 43750, ...econ },
      campaigns: [{ ad_sets: [{ role: "cold", targeting: { countries: ["US"] } }] }],
    });

    it("nulls the whole CPA trio regardless of what the plan carries", () => {
      // Even if a stray CPA leaked onto plan_data, the summary must not surface it.
      const s = buildPlanSummary({ ...awareness(), break_even_cpa_cents: 3190, target_cpa_cents: 2500, expected_cpa_cents: 2200 });
      expect(s.break_even_cpa_cents).toBeNull();
      expect(s.target_cpa_cents).toBeNull();
      expect(s.expected_cpa_cents).toBeNull();
      expect(s.expected_cpa_confidence).toBeNull();
      expect(s.expected_cpa_source).toBeNull();
    });

    it("carries the cost-per-result bar + projected volume when grounded", () => {
      const s = buildPlanSummary(awareness());
      expect(s.expected_cost_per_result_cents).toBe(800);
      expect(s.projected_weekly_results).toBe(43750);
    });

    it("leaves the bar null when no test has grounded a cost yet (honest baseline)", () => {
      const s = buildPlanSummary(awareness({ expected_cost_per_result_cents: null, projected_weekly_results: null }));
      expect(s.expected_cost_per_result_cents).toBeNull();
      expect(s.projected_weekly_results).toBeNull();
      expect(s.target_cpa_cents).toBeNull();
    });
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

  it("lets a fresh answer override what was said at planning", () => {
    // The fact is newer AND was given against real results; the plan's figure predates launch.
    const withPlanRate = { ...plan, close_rate_pct: 10 };
    expect(buildPlanSummary(withPlanRate).value_levers.close_rate_source).toBe("owner_at_planning");
    const v = buildPlanSummary(withPlanRate, { lead_close_rate: { value: 0.25 } }).value_levers;
    expect(v.close_rate_pct).toBe(25);
    expect(v.close_rate_source).toBe("owner_answered_in_analysis");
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
