import { describe, it, expect } from "vitest";
import { buildBudgetUpdate, convertBudgetCadence, buildBudgetLevelUpdate, buildBudgetSharingUpdate } from "../planEditTransforms";

/**
 * The budget is four fields that must agree. These pin the agreement, because a
 * plan that claims two different budgets spends the wrong one.
 */
describe("buildBudgetUpdate", () => {
  it("writes a daily budget and clears the lifetime one", () => {
    const out = buildBudgetUpdate({ schedule: { duration_days: 14 } }, { period: "daily", cents: 10000 });
    expect(out).toEqual({
      budget_period: "daily",
      daily_budget_cents: 10000,
      lifetime_budget_cents: null,
      budget_cents: 140000,
    });
  });

  it("writes a lifetime budget with the per-day pace it works out to", () => {
    const out = buildBudgetUpdate({ schedule: { duration_days: 14 } }, { period: "lifetime", cents: 140000 });
    expect(out.budget_period).toBe("lifetime");
    expect(out.lifetime_budget_cents).toBe(140000);
    expect(out.daily_budget_cents).toBe(10000);
  });

  // No duration means no day count to divide by. Holding the total beats
  // inventing a pace, and the caller says the end date is still needed.
  it("holds the total as the daily figure when no duration is set", () => {
    const out = buildBudgetUpdate({}, { period: "lifetime", cents: 140000 });
    expect(out.daily_budget_cents).toBe(140000);
    expect(out.budget_cents).toBe(140000);
  });

  it("leaves budget_cents alone on a daily budget with no duration", () => {
    const out = buildBudgetUpdate({}, { period: "daily", cents: 10000 });
    expect(out.budget_cents).toBeUndefined();
  });
});

describe("convertBudgetCadence", () => {
  // ⚠️ The PACE carries, not the number. Carrying the number turns $100 a day
  // into $100 total.
  it("carries the pace both ways", () => {
    expect(convertBudgetCadence(10000, { from: "daily", to: "lifetime", durationDays: 14 })).toBe(140000);
    expect(convertBudgetCadence(140000, { from: "lifetime", to: "daily", durationDays: 14 })).toBe(10000);
  });

  it("leaves the amount alone with no duration to convert through", () => {
    expect(convertBudgetCadence(10000, { from: "daily", to: "lifetime", durationDays: null })).toBe(10000);
  });
});

describe("buildBudgetLevelUpdate — CBO and ABO", () => {
  const plan = (adSets, extra = {}) => ({
    daily_budget_cents: 6000,
    delivery_type: "MANUAL_CBO_ADVANTAGE_AUDIENCE",
    campaigns: [{ delivery_type: "MANUAL_CBO_ADVANTAGE_AUDIENCE", ad_sets: adSets }],
    ...extra,
  });

  // ⚠️ META WILL NOT TAKE AN ABO AD SET WITH NO BUDGET, so the switch hands each
  // one the share it was already spending — the campaign's total is unchanged
  // the instant the level flips.
  it("seeds every ad set from its split when switching to ad set budgets", () => {
    const out = buildBudgetLevelUpdate(plan([{ budget_split_pct: 75 }, { budget_split_pct: 25 }]), "adset");
    expect(out.campaigns[0].ad_sets.map((a) => a.budget_cents)).toEqual([4500, 1500]);
    expect(out.budget_level).toBe("adset");
    expect(out.campaigns[0].delivery_type).toBe("MANUAL_ABO_ADVANTAGE_AUDIENCE");
  });

  it("splits evenly when the ad sets carry no split, and keeps an amount already set", () => {
    const out = buildBudgetLevelUpdate(plan([{}, { budget_cents: 1000 }]), "adset");
    expect(out.campaigns[0].ad_sets.map((a) => a.budget_cents)).toEqual([3000, 1000]);
  });

  it("answers Meta's budget sharing question with a no by default", () => {
    const out = buildBudgetLevelUpdate(plan([{}]), "adset");
    expect(out.adset_budget_sharing).toBe(false);
    expect(out.campaigns[0].adset_budget_sharing).toBe(false);
  });

  it("going back to a campaign budget swaps the delivery type and seeds nothing", () => {
    const out = buildBudgetLevelUpdate(plan([{ budget_split_pct: 50 }], { budget_level: "adset" }), "campaign");
    expect(out.budget_level).toBe("campaign");
    expect(out.delivery_type).toBe("MANUAL_CBO_ADVANTAGE_AUDIENCE");
    // The ad sets pass through untouched — no amounts are invented for a level
    // that has no use for them.
    expect(out.campaigns[0].ad_sets).toEqual([{ budget_split_pct: 50 }]);
  });

  it("carries budget sharing to every campaign", () => {
    const out = buildBudgetSharingUpdate(plan([{}]), true);
    expect(out.adset_budget_sharing).toBe(true);
    expect(out.campaigns[0].adset_budget_sharing).toBe(true);
  });
});
