import { describe, it, expect } from "vitest";
import { summarizeUsage } from "../usageSummary";

// A brand-new free account: the 1,000 signup grant lands in the purchased
// (never-expiring) pool, so the PLAN pool is genuinely empty. The dock meter
// used to render a plan bar from this and told an account that had spent
// nothing it was 100% used — hence isFreePlan, which is what both surfaces
// branch on to show one bar instead of two.
const freshFreeUser = {
  plan: "free",
  subscriptionStatus: "inactive",
  planBalance: 0,
  purchasedBalance: 1000,
  purchasedTotal: 1000,
  freeGrant: 1000,
  monthlyGrant: 0,
  plans: [{ id: "light", label: "Light", credits: 13000 }],
};

describe("summarizeUsage", () => {
  it("marks a free account as free, with its credits in the purchased pool", () => {
    const usage = summarizeUsage(freshFreeUser);
    expect(usage.isFreePlan).toBe(true);
    expect(usage.isPaid).toBe(false);
    expect(usage.planLeft).toBe(0);
    expect(usage.purchasedLeft).toBe(1000);
    expect(usage.purchasedPct).toBe(0);
  });

  it("keeps a past_due subscriber on the plan view — they still have a plan", () => {
    const usage = summarizeUsage({
      ...freshFreeUser,
      plan: "light",
      subscriptionStatus: "past_due",
      planBalance: 4000,
    });
    expect(usage.isFreePlan).toBe(false);
    expect(usage.isPaid).toBe(false);
    expect(usage.planLeft).toBe(4000);
  });

  it("reports plan usage against the monthly grant for a subscriber", () => {
    const usage = summarizeUsage({
      plan: "light",
      subscriptionStatus: "active",
      planBalance: 3250,
      monthlyGrant: 13000,
      purchasedBalance: 0,
      purchasedTotal: 0,
      plans: [{ id: "light", label: "Light", credits: 13000 }],
    });
    expect(usage.isFreePlan).toBe(false);
    expect(usage.planLabel).toBe("Light");
    expect(usage.usagePct).toBe(75);
  });
});
