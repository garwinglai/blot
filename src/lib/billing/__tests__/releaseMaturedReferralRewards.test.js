import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Integration test for the referral hold, over a stubbed admin client.
 *
 * The pure rule is covered in referralHold.test.js. What this covers is the
 * part that rule can't reach: that a release actually GRANTS (right user, right
 * amount, right pool), that a void grants NOTHING, and that a lost claim race
 * doesn't pay. Those are the failures that cost real credits, and the 30-day
 * hold means waiting for them in production is not an option.
 */

const state = {
  referrals: [],
  payments: [],
  claimWins: true, // false simulates a concurrent run taking the row first
};
const grants = [];
const updates = [];

vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({
    rpc: async (fn, args) => {
      grants.push({ fn, ...args });
      return { data: null, error: null };
    },
    from: (table) => {
      const b = {
        _table: table,
        _update: null,
        select: function () { return this; },
        eq: function () { return this; },
        in: function () { return this; },
        order: function () { return this; },
        update: function (patch) { this._update = patch; return this; },
      };
      // An .update(...).eq(...).select() chain resolves to the claimed rows.
      b.select = function (cols) {
        if (this._update) {
          updates.push({ table: this._table, patch: this._update });
          return Promise.resolve({ data: state.claimWins ? [{ id: "ref-1" }] : [], error: null });
        }
        this._cols = cols;
        return this;
      };
      // An update awaited WITHOUT .select() (the void path) still has to record.
      b.then = (resolve) => {
        if (b._update) {
          updates.push({ table: b._table, patch: b._update });
          return resolve({ data: null, error: null });
        }
        if (table === "referrals") return resolve({ data: state.referrals, error: null });
        if (table === "payments") return resolve({ data: state.payments, error: null });
        return resolve({ data: [], error: null });
      };
      return b;
    },
  }),
}));

const { releaseMaturedReferralRewards } = await import("../credits");
const { REFERRAL_REWARD, REFERRAL_HOLD_DAYS } = await import("../creditConfig");

const DAY = 86400000;
const NOW = new Date("2026-09-01T00:00:00.000Z");
const daysAgo = (d) => new Date(NOW.getTime() - d * DAY).toISOString();

const qualifying = { id: "ref-1", referrer_id: "referrer-1", referred_user_id: "friend-1" };
const payment = (d, status = "paid") => ({ user_id: "friend-1", status, created_at: daysAgo(d) });

beforeEach(() => {
  state.referrals = [qualifying];
  state.payments = [];
  state.claimWins = true;
  grants.length = 0;
  updates.length = 0;
});

describe("releaseMaturedReferralRewards", () => {
  it("pays the REFERRER their half into the rollover pool once the hold is served", async () => {
    state.payments = [payment(REFERRAL_HOLD_DAYS + 1)];

    const result = await releaseMaturedReferralRewards(NOW);

    expect(result).toMatchObject({ released: 1, voided: 0, held: 0 });
    expect(grants).toHaveLength(1);
    expect(grants[0]).toMatchObject({
      fn: "grant_credits",
      p_user_id: "referrer-1", // the sender, NOT the friend
      p_amount: REFERRAL_REWARD,
      p_reason: "grant_referral",
      p_bucket: "rollover", // rollover never expires
    });
    expect(updates.at(-1).patch).toMatchObject({ status: "rewarded", reward_credits: REFERRAL_REWARD });
  });

  it("grants NOTHING and voids the row when the friend refunded", async () => {
    state.payments = [payment(2, "refunded")];

    const result = await releaseMaturedReferralRewards(NOW);

    expect(result).toMatchObject({ released: 0, voided: 1 });
    expect(grants).toHaveLength(0); // never a clawback — simply never granted
    expect(updates).toEqual([{ table: "referrals", patch: { status: "void" } }]);
  });

  it("leaves a row alone while it is still inside the window", async () => {
    state.payments = [payment(REFERRAL_HOLD_DAYS - 1)];

    const result = await releaseMaturedReferralRewards(NOW);

    expect(result).toMatchObject({ released: 0, voided: 0, held: 1 });
    expect(grants).toHaveLength(0);
    expect(updates).toHaveLength(0); // untouched, so tomorrow's run sees it again
  });

  it("does not pay twice when a concurrent run already claimed the row", async () => {
    state.payments = [payment(REFERRAL_HOLD_DAYS + 5)];
    state.claimWins = false;

    const result = await releaseMaturedReferralRewards(NOW);

    expect(result.released).toBe(0);
    expect(grants).toHaveLength(0);
  });

  it("measures the hold from the FIRST invoice, not a later renewal", async () => {
    // Converted 40 days ago and renewed 10 days ago. The renewal must not
    // restart the clock, or a subscriber would never mature.
    state.payments = [payment(40), payment(10)];

    const result = await releaseMaturedReferralRewards(NOW);

    expect(result.released).toBe(1);
  });

  it("reports rather than pays when no payment sits behind a qualifying row", async () => {
    state.payments = [];

    const result = await releaseMaturedReferralRewards(NOW);

    expect(result.released).toBe(0);
    expect(grants).toHaveLength(0);
    expect(result.errors).toEqual([{ referralId: "ref-1", reason: "no usable subscription payment" }]);
  });

  it("does nothing at all when there are no qualifying referrals", async () => {
    state.referrals = [];

    const result = await releaseMaturedReferralRewards(NOW);

    expect(result).toMatchObject({ released: 0, voided: 0, held: 0 });
    expect(grants).toHaveLength(0);
  });
});
