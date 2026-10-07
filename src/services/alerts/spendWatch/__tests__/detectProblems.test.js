import { describe, it, expect } from "vitest";
import { detectProblems } from "../detectProblems";
import { localClock } from "../fetchAccountSnapshot";

const account = { id: "act_1", currency: "USD", canDeliver: true };
const campaign = (over = {}) => ({
  id: "c1", name: "Spring Sale", effectiveStatus: "ACTIVE", dailyBudget: 30000, lifetimeBudget: 0,
  budgetRemaining: null, spendCap: 0, lifetimeSpend: 0, issues: [], spendToday: 15000,
  spendYesterday: 30000, objectIds: ["a1"], rejectedAds: [], flagged: [], ...over,
});
const at = (hour, campaigns, acct = account) => detectProblems({ account: acct, clock: { hour }, campaigns });
const keys = (ps) => ps.map((p) => p.key);

describe("detectProblems", () => {
  it("a healthy campaign on pace says nothing", () => {
    expect(at(12, [campaign()])).toEqual([]);
  });

  it("over 1.75x the daily budget alerts, even early in the day", () => {
    expect(keys(at(3, [campaign({ spendToday: 60000 })]))).toEqual(["overspending:c1"]);
  });

  it("on pace past 1.75x alerts only once a full day's budget is gone", () => {
    expect(keys(at(8, [campaign({ spendToday: 30000 })]))).toEqual(["overspending:c1"]);
    expect(at(8, [campaign({ spendToday: 20000 })])).toEqual([]);
  });

  it("a normal Meta day up to 75% over is not an alert", () => {
    expect(at(23.5, [campaign({ spendToday: 50000 })])).toEqual([]);
  });

  it("$0 by midday after spending yesterday is stopped spending", () => {
    expect(keys(at(13, [campaign({ spendToday: 0 })]))).toEqual(["stopped_spending:c1"]);
    expect(at(9, [campaign({ spendToday: 0 })])).toEqual([]);
  });

  it("a campaign that never spent isn't stopped, it just hasn't started", () => {
    expect(at(13, [campaign({ spendToday: 0, spendYesterday: 0 })])).toEqual([]);
  });

  it("a known cause replaces the vague 'stopped spending'", () => {
    const ps = at(13, [campaign({ spendToday: 0, effectiveStatus: "WITH_ISSUES", issues: ["Payment failed."] })]);
    expect(keys(ps)).toEqual(["not_running:c1"]);
    expect(ps[0].body).toContain("Payment failed.");
  });

  it("each rejected ad is its own alert", () => {
    const ps = at(10, [campaign({ rejectedAds: [{ id: "a1", name: "Hero" }, { id: "a2", name: "Promo" }] })]);
    expect(keys(ps)).toEqual(["ad_rejected:a1", "ad_rejected:a2"]);
    expect(ps[0].category).toBe("ad_rejections");
  });

  it("a flagged ad or ad set is its own alert, with Meta's reason", () => {
    const ps = at(10, [campaign({ flagged: [{ id: "s1", name: "Broad", level: "ad set", reason: "Payment method failed." }] })]);
    expect(keys(ps)).toEqual(["flagged:s1"]);
    expect(ps[0].title).toBe("An ad set in Spring Sale has a problem");
    expect(ps[0].body).toContain("Meta says: Payment method failed.");
  });

  it("budget spent out and spending limit reached", () => {
    expect(keys(at(10, [campaign({ lifetimeBudget: 100000, budgetRemaining: 500, dailyBudget: 0 })]))).toEqual(["budget_spent_out:c1"]);
    expect(keys(at(10, [campaign({ spendCap: 100000, lifetimeSpend: 99000 })]))).toEqual(["spend_cap_reached:c1"]);
  });

  it("a blocked account is said once, not per campaign", () => {
    const blocked = { ...account, canDeliver: false, isSpendLimitReached: true, spendCap: 500000 };
    const ps = at(13, [campaign({ spendToday: 0 }), campaign({ id: "c2", spendToday: 0 })], blocked);
    expect(keys(ps)).toEqual(["account_spend_cap:act_1"]);
    expect(ps[0].body).toContain("$5,000.00");
  });

  it("copy has no em dashes or semicolons", () => {
    const ps = [
      ...at(13, [campaign({ spendToday: 0, rejectedAds: [{ id: "a", name: "x" }] }), campaign({ id: "c2", spendToday: 60000 })]),
      ...at(13, [], { ...account, canDeliver: false, accountStatus: "unsettled" }),
    ];
    for (const p of ps) expect(p.title + p.body).not.toMatch(/[—;]/);
  });
});

describe("localClock", () => {
  it("reads the date and hour in the account's own timezone", () => {
    const now = new Date("2026-10-07T03:30:00Z");
    expect(localClock("America/Los_Angeles", now)).toEqual({ today: "2026-10-06", yesterday: "2026-10-05", hour: 20.5 });
    expect(localClock(null, now)).toEqual({ today: "2026-10-07", yesterday: "2026-10-06", hour: 3.5 });
  });
});
