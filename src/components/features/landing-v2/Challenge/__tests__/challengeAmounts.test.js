import { describe, it, expect } from "vitest";
import { fillAmounts, refundByPlan, DEFAULT_CHALLENGE_PLAN } from "../challengeAmounts";

/**
 * These are the dollar figures in a published refund promise, so the thing worth
 * pinning is that they come from the plan table and narrow to the plan the reader
 * picked. A wrong number here is a number we'd have to honor.
 */
describe("refundByPlan", () => {
  it("names each plan beside its own bi-annual charge", () => {
    expect(refundByPlan("semiannual")).toEqual([
      { id: "light", label: "Light", amount: "$299" },
      { id: "pro", label: "Pro", amount: "$599" },
    ]);
  });

  it("opens on the cheaper plan, so nobody meets the bigger number first", () => {
    expect(DEFAULT_CHALLENGE_PLAN).toBe("light");
    expect(refundByPlan("semiannual")[0].id).toBe(DEFAULT_CHALLENGE_PLAN);
  });
});

describe("fillAmounts", () => {
  it("narrows the ad-spend floor to the picked plan", () => {
    const rule = "At least {spend} across the challenge.";
    expect(fillAmounts(rule, "semiannual", "light")).toBe("At least $3,000 across the challenge.");
    expect(fillAmounts(rule, "semiannual", "pro")).toBe("At least $6,000 across the challenge.");
  });

  it("states the spend floor per month, rounded up, per plan", () => {
    // The steps ask for a monthly number because that's how an advertiser
    // budgets. It has to be the SAME floor as {spend}, just divided by the term
    // — a monthly figure that doesn't add back up to the total would be a
    // second, different rule in the published offer.
    const step = "Spend at least {monthlySpend} a month on ads for {months} months.";
    expect(fillAmounts(step, "semiannual", "light")).toBe(
      "Spend at least $1,000 a month on ads for 3 months."
    );
    expect(fillAmounts(step, "semiannual", "pro")).toBe(
      "Spend at least $2,000 a month on ads for 3 months."
    );
  });

  it("fills the term length with no plan picked", () => {
    // {months} is the same on every plan, so it must not depend on the picker
    // the way the dollar figures do.
    expect(fillAmounts("{months} month money back challenge", "semiannual")).toBe(
      "3 month money back challenge"
    );
  });

  it("replaces every occurrence, not just the first", () => {
    // The promise and the steps each name the term twice. A single-shot replace
    // left a raw "{months}" on screen in a published refund promise.
    expect(fillAmounts("{months} months, then {months} more", "semiannual")).toBe(
      "3 months, then 3 more"
    );
  });

  it("prints every plan when no plan is picked", () => {
    // The fallback for any surface without a picker. Losing it would silently
    // quote only the Light figures to everyone.
    expect(fillAmounts("{spend}", "semiannual")).toBe("$3,000 or $6,000");
    expect(fillAmounts("{price}", "semiannual")).toBe("$299 or $599");
  });

  it("leaves text with no placeholder alone", () => {
    expect(fillAmounts("60 days actually running.", "semiannual", "light")).toBe(
      "60 days actually running."
    );
  });
});
