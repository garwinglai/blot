import { describe, it, expect } from "vitest";
import {
  TRIAL_DAYS, TRIAL_GRANT, trialEndsAt, trialDaysLeft, totalTrialDays,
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
  // ⚠️ IT WAS `PLANS.light.monthlyGrant` AND IT IS NOW PINNED, ON PURPOSE (2026-09-24).
  // Deriving it kept the two in step through a repricing, which was the point — but it
  // also meant the trial moved for reasons that have nothing to do with trials. Light's
  // grant went 1,300 -> 3,500 because a live campaign now carries an always-on agent,
  // and that would have tripled what one no-card throwaway can spend as a silent side
  // effect. The ceiling below is the invariant that actually matters, and it is what
  // 1,500 is sized against.
  it("is pinned, not derived from the entry plan", () => {
    expect(TRIAL_GRANT).toBe(1500);
    expect(TRIAL_GRANT).not.toBe(PLANS.light.monthlyGrant);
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
      extraDays: 0,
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
      onTrial: false, expired: false, endsAt: null, daysLeft: null, trialDays: 7, extraDays: 0,
    });
  });

  it("reports the EFFECTIVE length for a comped account, not the constant", () => {
    const s = new Date(START).toISOString();
    const state = trialState({ ...free(s), extraDays: 5 }, at(3));
    // A pill printing trialDays:7 next to daysLeft:9 would contradict itself.
    expect(state.trialDays).toBe(12);
    expect(state.extraDays).toBe(5);
    expect(state.daysLeft).toBe(9);
    expect(state.endsAt).toBe(new Date(at(12)).toISOString());
  });
});

describe("comped trial days", () => {
  const s = new Date(START).toISOString();

  it("pushes the end date out without moving the start", () => {
    expect(trialEndsAt(s, 5)).toBe(new Date(at(12)).toISOString());
    expect(trialEndsAt(s, 0)).toBe(new Date(at(7)).toISOString());
  });

  it("keeps a comped account out of the gate past day 7", () => {
    expect(isTrialExpired(free(s), at(8))).toBe(true);
    expect(isTrialExpired({ ...free(s), extraDays: 5 }, at(8))).toBe(false);
    expect(isTrialExpired({ ...free(s), extraDays: 5 }, at(12))).toBe(true);
  });

  it("takes days back with a negative value", () => {
    expect(trialDaysLeft(s, at(3), -4)).toBe(0);
    expect(isTrialExpired({ ...free(s), extraDays: -4 }, at(3))).toBe(true);
  });

  it("floors the TOTAL window at zero rather than going negative", () => {
    // A fat-fingered -99 must read as "trial is over", never as an end date
    // BEFORE the start date — which would hand trialDaysLeft a negative window.
    expect(totalTrialDays(-99)).toBe(0);
    expect(trialEndsAt(s, -99)).toBe(new Date(START).toISOString());
    expect(trialDaysLeft(s, at(3), -99)).toBe(0);
  });

  it("reads unusable values as the standard trial, never as an error", () => {
    // This sits under a gate that must not fail closed on bad data.
    for (const bad of [null, undefined, "", "abc", NaN, {}]) {
      expect(totalTrialDays(bad), String(bad)).toBe(TRIAL_DAYS);
    }
  });

  it("is cumulative, matching how extendTrial accrues grants", () => {
    expect(totalTrialDays(3 + 3)).toBe(13);
  });
});
