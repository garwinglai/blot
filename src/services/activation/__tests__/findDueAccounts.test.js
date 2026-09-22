/**
 * Every test here is about NOT emailing someone. The nudge costs Blot an analysis and
 * lands in the inbox of someone deciding whether to trust us, so each disqualifier is
 * load-bearing and a stub that ignores one would pass while the real thing spams.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const getTrialRecord = vi.fn();
const trialState = vi.fn();
const neverSubscribed = vi.fn();
vi.mock("@/lib/billing/trialStore", () => ({ getTrialRecord: (...a) => getTrialRecord(...a) }));
vi.mock("@/lib/billing/trial", () => ({
  trialState: (...a) => trialState(...a),
  neverSubscribed: (...a) => neverSubscribed(...a),
}));

const { findDueAccounts } = await import("../findDueAccounts");

const LA = "America/Los_Angeles";
// 08:45 in LA on the 22nd — inside the morning window.
const NOW = new Date("2026-09-22T15:45:00Z");
const SIGNED_UP = "2026-09-21T18:00:00Z";

const LIVE_CAMPAIGN = {
  id: "c1", name: "Glow Serum", status: "live",
  meta_campaign_id: "120c", product_id: null,
  went_live_at: "2026-09-20T10:00:00Z", created_at: "2026-09-20T09:00:00Z",
};

/**
 * A client that answers each table honestly, so a disqualifier can actually fire.
 * `counts` drive the two fire-once checks; `campaigns` the live-campaign check.
 */
function client({
  integrations = [{ user_id: "u1", id: "i1", access_token: "tok", ad_account_id: "act_1", created_at: "2026-09-01T00:00:00Z", metadata: { ad_account_timezone: LA } }],
  analyses = 0,
  nudges = 0,
  campaigns = [LIVE_CAMPAIGN],
  plan = { plan: "free", subscription_status: "inactive" },
  createdAt = SIGNED_UP,
  email = "owner@example.com",
} = {}) {
  return {
    auth: { admin: { getUserById: async () => ({ data: { user: email ? { email, created_at: createdAt } : null } }) } },
    from(table) {
      if (table === "user_integrations") {
        const chain = { select: () => chain, eq: () => chain, not: () => chain, order: () => chain,
          then: (r) => Promise.resolve({ data: integrations }).then(r) };
        return chain;
      }
      if (table === "campaign_health_scores") {
        const chain = { select: () => chain, eq: () => chain, then: (r) => Promise.resolve({ count: analyses }).then(r) };
        return chain;
      }
      if (table === "notifications") {
        const chain = { select: () => chain, eq: () => chain, then: (r) => Promise.resolve({ count: nudges }).then(r) };
        return chain;
      }
      if (table === "campaigns") {
        const chain = { select: () => chain, eq: () => chain, not: () => chain, order: () => chain,
          limit: () => Promise.resolve({ data: campaigns }) };
        return chain;
      }
      if (table === "user_credits") {
        const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: plan }) };
        return chain;
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
}

beforeEach(() => {
  getTrialRecord.mockResolvedValue({ startedAt: SIGNED_UP, extraDays: 0 });
  trialState.mockReturnValue({ expired: false });
  neverSubscribed.mockReturnValue(true);
});

describe("findDueAccounts", () => {
  it("finds the owner whose first morning it is", async () => {
    const out = await findDueAccounts(client(), { now: NOW });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      userId: "u1", email: "owner@example.com", timeZone: LA, accessToken: "tok",
    });
    expect(out[0].campaign.meta_campaign_id).toBe("120c");
  });

  it("skips anyone outside their own morning window", async () => {
    // 23 hours out of 24. This is the filter that keeps the sweep to one query.
    const evening = new Date("2026-09-23T02:00:00Z"); // 19:00 in LA
    expect(await findDueAccounts(client(), { now: evening })).toEqual([]);
  });

  it("skips an owner who has already analyzed something themselves", async () => {
    expect(await findDueAccounts(client({ analyses: 1 }), { now: NOW })).toEqual([]);
  });

  it("never nudges the same owner twice", async () => {
    // ⚠️ The prior notification IS the record. Without this the analysis repeats every
    // morning of the trial, on Blot's tab, at someone who already got the email.
    expect(await findDueAccounts(client({ nudges: 1 }), { now: NOW })).toEqual([]);
  });

  it("skips an owner with nothing live to report on", async () => {
    expect(await findDueAccounts(client({ campaigns: [] }), { now: NOW })).toEqual([]);
  });

  it("skips someone who signed up this same morning", async () => {
    // Being emailed 90 minutes after connecting reads as Blot lying in wait.
    const out = await findDueAccounts(client({ createdAt: "2026-09-22T14:00:00Z" }), { now: NOW });
    expect(out).toEqual([]);
  });

  it("skips an expired trial", async () => {
    // Paying for an analysis to talk to someone who already left.
    trialState.mockReturnValue({ expired: true });
    expect(await findDueAccounts(client(), { now: NOW })).toEqual([]);
  });

  it("skips a subscriber, who is not being activated", async () => {
    neverSubscribed.mockReturnValue(false);
    expect(await findDueAccounts(client(), { now: NOW })).toEqual([]);
  });

  it("skips an account with no stored ad account timezone", async () => {
    // No zone means no honest way to know it is their morning, and guessing UTC
    // would email someone in the middle of their night.
    const noTz = [{ user_id: "u1", id: "i1", access_token: "tok", ad_account_id: "act_1", created_at: "2026-09-01T00:00:00Z", metadata: {} }];
    expect(await findDueAccounts(client({ integrations: noTz }), { now: NOW })).toEqual([]);
  });

  it("uses the DEFAULT ad account's zone, not the first row's", async () => {
    // ⚠️ Two ad accounts is usually two businesses. Reading the first row's zone would
    // send at the wrong hour for anyone whose default is not their oldest account.
    const integrations = [
      { user_id: "u1", id: "i1", access_token: "old", ad_account_id: "act_1", created_at: "2026-09-01T00:00:00Z", metadata: { ad_account_timezone: "Asia/Tokyo" } },
      { user_id: "u1", id: "i2", access_token: "tok", ad_account_id: "act_2", created_at: "2026-09-02T00:00:00Z", metadata: { ad_account_timezone: LA, is_default_ad_account: true } },
    ];
    const out = await findDueAccounts(client({ integrations }), { now: NOW });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ timeZone: LA, accessToken: "tok" });
  });

  it("stops at the limit, so one sweep cannot start more analyses than it can finish", async () => {
    const integrations = ["u1", "u2", "u3"].map((u, i) => ({
      user_id: u, id: `i${i}`, access_token: "tok", ad_account_id: `act_${i}`,
      created_at: "2026-09-01T00:00:00Z", metadata: { ad_account_timezone: LA },
    }));
    const out = await findDueAccounts(client({ integrations }), { now: NOW, limit: 2 });
    expect(out).toHaveLength(2);
  });

  it("does nothing when nobody has Meta connected", async () => {
    expect(await findDueAccounts(client({ integrations: [] }), { now: NOW })).toEqual([]);
  });
});
