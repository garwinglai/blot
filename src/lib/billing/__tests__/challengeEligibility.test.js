import { describe, it, expect } from "vitest";
import {
  isChallengeEligible,
  challengeExpiresAt,
  CHALLENGE_WINDOW_DAYS,
  CHALLENGE_OPENS_AT,
} from "../challengeEligibility";

const DAY = 86400000;
// Well after the offer opened, so these cases test the window and not the floor.
const SIGNUP = new Date("2026-09-01T00:00:00.000Z").getTime();
const iso = (ms) => new Date(ms).toISOString();
const fresh = { plan: "free", subscriptionStatus: "inactive", accountCreatedAt: iso(SIGNUP) };

describe("isChallengeEligible", () => {
  it("offers the challenge to a new account inside its window", () => {
    expect(isChallengeEligible(fresh, SIGNUP)).toBe(true);
    expect(isChallengeEligible(fresh, SIGNUP + 2 * DAY)).toBe(true);
    // A freshly created credits row has nulls, which mean the same thing.
    expect(isChallengeEligible({ ...fresh, plan: null, subscriptionStatus: null }, SIGNUP)).toBe(true);
  });

  it("closes the window on its own after the term", () => {
    const closes = SIGNUP + CHALLENGE_WINDOW_DAYS * DAY;
    expect(isChallengeEligible(fresh, closes - 1000)).toBe(true);
    expect(isChallengeEligible(fresh, closes)).toBe(false);
    expect(isChallengeEligible(fresh, closes + DAY)).toBe(false);
  });

  it("counts each account's window from its OWN signup", () => {
    const later = { ...fresh, accountCreatedAt: iso(SIGNUP + 30 * DAY) };
    const now = SIGNUP + 31 * DAY;
    // Same instant: the older account has expired, the newer one hasn't. That's
    // the point of a per-user deadline over a global one.
    expect(isChallengeEligible(fresh, now)).toBe(false);
    expect(isChallengeEligible(later, now)).toBe(true);
  });

  it("does NOT re-offer it to someone who subscribed and left", () => {
    // The trap: a lapsed subscriber is back on plan "free". Testing the plan
    // alone would hand them a second first-term refund.
    expect(isChallengeEligible({ ...fresh, subscriptionStatus: "canceled" }, SIGNUP)).toBe(false);
  });

  it("does not offer it to current subscribers", () => {
    expect(isChallengeEligible({ ...fresh, plan: "light", subscriptionStatus: "active" }, SIGNUP)).toBe(false);
    expect(isChallengeEligible({ ...fresh, plan: "pro", subscriptionStatus: "canceling" }, SIGNUP)).toBe(false);
  });

  it("fails closed on any status it doesn't recognize", () => {
    for (const status of ["past_due", "unpaid", "trialing"]) {
      expect(isChallengeEligible({ ...fresh, subscriptionStatus: status }, SIGNUP)).toBe(false);
    }
  });

  it("fails closed when the signup date is missing or unreadable", () => {
    expect(isChallengeEligible({ plan: "free", subscriptionStatus: "inactive" }, SIGNUP)).toBe(false);
    expect(isChallengeEligible({ ...fresh, accountCreatedAt: "not a date" }, SIGNUP)).toBe(false);
  });

  it("gives accounts that predate the offer a full window from the open date", () => {
    // Otherwise they'd be born expired, having never once been shown it.
    const opens = new Date(CHALLENGE_OPENS_AT).getTime();
    const old = { ...fresh, accountCreatedAt: iso(opens - 200 * DAY) };
    expect(challengeExpiresAt(old.accountCreatedAt)).toBe(iso(opens + CHALLENGE_WINDOW_DAYS * DAY));
    expect(isChallengeEligible(old, opens + DAY)).toBe(true);
  });
});
