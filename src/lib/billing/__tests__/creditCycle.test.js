/**
 * settleCreditCycle replaced two daily crons, so these lock the two things that
 * make the swap safe rather than merely equivalent:
 *
 *   1. THE CHEAP GATE. This runs on every paid action. If it ever reaches Stripe
 *      for an ordinary user, one outage or rate limit takes down chat itself.
 *   2. IT NEVER THROWS. Billing maintenance must not be able to block the action
 *      the person actually came to do.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const retrieve = vi.fn();
const grantMonthlyCredits = vi.fn(async () => 500);
const releaseMaturedReferralRewards = vi.fn(async () => ({ released: 0 }));
const updateRow = vi.fn(() => ({ eq: () => Promise.resolve({ error: null }) }));

vi.mock("@/services/stripe", () => ({
  getStripe: () => ({ subscriptions: { retrieve } }),
}));
vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({ from: () => ({ update: updateRow }) }),
}));
vi.mock("../credits", () => ({
  grantMonthlyCredits: (...a) => grantMonthlyCredits(...a),
  releaseMaturedReferralRewards: (...a) => releaseMaturedReferralRewards(...a),
}));

const { settleCreditCycle } = await import("../creditCycle");

const DAY = 86400000;
const past = new Date(Date.now() - 3 * DAY).toISOString();
const future = new Date(Date.now() + 20 * DAY).toISOString();

/** A supabase stub whose user_credits read returns `row`. */
function clientFor(row, { readFails = false } = {}) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (readFails) throw new Error("db down");
            return { data: row, error: null };
          },
        }),
      }),
    }),
  };
}

/** A Stripe subscription whose price recurs every `months`. */
function subscription(months, { status = "active" } = {}) {
  return {
    status,
    items: {
      data: [{
        price: { id: "price_test", recurring: { interval: "month", interval_count: months } },
        current_period_end: Math.floor((Date.now() + 90 * DAY) / 1000),
      }],
    },
    metadata: { plan: "pro" },
  };
}

beforeEach(() => {
  retrieve.mockReset();
  grantMonthlyCredits.mockClear();
  releaseMaturedReferralRewards.mockClear();
  updateRow.mockClear();
});

describe("settleCreditCycle — the cheap gate", () => {
  const skipped = [
    ["a free account", { plan: "free", subscription_status: "inactive" }],
    ["a trial user with no subscription", { plan: "free", subscription_status: "inactive", period_end: past }],
    ["a subscriber whose cycle has not lapsed", {
      plan: "pro", subscription_status: "active", stripe_subscription_id: "sub_1", period_end: future,
    }],
    ["a cancelled subscription", {
      plan: "pro", subscription_status: "canceled", stripe_subscription_id: "sub_1", period_end: past,
    }],
    ["a row with no subscription id", { plan: "pro", subscription_status: "active", period_end: past }],
    ["no credits row at all", null],
  ];

  for (const [name, row] of skipped) {
    it(`never calls Stripe for ${name}`, async () => {
      const res = await settleCreditCycle("u1", clientFor(row));
      expect(retrieve).not.toHaveBeenCalled();
      expect(grantMonthlyCredits).not.toHaveBeenCalled();
      expect(res.granted).toBe(0);
    });
  }
});

describe("settleCreditCycle — a lapsed cycle", () => {
  const due = {
    plan: "pro",
    subscription_status: "active",
    stripe_subscription_id: "sub_1",
    period_start: new Date(Date.now() - 35 * DAY).toISOString(),
    period_end: past,
  };

  it("grants the reached cycle for a semi-annual subscriber", async () => {
    retrieve.mockResolvedValue(subscription(6));
    const res = await settleCreditCycle("u1", clientFor(due));

    expect(retrieve).toHaveBeenCalledWith("sub_1");
    expect(res.granted).toBe(500);
    // Idempotent per cycle: two requests racing through the gate can't double-grant.
    const marker = grantMonthlyCredits.mock.calls[0][0].cycleMarker;
    expect(marker).toContain("cycle:sub_1:");
  });

  it("refuses to grant for a MONTHLY subscriber — invoice.paid owns that grant", async () => {
    // Granting here would race the renewal webhook into a double month.
    retrieve.mockResolvedValue(subscription(1));
    const res = await settleCreditCycle("u1", clientFor(due));

    expect(retrieve).toHaveBeenCalled();
    expect(grantMonthlyCredits).not.toHaveBeenCalled();
    expect(res.granted).toBe(0);
  });

  it("refuses to grant past the term the user paid for", async () => {
    const sub = subscription(6);
    sub.items.data[0].current_period_end = Math.floor((Date.now() - DAY) / 1000);
    retrieve.mockResolvedValue(sub);

    expect((await settleCreditCycle("u1", clientFor(due))).granted).toBe(0);
    expect(grantMonthlyCredits).not.toHaveBeenCalled();
  });

  it("refuses to grant on a subscription Stripe says is unpaid", async () => {
    retrieve.mockResolvedValue(subscription(6, { status: "unpaid" }));

    expect((await settleCreditCycle("u1", clientFor(due))).granted).toBe(0);
    expect(grantMonthlyCredits).not.toHaveBeenCalled();
  });
});

describe("settleCreditCycle — it can never block the caller", () => {
  it("swallows a dead Stripe subscription", async () => {
    // The exact failure that errored daily for two weeks under the cron.
    retrieve.mockRejectedValue(new Error("No such subscription: 'sub_gone'"));
    const due = {
      plan: "pro", subscription_status: "active", stripe_subscription_id: "sub_gone",
      period_start: new Date(Date.now() - 35 * DAY).toISOString(), period_end: past,
    };
    await expect(settleCreditCycle("u1", clientFor(due))).resolves.toEqual({ granted: 0, released: 0 });
  });

  it("swallows a failed credits read", async () => {
    await expect(settleCreditCycle("u1", clientFor(null, { readFails: true }))).resolves.toBeTruthy();
  });

  it("returns early without a user or a client", async () => {
    expect(await settleCreditCycle(null, clientFor(null))).toEqual({ granted: 0, released: 0 });
    expect(releaseMaturedReferralRewards).not.toHaveBeenCalled();
  });
});

describe("settleCreditCycle — referral payouts", () => {
  it("releases only THIS user's matured rewards, never the whole platform's", async () => {
    releaseMaturedReferralRewards.mockResolvedValueOnce({ released: 1 });
    const res = await settleCreditCycle("u1", clientFor({ plan: "free", subscription_status: "inactive" }));

    expect(releaseMaturedReferralRewards).toHaveBeenCalledWith(expect.any(Date), { referrerId: "u1" });
    expect(res.released).toBe(1);
  });

  it("still pays referrals when the credit drip throws", async () => {
    // Two independent jobs. One failing must not silently cancel the other.
    retrieve.mockRejectedValue(new Error("stripe down"));
    releaseMaturedReferralRewards.mockResolvedValueOnce({ released: 2 });
    const due = {
      plan: "pro", subscription_status: "active", stripe_subscription_id: "sub_1",
      period_start: new Date(Date.now() - 35 * DAY).toISOString(), period_end: past,
    };

    expect((await settleCreditCycle("u1", clientFor(due))).released).toBe(2);
  });
});
