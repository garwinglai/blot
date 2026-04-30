import { describe, it, expect } from "vitest";
import { computeFunnelBandSpread } from "../computeFunnelBandSpread";

describe("computeFunnelBandSpread", () => {
  it("real p25/p75 pass-through, synthetic=false", () => {
    const r = computeFunnelBandSpread({ point: 2.0, p25: 1.5, p75: 2.5 });
    expect(r.low_pct).toBe(1.5);
    expect(r.high_pct).toBe(2.5);
    expect(r.synthetic).toBe(false);
  });

  it("real p25/p75 with point absent still pass-through", () => {
    const r = computeFunnelBandSpread({ p25: 0.8, p75: 1.2 });
    expect(r.low_pct).toBe(0.8);
    expect(r.high_pct).toBe(1.2);
    expect(r.synthetic).toBe(false);
  });

  it("rounds to 2 decimals", () => {
    const r = computeFunnelBandSpread({ p25: 1.23456, p75: 2.98765 });
    expect(r.low_pct).toBe(1.23);
    expect(r.high_pct).toBe(2.99);
  });

  it("p25=p75 returns degenerate band", () => {
    const r = computeFunnelBandSpread({ p25: 1.0, p75: 1.0 });
    expect(r.low_pct).toBe(1.0);
    expect(r.high_pct).toBe(1.0);
    expect(r.synthetic).toBe(false);
  });

  it("inverted p25>p75 falls through to synthetic-or-null path", () => {
    const r = computeFunnelBandSpread({ point: 2.0, p25: 3.0, p75: 1.0 });
    // Inverted percentiles aren't real — fall back to synthetic from point.
    expect(r.synthetic).toBe(true);
    expect(r.low_pct).toBe(1.7); // 2 * 0.85
    expect(r.high_pct).toBe(2.3); // 2 * 1.15
  });

  it("only point present → synthetic ±15%", () => {
    const r = computeFunnelBandSpread({ point: 2.0 });
    expect(r.synthetic).toBe(true);
    expect(r.low_pct).toBe(1.7);
    expect(r.high_pct).toBe(2.3);
  });

  it("only point=0 → synthetic but band is [0, 0]", () => {
    const r = computeFunnelBandSpread({ point: 0 });
    expect(r.synthetic).toBe(true);
    expect(r.low_pct).toBe(0);
    expect(r.high_pct).toBe(0);
  });

  it("point clamps low_pct at 0 (no negative bands)", () => {
    // tiny positive point would yield a negative low_pct without clamp
    const r = computeFunnelBandSpread({ point: 0.01 });
    expect(r.low_pct).toBeGreaterThanOrEqual(0);
  });

  it("p25 clamped at 0 (defensive)", () => {
    const r = computeFunnelBandSpread({ p25: -0.5, p75: 1.0 });
    expect(r.low_pct).toBe(0);
    expect(r.high_pct).toBe(1.0);
  });

  it("all null → null band, synthetic=false", () => {
    const r = computeFunnelBandSpread({ point: null, p25: null, p75: null });
    expect(r.low_pct).toBe(null);
    expect(r.high_pct).toBe(null);
    expect(r.synthetic).toBe(false);
  });

  it("empty input → null band", () => {
    const r = computeFunnelBandSpread({});
    expect(r.low_pct).toBe(null);
    expect(r.high_pct).toBe(null);
    expect(r.synthetic).toBe(false);
  });

  it("no args → null band", () => {
    const r = computeFunnelBandSpread();
    expect(r.low_pct).toBe(null);
    expect(r.high_pct).toBe(null);
  });

  it("non-numeric inputs → null band", () => {
    expect(computeFunnelBandSpread({ point: "2", p25: "1", p75: "3" }).low_pct).toBe(null);
    expect(computeFunnelBandSpread({ point: NaN }).low_pct).toBe(null);
    expect(computeFunnelBandSpread({ p25: NaN, p75: 1 }).low_pct).toBe(null);
  });

  it("negative point → null (invalid)", () => {
    const r = computeFunnelBandSpread({ point: -1 });
    expect(r.low_pct).toBe(null);
    expect(r.high_pct).toBe(null);
  });
});
