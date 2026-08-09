import { describe, it, expect } from "vitest";
import { billingIntervalFromPrice } from "../creditConfig";

const price = (interval, interval_count) => ({ id: "price_x", recurring: { interval, interval_count } });

describe("billingIntervalFromPrice", () => {
  it("reads a monthly price as monthly", () => {
    expect(billingIntervalFromPrice(price("month", 1))).toBe("monthly");
    expect(billingIntervalFromPrice({ id: "p", recurring: { interval: "month" } })).toBe("monthly");
  });

  it("reads a 6-month price as semi-annual", () => {
    expect(billingIntervalFromPrice(price("month", 6))).toBe("semiannual");
  });

  // Anything longer than a month gets the multi-month treatment, so a plan sold
  // yearly would still be dripped rather than granted in one six-figure drop.
  it("treats any multi-month cadence as semi-annual", () => {
    expect(billingIntervalFromPrice(price("month", 3))).toBe("semiannual");
    expect(billingIntervalFromPrice(price("year", 1))).toBe("semiannual");
  });

  it("returns null for anything we don't sell, so callers fall back", () => {
    expect(billingIntervalFromPrice(price("week", 2))).toBeNull();
    expect(billingIntervalFromPrice(price("day", 30))).toBeNull();
    expect(billingIntervalFromPrice({ id: "p" })).toBeNull(); // one-time price
    expect(billingIntervalFromPrice(null)).toBeNull();
    expect(billingIntervalFromPrice(undefined)).toBeNull();
  });
});
