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
    const rule = "At least {spend}, about 3x your subscription cost.";
    expect(fillAmounts(rule, "semiannual", "light")).toBe(
      "At least $900, about 3x your subscription cost."
    );
    expect(fillAmounts(rule, "semiannual", "pro")).toBe(
      "At least $1,800, about 3x your subscription cost."
    );
  });

  it("prints every plan when no plan is picked", () => {
    // The fallback for any surface without a picker. Losing it would silently
    // quote only the Light figures to everyone.
    expect(fillAmounts("{spend}", "semiannual")).toBe("$900 or $1,800");
    expect(fillAmounts("{price}", "semiannual")).toBe("$299 or $599");
  });

  it("leaves text with no placeholder alone", () => {
    expect(fillAmounts("60 days actually running.", "semiannual", "light")).toBe(
      "60 days actually running."
    );
  });
});
