/**
 * GOLDEN SALES REGRESSION (Lane B safety net for the Adaptive Strategist effort)
 * ─────────────────────────────────────────────────────────────────────────────
 * buildSalesPlan is the deterministic core of the SALES + ecom plan that exists
 * and works today. The Adaptive Strategist work (BLOT-GENERIC-STRATEGIST-PLAN.md)
 * refactors the math underneath it — Phase 0 consolidates the duplicated
 * CPA / break-even / funnel / seasonality logic into one canonical implementation
 * (decision C1), and the invert eventually moves strategy to the LLM behind a flag
 * (decision A1).
 *
 * The contract this file locks: those refactors MUST NOT change the numbers or
 * structure buildSalesPlan produces for the SAME inputs. computeTargetCpa,
 * calculateMinBudgetForLearning, computeOptimizationEvent, computeAdSetCount, and
 * splitDailyBudgetByCount all flow through here — exactly the functions C1 touches.
 *
 * If a snapshot here changes, a refactor altered SALES behavior. Either it's an
 * intentional change (then `vitest -u` and review the diff deliberately) or it's
 * the regression this net exists to catch.
 *
 * buildSalesPlan is a pure function with no Date.now()/random, so these snapshots
 * are stable across runs. Scenarios cover the main deterministic branches.
 */
import { describe, it, expect } from "vitest";
import { buildSalesPlan } from "../buildSalesPlan";

const BASE = {
  brand_name: "Acme Candles",
  product_focus: {
    product_id: "gid://shopify/Product/789",
    name: "Blackthorn Candle",
    price_cents: 4500,
    margin_percent: 55,
  },
  geo: { type: "nationwide", countries: ["US"] },
  budget: { period: "daily", daily_budget_cents: 50000 },
  schedule: { start_date: "2026-04-25", end_date: "2026-05-09", duration_days: 14 },
  pixel_id: "123456789",
  customer_list_audiences: {
    past_customers_audience_id: "6000001",
    value_based_audience_id: "6000002",
    lookalike_audience_id: "6000003",
    lookalike_source: "value_based",
    lookalike_countries: ["US"],
    list_name: "Acme Customers",
  },
  cohort: { size: 1450, repeat_rate: 0.34, avg_ltv_cents: 8200, match_count: null },
};

describe("buildSalesPlan — GOLDEN regression (locks SALES math + structure)", () => {
  it("A: 2-ad-set DTC, retention triggered, daily budget, pixel → PURCHASE", () => {
    expect(buildSalesPlan(BASE)).toMatchSnapshot();
  });

  it("B: no cohort → single prospecting ad set", () => {
    expect(buildSalesPlan({ ...BASE, cohort: null })).toMatchSnapshot();
  });

  it("C: no pixel → LINK_CLICK optimization fallback", () => {
    expect(buildSalesPlan({ ...BASE, pixel_id: null })).toMatchSnapshot();
  });

  it("D: lifetime budget → derives daily, lifetime_budget_cents set", () => {
    expect(
      buildSalesPlan({
        ...BASE,
        budget: { period: "lifetime", lifetime_budget_cents: 700000 },
      }),
    ).toMatchSnapshot();
  });

  it("E: low daily budget → optimization-event cascade below 50 purchases/wk", () => {
    expect(
      buildSalesPlan({
        ...BASE,
        budget: { period: "daily", daily_budget_cents: 3000 },
        cohort: null,
      }),
    ).toMatchSnapshot();
  });

  it("F: small cohort → prospecting only (retention not justified)", () => {
    expect(
      buildSalesPlan({
        ...BASE,
        cohort: { size: 200, repeat_rate: 0.34, avg_ltv_cents: 8200, match_count: null },
      }),
    ).toMatchSnapshot();
  });
});
