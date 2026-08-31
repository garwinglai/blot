import { describe, it, expect } from "vitest";
import {
  breakEvenPerResult,
  campaignShapeFacts,
  readiness,
  LEARNING_EVENTS_PER_WEEK,
} from "../campaignMath";

describe("breakEvenPerResult", () => {
  /**
   * ⚠️ THE SINGLE MOST IMPORTANT ASSERTION IN THIS FILE. An owner comparing a $45
   * cost per purchase against their $60 price concludes they are winning. At 55%
   * margin the real bar is $33, so they are losing $12 a sale. Getting this wrong
   * inverts the verdict on every ecommerce campaign the tool ever reads.
   */
  it("prices a sale off margin, not off revenue", () => {
    expect(breakEvenPerResult("sales", { unit_price: 60, margin_pct: 55 })).toBe(33);
  });

  /**
   * ⚠️ A LEAD IS NOT A SALE. The same $2,000 deal at a 20% close is worth ten
   * times what it is worth at 2%, and cost per lead alone cannot tell those apart.
   */
  it("runs a lead through the close rate as well as the margin", () => {
    // $2000 deal x 60% margin x 20% close = $240 a lead.
    expect(breakEvenPerResult("leads", { deal_value: 2000, margin_pct_leads: 60, close_rate_pct: 20 })).toBe(240);
    // Same deal, a tenth of the close rate, a tenth of the value.
    expect(breakEvenPerResult("leads", { deal_value: 2000, margin_pct_leads: 60, close_rate_pct: 2 })).toBe(24);
  });

  it("returns null rather than a guess when a number is missing", () => {
    expect(breakEvenPerResult("sales", { unit_price: 60 })).toBeNull();
    expect(breakEvenPerResult("leads", { deal_value: 2000, margin_pct_leads: 60 })).toBeNull();
  });

  it("refuses to invent a value for objectives that have no revenue", () => {
    // Putting a number on a click would be fiction dressed as arithmetic.
    for (const objective of ["traffic", "engagement", "awareness", "app"]) {
      expect(breakEvenPerResult(objective, { unit_price: 60, margin_pct: 55 })).toBeNull();
    }
  });
});

describe("campaignShapeFacts", () => {
  const sales = {
    days_running: 21,
    daily_budget: 100,
    budget_level: "abo",
    ad_sets: 5,
    ads: 10,
    spend: 2100,
    impressions: 300000,
    link_clicks: 3000,
    purchases: 70,
    revenue: 4200,
    unit_price: 60,
    margin_pct: 55,
    frequency: 2.1,
  };

  it("reads profit as a comparison against break even", () => {
    const facts = campaignShapeFacts("sales", sales, sales);
    expect(facts.cost_per_result).toBe(30); // $2100 / 70
    expect(facts.break_even_cost_per_result).toBe(33);
    expect(facts.profitable).toBe(true);
    expect(facts.margin_per_result).toBe(3);
  });

  it("calls a campaign unprofitable when it is", () => {
    const losing = { ...sales, purchases: 50 }; // $42 a purchase against a $33 bar
    const facts = campaignShapeFacts("sales", losing, losing);
    expect(facts.cost_per_result).toBe(42);
    expect(facts.profitable).toBe(false);
    expect(facts.margin_per_result).toBe(-9);
  });

  it("leaves profit null when it was not told enough, rather than assuming", () => {
    const { unit_price, margin_pct, ...noEconomics } = sales;
    const facts = campaignShapeFacts("sales", noEconomics, noEconomics);
    expect(facts.break_even_cost_per_result).toBeNull();
    expect(facts.profitable).toBeNull();
  });

  /**
   * ⚠️ THE CBO/ABO SPLIT INVERTS THE DIAGNOSIS ON THE SAME MONEY. Five ad sets
   * under one $100 campaign budget is a single healthy learning cycle; the same
   * five with their own $20 budgets are five starved ones.
   */
  it("measures the learning phase per ad set on ABO", () => {
    const facts = campaignShapeFacts("sales", sales, sales);
    expect(facts.learning_unit).toBe("ad set");
    expect(facts.per_ad_set_daily_budget).toBe(20); // $100 across 5
    expect(facts.learning_events_per_week).toBe(4.7); // $20 x 7 / $30
    expect(facts.exits_learning).toBe(false);
  });

  it("measures it at the campaign on CBO, which is the same money and a different answer", () => {
    const cbo = { ...sales, budget_level: "cbo" };
    const facts = campaignShapeFacts("sales", cbo, cbo);
    expect(facts.learning_unit).toBe("campaign");
    expect(facts.per_ad_set_daily_budget).toBeNull();
    expect(facts.learning_events_per_week).toBe(23.3); // $100 x 7 / $30
  });

  it("says what the budget would have to be to clear the learning bar", () => {
    const facts = campaignShapeFacts("sales", sales, sales);
    // 50 events a week at $30 each is $1500 a week, so about $214 a day.
    expect(facts.daily_budget_needed_to_exit_learning).toBe(214.29);
    expect(facts.learning_bar).toBe(LEARNING_EVENTS_PER_WEEK);
  });

  it("computes the plain ratios so nothing downstream has to divide", () => {
    const facts = campaignShapeFacts("sales", sales, sales);
    expect(facts.ctr_pct).toBe(1); // 3000 / 300000
    expect(facts.cost_per_click).toBe(0.7);
    expect(facts.cpm).toBe(7);
    expect(facts.ads_per_ad_set).toBe(2);
  });

  it("counts the right thing as a result for a lead campaign", () => {
    const leads = {
      days_running: 14, daily_budget: 50, budget_level: "cbo", ad_sets: 2, ads: 4,
      spend: 700, impressions: 90000, link_clicks: 900, leads: 20,
      deal_value: 2000, margin_pct_leads: 60, close_rate_pct: 20,
    };
    const facts = campaignShapeFacts("leads", leads, leads);
    expect(facts.results_total).toBe(20);
    expect(facts.cost_per_result).toBe(35);
    expect(facts.break_even_cost_per_result).toBe(240);
    expect(facts.profitable).toBe(true);
  });

  it("survives a zero result count without dividing by zero", () => {
    const nothing = { ...sales, purchases: 0 };
    const facts = campaignShapeFacts("sales", nothing, nothing);
    expect(facts.cost_per_result).toBeNull();
    expect(facts.learning_events_per_week).toBeNull();
    expect(facts.profitable).toBeNull();
  });
});

describe("readiness", () => {
  it("passes a campaign with enough of everything", () => {
    const { enough, notes } = readiness("sales", { impressions: 300000, link_clicks: 3000, purchases: 70 });
    expect(enough).toBe(true);
    expect(notes).toEqual([]);
  });

  /**
   * ⚠️ "GIVE IT MORE TIME" IS A REAL ANSWER AND OFTEN THE RIGHT ONE. A confident
   * verdict on four conversions is exactly the failure that makes free tools
   * worthless, so the thin case has to be named loudly enough that the prompt
   * cannot miss it.
   */
  it("names every floor a thin campaign is under", () => {
    const { enough, notes } = readiness("sales", { impressions: 200, link_clicks: 4, purchases: 1 });
    expect(enough).toBe(false);
    expect(notes).toHaveLength(3);
  });

  it("flags thin results even when delivery is healthy", () => {
    const { enough, notes } = readiness("sales", { impressions: 300000, link_clicks: 3000, purchases: 3 });
    expect(enough).toBe(false);
    expect(notes.join(" ")).toContain("3 results");
  });
});
