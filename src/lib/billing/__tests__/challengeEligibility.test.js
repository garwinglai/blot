import { describe, it, expect } from "vitest";
import { isChallengeEligible } from "../challengeEligibility";

describe("isChallengeEligible", () => {
  it("offers the challenge to a brand new account", () => {
    expect(isChallengeEligible({ plan: "free", subscriptionStatus: "inactive" })).toBe(true);
    // A freshly created row has nulls, which mean the same thing.
    expect(isChallengeEligible({ plan: null, subscriptionStatus: null })).toBe(true);
    expect(isChallengeEligible({})).toBe(true);
  });

  it("does NOT re-offer it to someone who subscribed and left", () => {
    // The trap: a lapsed subscriber is back on plan "free". Testing the plan
    // alone would hand them a second first-term refund.
    expect(isChallengeEligible({ plan: "free", subscriptionStatus: "canceled" })).toBe(false);
  });

  it("does not offer it to current subscribers", () => {
    expect(isChallengeEligible({ plan: "light", subscriptionStatus: "active" })).toBe(false);
    expect(isChallengeEligible({ plan: "pro", subscriptionStatus: "active" })).toBe(false);
    expect(isChallengeEligible({ plan: "pro", subscriptionStatus: "canceling" })).toBe(false);
  });

  it("fails closed on any status it doesn't recognize", () => {
    expect(isChallengeEligible({ plan: "free", subscriptionStatus: "past_due" })).toBe(false);
    expect(isChallengeEligible({ plan: "free", subscriptionStatus: "unpaid" })).toBe(false);
    expect(isChallengeEligible({ plan: "free", subscriptionStatus: "trialing" })).toBe(false);
  });
});
