import { describe, it, expect } from "vitest";
import { describeTestReads } from "../testReads";
import { buildEconomicsOption } from "../economicsSection";

describe("testReads", () => {
  /**
   * A calculator in volumes, never a day a call lands on: at any real cost other than the
   * goal, a date worked out from the goal is wrong, and calls come when the data gets there.
   */
  it("says how much data a budget brings in and what each read needs, with no dates", () => {
    const sales = describeTestReads({ budgetCents: 30000, costCents: 4000, noun: "sale" });
    expect(sales).toBe(
      "At $300 a day and a $40 goal per sale, the budget brings in about 53 sales a week. A first read of what a sale really costs needs about 10 of them, and calling a winner needs about 25 for each side compared.",
    );
    // ⚠️ THE TWO NUMBERS MUST DIFFER, AND THIS USED TO ASSERT 25 FOR BOTH. Pricing one result
    // is a point estimate the analyzer trusts at 10 (RESULTS_TO_PRICE_ONE); calling a winner is
    // a comparison and needs 25 per side. Quoting 25 for both made the document promise a
    // stricter first read than the analyzer actually applies, and a live read said the quieter
    // number straight back to the owner. See resultFloors.js.
    expect(describeTestReads({ budgetCents: 30000, costCents: 4000, cpmCents: 1500 }))
      .toMatch(/At about \$15 per 1,000 views it buys about 140,000 views a week, and comparing how ads pull attention needs about 5,000 views each\.$/);
    expect(sales).not.toMatch(/\d+ days?\b/);
    expect(describeTestReads({ budgetCents: 30000, costCents: null })).toBeNull();
  });

  it("rides on every priced option, framed as a goal", () => {
    const o = buildEconomicsOption({ objective: "LEADS", projected: { cents: 13200, cpm_cents: 2000 }, daily_budget_cents: 94500, weekly_results: 50, learning_floor_daily_cents: 94500 });
    expect(o.budget_basis).toBe("At a $132 goal per lead, $945 a day aims for about 50 leads a week.");
    expect(o.what_this_budget_can_learn).toMatch(/^At \$945 a day and a \$132 goal per lead/);
  });

  /** The owner can open what the estimate rests on, and a remembered estimate says so. */
  it("says whether the estimate was searched or remembered, and lists its sources once each", () => {
    const sources = {
      cpm: [{ name: "Databox", year: 2026, url: "https://databox.com/meta-benchmarks" }],
      ctr: [{ name: "Databox", year: 2026, url: "https://databox.com/meta-benchmarks" }],
      cvr: [{ name: "Unbounce", year: 2025, url: "https://unbounce.com/conversion-benchmark-report" }],
    };
    const searched = buildEconomicsOption({ objective: "LEADS", projected: { cents: 2000, estimate_basis: "searched", sources }, daily_budget_cents: 5000 });
    // ⚠️ THE NUMBER AND ITS ORIGIN ARE ONE STRING. As two fields, the model quoted the
    // number and dropped the origin, and the owner saw "$94 a lead" from nowhere.
    expect(searched.projected_cost_basis).toContain("benchmark reports for this category");
    expect(searched.projected_cost_basis).toMatch(/^\$\d+ per lead is/);
    expect(searched.benchmark_sources).toEqual([
      "Databox (2026): https://databox.com/meta-benchmarks",
      "Unbounce (2025): https://unbounce.com/conversion-benchmark-report",
    ]);
    const recalled = buildEconomicsOption({ objective: "LEADS", projected: { cents: 2000, estimate_basis: "recalled" }, daily_budget_cents: 5000 });
    expect(recalled.projected_cost_basis).toContain("No benchmark report backed it");
    expect(recalled.projected_cost_basis).toMatch(/^\$\d+ per lead is/);
  });
});
