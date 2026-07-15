import { describe, it, expect } from "vitest";
import { resolveBidStrategy, BID_STRATEGY } from "../bidStrategy";

describe("resolveBidStrategy — bounded exception engine", () => {
  it("defaults to automatic (lowest cost) with no posture", () => {
    const r = resolveBidStrategy({});
    expect(r.strategy).toBe(BID_STRATEGY.LOWEST_COST);
    expect(r.amountCents).toBeNull();
    expect(r.reasonCode).toBe("default_automatic");
  });

  it("neutral / aggressive posture stays automatic (no cap)", () => {
    for (const posture of ["neutral", "aggressive"]) {
      const r = resolveBidStrategy({ posture, breakEvenCents: 2000 });
      expect(r.strategy).toBe(BID_STRATEGY.LOWEST_COST);
      expect(r.amountCents).toBeNull();
    }
  });

  it("profit-protective + break-even → cost cap AT break-even", () => {
    const r = resolveBidStrategy({ posture: "profit_protective", breakEvenCents: 2475 });
    expect(r.strategy).toBe(BID_STRATEGY.COST_CAP);
    expect(r.amountCents).toBe(2475);
    expect(r.reasonCode).toBe("profit_protective_cost_cap");
    expect(r.reason).toContain("$25"); // prose rounds 2475c break-even to $25
  });

  it("profit-protective WITHOUT a valid break-even falls back to automatic (never an amount-less cap)", () => {
    for (const breakEvenCents of [null, 0, -100]) {
      const r = resolveBidStrategy({ posture: "profit_protective", breakEvenCents });
      expect(r.strategy).toBe(BID_STRATEGY.LOWEST_COST);
      expect(r.amountCents).toBeNull();
    }
  });
});
