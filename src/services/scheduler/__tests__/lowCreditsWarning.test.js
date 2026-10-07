import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/email/campaignAlerts", () => ({ maybeSendAlert: vi.fn(async () => {}) }));
vi.mock("@/lib/billing/credits", () => ({ getCredits: vi.fn() }));
import { maybeSendAlert } from "@/services/email/campaignAlerts";
import { getCredits } from "@/lib/billing/credits";
import { maybeWarnLowCredits, dailyBurn, daysLeft } from "../lowCreditsWarning";

const NOW = Date.parse("2026-10-07T12:00:00Z");
const DAY = 86400000;
const ago = (d) => new Date(NOW - d * DAY).toISOString();

// Each table answers with fixed rows, whatever the filters. Inserts are recorded.
function admin({ ledger = [], topUps = [], warned = [], periodEnd = null } = {}) {
  const inserts = [];
  const answer = (table, filters) => {
    if (table === "credit_ledger") return filters.includes("gt") ? topUps : ledger;
    if (table === "notifications") return warned;
    return [];
  };
  const from = (table) => {
    const filters = [];
    const q = {
      select: () => q, eq: () => q, lt: () => q, gte: () => q, order: () => q,
      gt: () => { filters.push("gt"); return q; },
      limit: async () => ({ data: answer(table, filters) }),
      maybeSingle: async () => ({ data: { period_end: periodEnd } }),
      insert: async (row) => { inserts.push(row); return { error: null }; },
      then: (res) => res({ data: answer(table, filters) }),
    };
    return q;
  };
  return { client: { from }, inserts };
}

// 100 credits a day for the last 7 days.
const steadyWeek = Array.from({ length: 7 }, (_, i) => ({ delta: -100, created_at: ago(i + 1) }));

describe("dailyBurn / daysLeft", () => {
  it("averages a week of spend", () => {
    expect(Math.round(dailyBurn(steadyWeek, NOW))).toBe(100);
    expect(daysLeft(250, 100)).toBe(2);
  });
  it("a new account is averaged over the days it has, not a full week", () => {
    expect(dailyBurn([{ delta: -200, created_at: ago(2) }], NOW)).toBe(100);
  });
  it("nothing spent means no estimate", () => {
    expect(daysLeft(500, dailyBurn([], NOW))).toBeNull();
  });
});

describe("maybeWarnLowCredits", () => {
  beforeEach(() => { maybeSendAlert.mockClear(); getCredits.mockReset(); });

  it("warns once when credits run out within 3 days, linking to billing", async () => {
    getCredits.mockResolvedValue({ spendable: 250, subscription_status: "inactive" });
    const { client, inserts } = admin({ ledger: steadyWeek });
    const res = await maybeWarnLowCredits(client, "u1", { now: NOW });
    expect(res).toEqual({ warned: true, days: 2 });
    expect(inserts[0]).toMatchObject({ user_id: "u1", type: "low_credits" });
    expect(maybeSendAlert.mock.calls[0][3].ctaPath).toBe("/home?panel=settings&tab=billing");
    expect(inserts[0].body).not.toMatch(/[—;]/);
  });

  it("stays quiet with plenty left", async () => {
    getCredits.mockResolvedValue({ spendable: 2000, subscription_status: "active" });
    const { client } = admin({ ledger: steadyWeek });
    expect((await maybeWarnLowCredits(client, "u1", { now: NOW })).warned).toBe(false);
  });

  it("stays quiet when the plan refills before the credits run out", async () => {
    getCredits.mockResolvedValue({ spendable: 250, subscription_status: "active" });
    const { client } = admin({ ledger: steadyWeek, periodEnd: new Date(NOW + DAY).toISOString() });
    expect((await maybeWarnLowCredits(client, "u1", { now: NOW })).warned).toBe(false);
    expect(maybeSendAlert).not.toHaveBeenCalled();
  });

  it("does not repeat until a new top-up", async () => {
    getCredits.mockResolvedValue({ spendable: 250, subscription_status: "inactive" });
    const { client } = admin({ ledger: steadyWeek, warned: [{ id: "n1" }] });
    expect((await maybeWarnLowCredits(client, "u1", { now: NOW })).warned).toBe(false);
  });

  it("leaves an empty balance to the stopped-checking email", async () => {
    getCredits.mockResolvedValue({ spendable: 0, subscription_status: "inactive" });
    const { client } = admin({ ledger: steadyWeek });
    expect((await maybeWarnLowCredits(client, "u1", { now: NOW })).warned).toBe(false);
  });
});
