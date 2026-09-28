/**
 * The money block. The rule it has to hold is that "the ads paid for themselves" and "the
 * business made money" are different claims, and only one of them is answerable without a
 * margin. Everything else here is arithmetic off the fact sheet.
 */
import { describe, it, expect } from "vitest";
import { readReportMoney } from "../readReportMoney";

const SALES = {
  funnel: { stages: [{ key: "impressions", label: "Impressions" }, { key: "purchases", label: "Purchases" }] },
  economics: { spend_cents: 83922, results: 14, roas: 1.0957, revenue: true, margin_known: false, result_cost_cents: 5994, low_confidence: false },
};

const LEADS = {
  funnel: { stages: [{ key: "impressions", label: "Impressions" }, { key: "leads", label: "Leads" }] },
  economics: { spend_cents: 34547, results: 1, roas: null, revenue: false, margin_known: true, result_cost_cents: 34547, goal_cost_per_result_cents: 3097, break_even_result_cost_cents: null, low_confidence: true },
};

describe("readReportMoney", () => {
  it("gives a sales campaign the money flow, and works the value back out of roas", () => {
    const m = readReportMoney(SALES);
    expect(m.shape).toBe("revenue");
    expect(m.spendCents).toBe(83922);
    expect(m.valueBackCents).toBe(91953); // 839.22 x 1.0957
    expect(m.resultNoun).toBe("purchases");
  });

  it("separates 'the ads paid for themselves' from 'you made money'", () => {
    /**
     * ⚠️ THE WHOLE POINT OF THE BLOCK. $919 back on $839 of ads is a fact about the ads. Whether
     * the business profited depends on what the product costs to make, which nobody has told us
     * — so the profit bars stay EMPTY rather than being filled with a guess.
     */
    const m = readReportMoney(SALES);
    expect(m.adsPaidForThemselves).toBe(true);
    expect(m.aheadCents).toBe(8031);
    expect(m.marginKnown).toBe(false);
    expect(m.keptCents).toBeNull();
    expect(m.profitCents).toBeNull();
  });

  it("gives a leads campaign the count shape, against the bar its plan committed to", () => {
    // There is no sale to price here, so the money flow would be half empty and the honest
    // block is spend, count, and cost against the goal.
    const m = readReportMoney(LEADS);
    expect(m.shape).toBe("count");
    expect(m.valueBackCents).toBeUndefined();
    expect(m.costPerResultCents).toBe(34547);
    expect(m.goalCostCents).toBe(3097);
    expect(m.resultNoun).toBe("lead"); // singular, because there was one
  });

  it("carries the analyzer's own thin-data flag rather than picking a second threshold", () => {
    expect(readReportMoney(LEADS).lowConfidence).toBe(true);
    expect(readReportMoney(SALES).lowConfidence).toBe(false);
  });

  it("falls back to the count shape when a revenue objective has no roas yet", () => {
    // A sales campaign that has spent and sold nothing: revenue is the objective, but there is
    // no ratio to draw a flow from.
    const m = readReportMoney({ ...SALES, economics: { ...SALES.economics, roas: null, results: 0 } });
    expect(m.shape).toBe("count");
    expect(m.results).toBe(0);
  });

  it("draws nothing when nothing has been spent", () => {
    expect(readReportMoney(null)).toBeNull();
    expect(readReportMoney({ economics: { spend_cents: 0 } })).toBeNull();
  });
});
