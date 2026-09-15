import { describe, it, expect } from "vitest";
import { daysToResults, daysToViews, describeTestReads } from "../testReads";
import { buildEconomicsOption } from "../economicsSection";

describe("testReads", () => {
  it("works out how soon a budget can call a winner from its own cost", () => {
    expect(daysToResults({ budgetCents: 30000, costCents: 4000 })).toBe(4);
    expect(daysToResults({ budgetCents: 30000, costCents: 4000, sides: 4 })).toBe(14);
    expect(daysToViews({ budgetCents: 30000, cpmCents: 1500, sides: 6 })).toBe(2);
    expect(daysToResults({ budgetCents: 0, costCents: 4000 })).toBeNull();
  });

  it("says what a budget can learn in words, with views only when a view cost is known", () => {
    expect(describeTestReads({ budgetCents: 30000, costCents: 4000, noun: "sale" })).toBe(
      "At $300 a day and a $40 goal per sale, a first read of what a sale really costs (about 25 sales) takes about 4 days. Calling a winner on sales takes about 25 for each side compared: 2 about 7 days, 3 about 10 days, 4 about 14 days.",
    );
    expect(describeTestReads({ budgetCents: 30000, costCents: 4000, cpmCents: 1500 })).toMatch(/about 5,000 views each, at about \$15 per 1,000 views: 2 ads about 1 day, 4 ads about 1 day, 6 ads about 2 days\.$/);
    expect(describeTestReads({ budgetCents: 30000, costCents: null })).toBeNull();
  });

  it("rides on every priced option, framed as a goal", () => {
    const o = buildEconomicsOption({ objective: "LEADS", projected: { cents: 13200, cpm_cents: 2000 }, daily_budget_cents: 94500, weekly_results: 50, learning_floor_daily_cents: 94500 });
    expect(o.budget_basis).toBe("At a $132 goal per lead, $945 a day aims for about 50 leads a week.");
    expect(o.what_this_budget_can_learn).toMatch(/^At \$945 a day and a \$132 goal per lead/);
  });
});
