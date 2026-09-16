import { describe, it, expect } from "vitest";
import { projectCpaRangeFromFunnel, projectCpaFromFunnel } from "../mathHelpers";

describe("projectCpaRangeFromFunnel", () => {
  describe("input validation", () => {
    it("returns null with no args", () => {
      expect(projectCpaRangeFromFunnel()).toBeNull();
    });

    it("returns null when cpmLowCents missing", () => {
      expect(
        projectCpaRangeFromFunnel({ cpmHighCents: 2000, ctrPct: 1.8, cvrPct: 1.6 })
      ).toBeNull();
    });

    it("returns null when cpmHighCents missing", () => {
      expect(
        projectCpaRangeFromFunnel({ cpmLowCents: 1000, ctrPct: 1.8, cvrPct: 1.6 })
      ).toBeNull();
    });

    it("returns null when high < low (malformed band)", () => {
      expect(
        projectCpaRangeFromFunnel({
          cpmLowCents: 2000,
          cpmHighCents: 1000,
          ctrPct: 1.8,
          cvrPct: 1.6,
        })
      ).toBeNull();
    });

    it("returns null when ctrPct invalid", () => {
      expect(
        projectCpaRangeFromFunnel({
          cpmLowCents: 1000,
          cpmHighCents: 2000,
          ctrPct: 0,
          cvrPct: 1.6,
        })
      ).toBeNull();
    });
  });

  describe("range shape", () => {
    it("low ≤ mid ≤ high", () => {
      const r = projectCpaRangeFromFunnel({
        cpmLowCents: 1000,
        cpmHighCents: 2000,
        ctrPct: 1.8,
        cvrPct: 1.6,
      });
      expect(r).not.toBeNull();
      expect(r.low).toBeLessThanOrEqual(r.mid);
      expect(r.mid).toBeLessThanOrEqual(r.high);
    });

    it("low equals high when CPM band is a single point", () => {
      const r = projectCpaRangeFromFunnel({
        cpmLowCents: 1500,
        cpmHighCents: 1500,
        ctrPct: 1.8,
        cvrPct: 1.6,
      });
      expect(r.low).toBe(r.high);
      expect(r.low).toBe(r.mid);
    });

    // Retail & E-commerce: CPM $10-$20, CTR 1.8%, CVR 1.6%
    // low: 1000 / (.018 × .016 × 1000) = 3472 cents
    // high: 2000 / (.018 × .016 × 1000) = 6944 cents
    it("Retail benchmarks produce a real range matching point math", () => {
      const r = projectCpaRangeFromFunnel({
        cpmLowCents: 1000,
        cpmHighCents: 2000,
        ctrPct: 1.8,
        cvrPct: 1.6,
      });
      const low = projectCpaFromFunnel({ cpmCents: 1000, ctrPct: 1.8, cvrPct: 1.6 });
      const high = projectCpaFromFunnel({ cpmCents: 2000, ctrPct: 1.8, cvrPct: 1.6 });
      expect(r.low).toBe(low);
      expect(r.high).toBe(high);
    });
  });

  /** The views read prices views at the estimate's own middle CPM, so the cost does too. */
  it("prices the middle at the estimate's own middle CPM when it sits inside the range", () => {
    const base = { cpmLowCents: 850, cpmHighCents: 2050, ctrPct: 0.95, cvrPct: 7.5 };
    expect(projectCpaRangeFromFunnel({ ...base, cpmMidCents: 1350 }).mid).toBe(1895);
    expect(projectCpaRangeFromFunnel(base).mid).toBe(2035);
    expect(projectCpaRangeFromFunnel({ ...base, cpmMidCents: 9999 }).mid).toBe(2035);
  });
});
