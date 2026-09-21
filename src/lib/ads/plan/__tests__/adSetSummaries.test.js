import { describe, it, expect } from "vitest";
import { spendLimitsSummary, budgetSummary, minimumAgeSummary } from "../adSetSummaries";

/**
 * The one-line reads under each Budget & schedule row. They are what the owner
 * checks against Ads Manager, so the words are part of the contract.
 */
describe("budgetSummary — who holds this ad set's money", () => {
  it("names the campaign under CBO and the amount under ABO", () => {
    expect(budgetSummary({}, { budgetLevel: "campaign", planDailyCents: 5000 }))
      .toBe("$50.00 daily, from the campaign");
    expect(budgetSummary({ budget_cents: 3000 }, { budgetLevel: "adset" })).toBe("$30.00 daily");
    expect(budgetSummary({ budget_cents: 30000 }, { budgetLevel: "adset", isLifetime: true })).toBe("$300.00 total");
  });

  // ⚠️ A SPLIT IS NOT A BUDGET UNDER ABO — it is a share of a campaign budget
  // this campaign does not have, and Meta will not launch on it.
  it("reads an ABO ad set with only a split as unset", () => {
    expect(budgetSummary({ budget_split_pct: 50 }, { budgetLevel: "adset" })).toBe("Not set");
  });
});

describe("spendLimitsSummary — one line for the CBO floor and ceiling", () => {
  // ⚠️ "None added" IS META'S OWN WORDING. The owner is reading our row next to
  // Ads Manager's, and a different empty state reads as a different feature.
  it("says what Ads Manager says when there are none", () => {
    expect(spendLimitsSummary({})).toBe("None added");
    expect(spendLimitsSummary({ daily_min_spend_target_cents: 0, daily_spend_cap_cents: null })).toBe("None added");
  });

  it("reads a range, a floor alone, and a ceiling alone", () => {
    expect(spendLimitsSummary({ daily_min_spend_target_cents: 1000, daily_spend_cap_cents: 4000 }))
      .toBe("$10.00 to $40.00 a day");
    expect(spendLimitsSummary({ daily_min_spend_target_cents: 1000 })).toBe("At least $10.00 a day");
    expect(spendLimitsSummary({ daily_spend_cap_cents: 4000 })).toBe("Up to $40.00 a day");
  });
});

describe("minimumAgeSummary — the one age control Advantage+ respects", () => {
  it("reads 18 as no restriction, because it is Meta's own floor", () => {
    expect(minimumAgeSummary({})).toBe("No minimum");
    expect(minimumAgeSummary({ targeting: { age_min: 18 } })).toBe("No minimum");
  });

  it("names the floor when there is one", () => {
    expect(minimumAgeSummary({ targeting: { age_min: 21 } })).toBe("21 and over");
  });
});
