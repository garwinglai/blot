import { describe, it, expect } from "vitest";
import { deriveBrandRecognition } from "../deriveBrandRecognition";

describe("deriveBrandRecognition", () => {
  it("returns 'unknown' when there is no traction data (unchanged default)", () => {
    expect(deriveBrandRecognition({})).toBe("unknown");
    expect(deriveBrandRecognition({ monthlyRevenueCents: null, monthlyOrderCount: null })).toBe("unknown");
    expect(deriveBrandRecognition()).toBe("unknown");
  });

  it("returns 'new' when the data column exists but sales are minimal", () => {
    expect(deriveBrandRecognition({ monthlyOrderCount: 0, monthlyRevenueCents: 0 })).toBe("new");
    expect(deriveBrandRecognition({ monthlyOrderCount: 5, monthlyRevenueCents: 50_000 })).toBe("new");
  });

  it("keeps a tiny high-AOV shop at 'new' (revenue floor must not over-credit)", () => {
    // The real dogfood case: 3 orders/month, $3,012/mo, no repeat → 'new', not 'emerging'.
    expect(deriveBrandRecognition({ monthlyOrderCount: 3, monthlyRevenueCents: 301_208, repeatRatePct: null })).toBe("new");
  });

  it("tiers up by monthly order volume (the recognition signal)", () => {
    expect(deriveBrandRecognition({ monthlyOrderCount: 25 })).toBe("emerging");
    expect(deriveBrandRecognition({ monthlyOrderCount: 200 })).toBe("established");
    expect(deriveBrandRecognition({ monthlyOrderCount: 1000 })).toBe("strong");
  });

  it("lifts genuine high-revenue brands via the secondary revenue floor", () => {
    // 10 orders but $60k/mo → established by revenue floor.
    expect(deriveBrandRecognition({ monthlyOrderCount: 10, monthlyRevenueCents: 6_000_000 })).toBe("established");
    expect(deriveBrandRecognition({ monthlyOrderCount: 2, monthlyRevenueCents: 30_000_000 })).toBe("strong");
  });

  it("bumps up one tier when repeat-purchase rate is strong (>=25%)", () => {
    // 25 orders → emerging, +30% repeat → established.
    expect(deriveBrandRecognition({ monthlyOrderCount: 25, repeatRatePct: 30 })).toBe("established");
    // strong stays strong (capped).
    expect(deriveBrandRecognition({ monthlyOrderCount: 1000, repeatRatePct: 40 })).toBe("strong");
    // weak repeat doesn't bump.
    expect(deriveBrandRecognition({ monthlyOrderCount: 25, repeatRatePct: 10 })).toBe("emerging");
  });

  it("never bumps up from 'unknown' (no data wins over repeat rate)", () => {
    expect(deriveBrandRecognition({ repeatRatePct: 90 })).toBe("unknown");
  });
});
