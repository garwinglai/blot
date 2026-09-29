import { describe, it, expect } from "vitest";
import { roundCostCents, spreadRange, projectCpaRangeFromFunnel, projectCpaFromFunnel } from "../mathHelpers";

describe("projectCpaFromFunnel", () => {
  describe("input validation", () => {
    it("returns null when called with no args", () => {
      expect(projectCpaFromFunnel()).toBeNull();
    });

    it("returns null when cpmCents is missing", () => {
      expect(projectCpaFromFunnel({ ctrPct: 1.8, cvrPct: 1.6 })).toBeNull();
    });

    it("returns null when cpmCents is zero or negative", () => {
      expect(projectCpaFromFunnel({ cpmCents: 0, ctrPct: 1.8, cvrPct: 1.6 })).toBeNull();
      expect(projectCpaFromFunnel({ cpmCents: -100, ctrPct: 1.8, cvrPct: 1.6 })).toBeNull();
    });

    it("returns null when ctrPct is missing or invalid", () => {
      expect(projectCpaFromFunnel({ cpmCents: 1500, cvrPct: 1.6 })).toBeNull();
      expect(projectCpaFromFunnel({ cpmCents: 1500, ctrPct: 0, cvrPct: 1.6 })).toBeNull();
    });

    it("returns null when cvrPct is missing or invalid", () => {
      expect(projectCpaFromFunnel({ cpmCents: 1500, ctrPct: 1.8 })).toBeNull();
      expect(projectCpaFromFunnel({ cpmCents: 1500, ctrPct: 1.8, cvrPct: 0 })).toBeNull();
    });
  });

  describe("real-world scenarios", () => {
    // Mirrors the Ellie Pad screenshot scenario from supabase:
    //   cpm $9.56, ctr 2.13%, cvr 1.80%
    //   matches predictions.projectedConversions = 61 over $1,519 spend
    //   → CPA = $1,519 / 61 ≈ $24.90
    it("Ellie Pad scenario: matches the plan's projected $24.90 CPA", () => {
      const cpa = projectCpaFromFunnel({ cpmCents: 956, ctrPct: 2.13, cvrPct: 1.80 });
      // 956 / (0.0213 × 0.018 × 1000) = 956 / 0.3834 = 2493 cents → $24.93
      expect(cpa).toBeGreaterThanOrEqual(2480);
      expect(cpa).toBeLessThanOrEqual(2510);
    });

    // Reference: Retail & E-commerce industry midpoint
    it("Retail & E-commerce midpoint: cpm $15, ctr 1.8%, cvr 1.6%", () => {
      const cpa = projectCpaFromFunnel({ cpmCents: 1500, ctrPct: 1.8, cvrPct: 1.6 });
      // 1500 / (0.018 × 0.016 × 1000) = 1500 / 0.288 = 5208 cents → $52.08
      expect(cpa).toBeGreaterThanOrEqual(5180);
      expect(cpa).toBeLessThanOrEqual(5230);
    });

    // High-converting industry: lower CPA
    it("Strong funnel (high CTR + high CVR) produces low CPA", () => {
      const cpa = projectCpaFromFunnel({ cpmCents: 1000, ctrPct: 3.0, cvrPct: 4.0 });
      // 1000 / (0.03 × 0.04 × 1000) = 1000 / 1.2 = 833 cents → $8.33
      expect(cpa).toBe(833);
    });
  });

  describe("monotonicity", () => {
    it("higher CPM → higher CPA (everything else equal)", () => {
      const low = projectCpaFromFunnel({ cpmCents: 500, ctrPct: 2, cvrPct: 2 });
      const high = projectCpaFromFunnel({ cpmCents: 2000, ctrPct: 2, cvrPct: 2 });
      expect(high).toBeGreaterThan(low);
    });

    it("higher CTR → lower CPA (everything else equal)", () => {
      const low = projectCpaFromFunnel({ cpmCents: 1000, ctrPct: 1, cvrPct: 2 });
      const high = projectCpaFromFunnel({ cpmCents: 1000, ctrPct: 4, cvrPct: 2 });
      expect(high).toBeLessThan(low);
    });

    it("higher CVR → lower CPA (everything else equal)", () => {
      const low = projectCpaFromFunnel({ cpmCents: 1000, ctrPct: 2, cvrPct: 1 });
      const high = projectCpaFromFunnel({ cpmCents: 1000, ctrPct: 2, cvrPct: 4 });
      expect(high).toBeLessThan(low);
    });
  });
});

describe("roundCostCents", () => {
  it("keeps whole cents from $1 up and a hundredth of a cent below", () => {
    expect(roundCostCents(4425.4)).toBe(4425);
    expect(roundCostCents(100.6)).toBe(101);
    expect(roundCostCents(3.5714)).toBe(3.57);
    expect(roundCostCents(55.126)).toBe(55.13);
    expect(roundCostCents(NaN)).toBeNull();
  });
});

describe("projectCpaRangeFromFunnel spreads every rate", () => {
  const args = { cpmLowCents: 1500, cpmMidCents: 2000, cpmHighCents: 2500, ctrPct: 1, cvrPct: 3 };

  it("widens past the CPM-only range, but never to the three-lucky-breaks extremes", () => {
    const r = projectCpaRangeFromFunnel({ ...args, ctrRange: { low: 0.8, high: 1.5 }, cvrRange: { low: 2, high: 5 } });
    expect(r.mid).toBeCloseTo(6667, 0);
    // CPM alone would say $50 to $83; every best or worst case at once, $20 to $156.
    expect(r.low).toBeGreaterThan(2000);
    expect(r.low).toBeLessThan(5000);
    expect(r.high).toBeGreaterThan(8333);
    expect(r.high).toBeLessThan(15625);
    expect([Math.round(r.low / 100), Math.round(r.high / 100)]).toEqual([33, 111]);
  });

  it("is CPM's range alone when the other rates are known points", () => {
    expect(projectCpaRangeFromFunnel(args)).toEqual({ low: 5000, mid: 6667, high: 8333 });
  });
});

describe("spreadRange", () => {
  it("keeps a lopsided range lopsided, and a rate that lowers the cost pulls the other way", () => {
    const r = spreadRange(100, [{ low: 90, mid: 100, high: 200, rises: true }]);
    expect(r).toEqual({ low: 90, mid: 100, high: 200 });
    expect(spreadRange(100, [{ low: 1, mid: 2, high: 4, rises: false }])).toEqual({ low: 50, mid: 100, high: 200 });
  });
});
