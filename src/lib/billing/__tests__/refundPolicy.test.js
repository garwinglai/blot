import { describe, it, expect } from "vitest";
import { evaluateRefundEligibility, REFUND_WINDOW_DAYS } from "../refundPolicy";
import { PLANS } from "../creditConfig";

const periodStart = "2026-06-01T00:00:00Z";
const within = new Date("2026-06-04T00:00:00Z"); // 3 days in
const past = new Date("2026-06-15T00:00:00Z"); // 14 days in

// Realistic grant at the current credit unit. The cap is 10% of it.
const grant = 30000;
const cap = 3000;

describe("evaluateRefundEligibility", () => {
  it("eligible when under both the credit cap and the day window", () => {
    const r = evaluateRefundEligibility({ creditsUsedThisPeriod: 2000, monthlyGrant: grant, periodStart, now: within });
    expect(r.creditsCap).toBe(cap);
    expect(r.eligible).toBe(true);
    expect(r.withinUsage).toBe(true);
    expect(r.withinWindow).toBe(true);
  });

  it("not eligible when usage exceeds the cap, even inside the window", () => {
    const r = evaluateRefundEligibility({ creditsUsedThisPeriod: 4000, monthlyGrant: grant, periodStart, now: within });
    expect(r.eligible).toBe(false);
    expect(r.withinUsage).toBe(false);
    expect(r.reason).toContain("used 4000 credits");
  });

  it("not eligible when past the day window, even with low usage", () => {
    const r = evaluateRefundEligibility({ creditsUsedThisPeriod: 500, monthlyGrant: grant, periodStart, now: past });
    expect(r.eligible).toBe(false);
    expect(r.withinWindow).toBe(false);
    expect(r.daysOnPlan).toBe(14);
  });

  it("boundary: exactly at the cap and the window is still eligible", () => {
    const atWindow = new Date("2026-06-08T00:00:00Z"); // exactly 7 days
    const r = evaluateRefundEligibility({ creditsUsedThisPeriod: cap, monthlyGrant: grant, periodStart, now: atWindow });
    expect(r.daysOnPlan).toBe(REFUND_WINDOW_DAYS);
    expect(r.eligible).toBe(true);
  });

  it("no billing period on record is out of policy (window fails)", () => {
    const r = evaluateRefundEligibility({ creditsUsedThisPeriod: 0, monthlyGrant: grant, periodStart: null, now: within });
    expect(r.eligible).toBe(false);
    expect(r.daysOnPlan).toBe(null);
    expect(r.reason).toContain("no billing period");
  });

  // Derived from config, not a literal: the fallback reads PLANS.pro.monthlyGrant,
  // so hardcoding the number here would break on every credit-unit or plan change
  // and tell us nothing about whether the fallback still works.
  it("falls back to the Pro allotment when monthlyGrant is missing", () => {
    const r = evaluateRefundEligibility({ creditsUsedThisPeriod: 0, monthlyGrant: 0, periodStart, now: within });
    expect(r.creditsCap).toBe(Math.round(PLANS.pro.monthlyGrant * 0.1));
  });
});
