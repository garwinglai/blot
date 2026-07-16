import { describe, it, expect } from "vitest";
import { assessABTestViability } from "../abTest";
import { META_GUIDANCE, isGuidanceStale, renderStrategyGuidance, guidanceVersion } from "../metaGuidance";

describe("renderStrategyGuidance", () => {
  it("renders the structural principles with a dated freshness stamp when fresh", () => {
    const out = renderStrategyGuidance(new Date("2026-08-01"));
    expect(out).toMatch(/reviewed 2026-07-15/);
    expect(out).not.toMatch(/stale/i);
    // A load-bearing Andromeda principle is present.
    expect(out).toMatch(/Creative diversity is the primary performance lever/);
    expect(out).toMatch(/default to CBO/i);
  });

  it("flags staleness past the review-due date", () => {
    const out = renderStrategyGuidance(new Date("2027-01-01"));
    expect(out).toMatch(/PAST its .* review date/);
    expect(out).toMatch(/possibly stale/i);
  });
});

describe("guidanceVersion", () => {
  it("stamps the dated version + staleness for the decision audit", () => {
    expect(guidanceVersion(new Date("2026-08-01"))).toEqual({
      last_reviewed: META_GUIDANCE.lastReviewed,
      next_review_due: META_GUIDANCE.nextReviewDue,
      stale: false,
    });
    expect(guidanceVersion(new Date("2027-01-01")).stale).toBe(true);
  });
});

describe("isGuidanceStale", () => {
  it("false before the review-due date, true after", () => {
    expect(isGuidanceStale(new Date("2026-08-01"))).toBe(false);
    expect(isGuidanceStale(new Date("2027-01-01"))).toBe(true);
  });
  it("tolerates a bad date (not stale)", () => {
    expect(isGuidanceStale("not-a-date")).toBe(false);
  });
});

describe("assessABTestViability", () => {
  const now = new Date("2026-08-01"); // guidance fresh

  it("no budget / no CPA → not recommended (insufficient data), never guesses", () => {
    const r = assessABTestViability({ dailyBudgetCents: 0, targetCpaCents: 0, now });
    expect(r.recommend).toBe(false);
    expect(r.reasonCode).toBe("insufficient_data");
  });

  it("thin budget → not recommended, cells can't clear the learning phase", () => {
    // $100/day, $30 CPA: per cell $50/day << ~$214/day learning floor per cell.
    const r = assessABTestViability({ dailyBudgetCents: 10000, targetCpaCents: 3000, durationDays: 14, now });
    expect(r.recommend).toBe(false);
    expect(r.reasonCode).toBe("thin_for_learning");
    expect(r.reason).toMatch(/consolidated/i);
  });

  it("clears learning but too few conversions → thin for significance", () => {
    // $440/day, $30 CPA, 7 days: per cell clears the ~$214 floor, but only ~51 conv < 100.
    const r = assessABTestViability({ dailyBudgetCents: 44000, targetCpaCents: 3000, durationDays: 7, now });
    expect(r.recommend).toBe(false);
    expect(r.reasonCode).toBe("thin_for_significance");
  });

  it("big budget + enough conversions → recommended, suggests a structural variable", () => {
    // $1000/day, $30 CPA, 14 days: per cell $500/day clears learning, ~233 conv > 100.
    const r = assessABTestViability({ dailyBudgetCents: 100000, targetCpaCents: 3000, durationDays: 14, now });
    expect(r.recommend).toBe(true);
    expect(r.reasonCode).toBe("viable");
    expect(r.suggestedVariable).toBe("audience");
  });

  it("defaults duration to the guidance minimum when unset", () => {
    const r = assessABTestViability({ dailyBudgetCents: 100000, targetCpaCents: 3000, now });
    // minTestDays flight still gathers enough at this budget → viable.
    expect(r.recommend).toBe(true);
    expect(META_GUIDANCE.abTest.minTestDays).toBeGreaterThan(0);
  });

  it("flags stale guidance in the result", () => {
    const r = assessABTestViability({ dailyBudgetCents: 10000, targetCpaCents: 3000, now: new Date("2027-01-01") });
    expect(r.stale).toBe(true);
  });
});
