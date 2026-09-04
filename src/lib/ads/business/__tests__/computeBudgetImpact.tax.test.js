import { describe, it, expect } from "vitest";
import { computeBudgetImpact } from "../computeBudgetImpact";

/**
 * computeBudgetImpact had NO test file, and it holds one of the three live
 * break-even derivations that bypass mathHelpers. These cover the tax netting
 * and, just as importantly, that the untaxed path is unchanged.
 */

const BASE = {
  dailyCents: 5000,
  objectiveKey: "OUTCOME_SALES",
  marginPercent: 80,
  priceCents: 4900,
  industryCategory: "Health & Wellness",
};

describe("computeBudgetImpact — break-even is unchanged without a confirmed tax answer", () => {
  it("computes price × margin when no tax is passed", () => {
    // 4900 × 0.80 = 3920
    expect(computeBudgetImpact(BASE).breakEvenCpaCents).toBe(3920);
  });

  it("ignores a tax setting the owner never confirmed", () => {
    const unconfirmed = { inclusive: true, rate_pct: 19 }; // no `asked`
    expect(computeBudgetImpact({ ...BASE, tax: unconfirmed }).breakEvenCpaCents).toBe(3920);
  });

  it("ignores a confirmed answer of tax-exclusive pricing", () => {
    const exclusive = { asked: true, inclusive: false };
    expect(computeBudgetImpact({ ...BASE, tax: exclusive }).breakEvenCpaCents).toBe(3920);
  });
});

describe("computeBudgetImpact — break-even nets out confirmed VAT", () => {
  const VAT19 = { asked: true, inclusive: true, rate_pct: 19 };

  it("strips the tax from the shelf price before applying margin", () => {
    // €49.00 gross → €41.18 net → × 0.80 = €32.94, not €39.20.
    expect(computeBudgetImpact({ ...BASE, tax: VAT19 }).breakEvenCpaCents).toBe(3294);
  });

  it("lowers the ceiling, so the same CPA can flip from profitable to unprofitable", () => {
    // A CPA sitting between the gross and net ceilings is the exact case that
    // was being graded wrong: affordable against the shelf price, a loss in fact.
    const withCpa = (tax) =>
      computeBudgetImpact({ ...BASE, tax, resolvedBenchmarks: { cpaCents: 3500 } });

    expect(withCpa(null).breakEvenCpaCents).toBe(3920);
    expect(withCpa(VAT19).breakEvenCpaCents).toBe(3294);
    expect(withCpa(VAT19).breakEvenCpaCents).toBeLessThan(withCpa(null).breakEvenCpaCents);
  });

  it("leaves non-sales objectives alone — they have no break-even to net", () => {
    const leads = computeBudgetImpact({ ...BASE, objectiveKey: "OUTCOME_LEADS", tax: VAT19 });
    expect(leads.breakEvenCpaCents).toBeNull();
  });
});
