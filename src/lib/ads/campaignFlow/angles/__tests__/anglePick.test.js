import { describe, it, expect } from "vitest";
import { anglePickSettled, chosenAngles, currentAngleOptions, optionsByLabel } from "../anglePickRecord";
import { budgetAdCount, budgetSupportsLine } from "../../ownAds/creativePlan";

const option = (label, strategy) => ({
  label, argument: `${label}, argued`, buyer_reason: "because they feel it", angle_strategy: strategy, awareness: "problem_aware",
});

const record = (over = {}) => ({
  version: 1, product_id: "p1", current: 1,
  versions: [{ n: 1, at: "t", options: [option("Money out", "pain"), option("Agency bill", "cost_value")], buyer_read: "Founders running their own Meta ads." }],
  chosen_at: null, chosen_version: null, chosen: [], ...over,
});

const settled = () => record({ chosen_at: "t", chosen_version: 1, chosen: [option("Money out", "pain")] });

describe("the record", () => {
  it("is not settled until something is chosen from the current set", () => {
    expect(anglePickSettled(null)).toBe(false);
    expect(anglePickSettled(record())).toBe(false);
    expect(anglePickSettled(settled())).toBe(true);
  });

  /**
   * ⚠️ CHOSEN MEANS CHOSEN FROM *THIS* VERSION, the same rule the ads' own go follows. A new
   * choice replaces the list, and a pick off the old one would send the build an argument the
   * owner is no longer looking at.
   */
  it("reopens when a different set of options replaces the one they picked from", () => {
    const stale = { ...settled(), current: 2, versions: [...settled().versions, { n: 2, at: "t", options: [] }] };
    expect(anglePickSettled(stale)).toBe(false);
    expect(chosenAngles(stale)).toEqual([]);
  });

  it("hands back what was chosen, and nothing while it is open", () => {
    expect(chosenAngles(settled())).toEqual([option("Money out", "pain")]);
    expect(chosenAngles(record())).toEqual([]);
  });

  it("finds an option by its label, however it was cased or spaced", () => {
    expect(optionsByLabel(record()).get("money out")?.angle_strategy).toBe("pain");
    expect(currentAngleOptions(record())?.options).toHaveLength(2);
    expect(currentAngleOptions(null)).toBe(null);
  });
});


/** Owner call 2026-10-28: the ads question is where the owner first hears how many ads the budget supports. */
describe("the ads question says how many", () => {
  const priced = { intake: { daily_budget_cents: 5000, currency: "USD" } };
  const n = budgetAdCount(priced);

  it("counts in code, in their money, and leaves room for more", () => {
    expect(budgetSupportsLine(priced)).toBe(`Your $50 a day supports ${n} ads well, so I'd plan on ${n}. You can run more if you want.`);
    expect(budgetSupportsLine(null)).toBe("Your budget supports 2 ads well, so I'd plan on 2. You can run more if you want.");
  });

});
