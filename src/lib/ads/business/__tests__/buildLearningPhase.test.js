import { describe, it, expect } from "vitest";
import { buildLearningPhase } from "../buildLearningPhase";

describe("buildLearningPhase — committed CPA precedence", () => {
  const base = {
    dailyBudgetCents: 10000, // $100/day
    adSetCount: 1,
    optimizationEvent: "PURCHASE",
    durationDays: 14,
  };

  it("keys events/day + min-daily off the committed projected CPA (Ellie Pad $9)", () => {
    const r = buildLearningPhase({
      ...base,
      targetCpaCents: 8811,       // break-even — must NOT drive the numbers
      projectedCpaCents: 900,     // the pin
      predictions: { projectedConversions: 45, totalSpendCents: 140000 }, // funnel — ignored
    });
    // $100/day ÷ $9 = ~11.1 sales/day (from the pin, not predictions' 3.2)
    expect(r.projected_events_per_day).toBeCloseTo(11.1, 1);
    // min daily = $9 × 8 events/day = $72 (from the pin, not break-even × 8 = $704.88)
    expect(r.min_daily_spend_cents).toBe(7200);
    expect(r.status).toBe("on_track");
    expect(r.days_to_exit).toBe(Math.ceil(50 / 11.1));
  });

  it("falls back to predictions when no committed CPA", () => {
    const r = buildLearningPhase({
      ...base,
      targetCpaCents: 8811,
      predictions: { projectedConversions: 45, totalSpendCents: 140000 },
    });
    // 45 conversions / 14 days ≈ 3.2/day → at_risk
    expect(r.projected_events_per_day).toBeCloseTo(3.2, 1);
    expect(r.status).toBe("at_risk");
    // min-daily falls back to break-even × 8
    expect(r.min_daily_spend_cents).toBe(8811 * 8);
  });

  it("falls back to break-even CPA when neither committed CPA nor predictions exist", () => {
    const r = buildLearningPhase({ ...base, targetCpaCents: 2000, predictions: null });
    // $100/day ÷ $20 = 5/day
    expect(r.projected_events_per_day).toBe(5);
    expect(r.min_daily_spend_cents).toBe(2000 * 8);
  });
});
