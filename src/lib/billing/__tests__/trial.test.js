import { describe, it, expect } from "vitest";
import {
  TRIAL_DAYS, TRIAL_GRANT, trialEndsAt, trialDaysLeft,
  neverSubscribed, isTrialExpired, trialState,
} from "../trial";
import { PLANS } from "../creditConfig";

const DAY = 86400000;
const START = Date.parse("2026-08-01T00:00:00Z");
const at = (days) => START + days * DAY;
const free = (startedAt) => ({ startedAt, plan: "free", subscriptionStatus: "inactive" });

describe("the trial window", () => {
  it("ends exactly TRIAL_DAYS after it started", () => {
    expect(trialEndsAt(new Date(START).toISOString()))
      .toBe(new Date(at(TRIAL_DAYS)).toISOString());
  });

  it("is not over on the last day, and is over the moment it lapses", () => {
    expect(isTrialExpired(free(new Date(START).toISOString()), at(6.99))).toBe(false);
    expect(isTrialExpired(free(new Date(START).toISOString()), at(7))).toBe(true);
  });

  // Ceil, not floor: someone with four hours left should read "1 day left", not
  // "0 days left" beside a product that still works.
  it("counts a part-day as a day so the countdown never reads zero early", () => {
    const s = new Date(START).toISOString();
    expect(trialDaysLeft(s, at(0))).toBe(7);
    expect(trialDaysLeft(s, at(6.9))).toBe(1);
    expect(trialDaysLeft(s, at(7))).toBe(0);
    expect(trialDaysLeft(s, at(99))).toBe(0); // floored, never negative
  });
});

/**
 * ⚠️ THE LOAD-BEARING TEST IN THIS FILE.
 *
 * markSubscriptionCanceled writes plan:"free" alongside status:"canceled", so a
 * lapsed subscriber is indistinguishable from a new free account if you look at
 * `plan` alone. Any "isn't currently active" formulation therefore hands a second
 * free trial to every person who has ever cancelled — an unbounded, repeatable
 * giveaway to exactly the cohort most likely to use it.
 */
describe("who the trial applies to", () => {
  it("treats a brand-new row (null columns) as never subscribed", () => {
    expect(neverSubscribed({})).toBe(true);
    expect(neverSubscribed({ plan: null, subscriptionStatus: null })).toBe(true);
  });

  it("never expires an active subscriber, however old the account", () => {
    const sub = { startedAt: new Date(START).toISOString(), plan: "light", subscriptionStatus: "active" };
    expect(isTrialExpired(sub, at(999))).toBe(false);
  });

  it("does NOT re-offer a trial to someone who subscribed and cancelled", () => {
    // plan is "free" here precisely because markSubscriptionCanceled sets it.
    const lapsed = { startedAt: new Date(START).toISOString(), plan: "free", subscriptionStatus: "canceled" };
    expect(neverSubscribed(lapsed)).toBe(false);
    expect(isTrialExpired(lapsed, at(999))).toBe(false); // outside the system, not "expired"
    expect(trialState(lapsed, at(999)).onTrial).toBe(false);
  });

  it("keeps past_due and canceling outside the trial system too", () => {
    for (const subscriptionStatus of ["past_due", "canceling", "active", "canceled"]) {
      expect(neverSubscribed({ plan: "free", subscriptionStatus }), subscriptionStatus).toBe(false);
    }
  });
});

/**
 * ⚠️ FAIL OPEN. A missing start date is OUR bookkeeping failing, not the user
 * running out of time. Paywalling a paying customer because a row was slow to
 * write is far worse than handing out a few credits, so the unknown case must
 * never read as expired.
 */
describe("an unknown start date", () => {
  it("is not expired", () => {
    for (const startedAt of [null, undefined, "", "not-a-date"]) {
      expect(isTrialExpired(free(startedAt), at(999)), String(startedAt)).toBe(false);
    }
  });

  it("reports no window rather than a zeroed one", () => {
    expect(trialEndsAt(null)).toBe(null);
    expect(trialDaysLeft(null)).toBe(null);
    expect(trialState(free(null), at(999)).onTrial).toBe(false);
  });
});

describe("the trial ceiling", () => {
  // Derived, not typed — the same drift that made UNIT_COST and the admin grant
  // presets wrong when the peg moved.
  it("is one month of the entry plan", () => {
    expect(TRIAL_GRANT).toBe(PLANS.light.monthlyGrant);
  });

  // At CREDITS_PER_USD = 100 this is the dollar ceiling on one abused trial, and
  // it is the ONLY thing bounding a no-card trial taken with a fresh email.
  it("caps one trial at the entry plan's COGS", () => {
    expect(TRIAL_GRANT / 100).toBeLessThanOrEqual(15);
  });
});

describe("trialState", () => {
  it("gives the popup and the billing panel the same numbers", () => {
    const s = new Date(START).toISOString();
    expect(trialState(free(s), at(3))).toEqual({
      onTrial: true,
      expired: false,
      endsAt: new Date(at(7)).toISOString(),
      daysLeft: 4,
      trialDays: 7,
    });
  });

  it("reports expired once the window closes", () => {
    const state = trialState(free(new Date(START).toISOString()), at(8));
    expect(state.expired).toBe(true);
    expect(state.daysLeft).toBe(0);
  });

  it("reports nothing trial-shaped for a subscriber", () => {
    const sub = { startedAt: new Date(START).toISOString(), plan: "pro", subscriptionStatus: "active" };
    expect(trialState(sub, at(3))).toEqual({
      onTrial: false, expired: false, endsAt: null, daysLeft: null, trialDays: 7,
    });
  });
});
