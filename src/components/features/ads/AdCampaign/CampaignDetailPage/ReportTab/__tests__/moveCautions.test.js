import { describe, it, expect } from "vitest";
import { cautionLine } from "../MoveCautions";

const money = (cents) => `$${Math.round(cents / 100)}`;

describe("cautionLine", () => {
  it("says few results with the odds in the owner's words", () => {
    const line = cautionLine({ kind: "few_results", results: 0, spend_cents: 4000, reference_cents: 800, basis: "campaign_average", expected_results: 5, chance_this_few_pct: 0.7 }, money);
    expect(line).toBe("Only 0 results so far. At $8 a result (this campaign's average), $40 usually buys about 5. Getting this few by luck happens under 1% of the time.");
  });
  it("keeps it short with no reference price", () => {
    expect(cautionLine({ kind: "few_results", results: 1, spend_cents: 900 }, money)).toBe("Only 1 result so far.");
  });
  it("has no semicolons or em dashes in any line", () => {
    for (const kind of ["not_running", "little_delivery", "profit_unconfirmed", "learning"]) {
      expect(cautionLine({ kind }, money)).not.toMatch(/[;—]/);
    }
    expect(cautionLine({ kind: "few_views", level: "ad", impressions: 312 }, money)).toBe("Only 312 people have seen this ad so far.");
  });
  it("ignores a kind it does not know", () => {
    expect(cautionLine({ kind: "mystery" }, money)).toBeNull();
  });
});
