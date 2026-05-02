import { describe, it, expect } from "vitest";
import {
  getMonthlyCpmMultiplier,
  getAverageSeasonalityForRange,
  getDailyMultiplierSeries,
  describeSeasonality,
} from "../seasonality";

describe("getMonthlyCpmMultiplier", () => {
  it("Q4 spike: Nov is the year peak (~1.41)", () => {
    expect(getMonthlyCpmMultiplier(10)).toBeCloseTo(1.41, 2);
  });

  it("Q1 trough: Jan is below 1.0 (~0.78)", () => {
    expect(getMonthlyCpmMultiplier(0)).toBeCloseTo(0.78, 2);
  });

  it("returns 1.0 for invalid month index", () => {
    expect(getMonthlyCpmMultiplier(-1)).toBe(1.0);
    expect(getMonthlyCpmMultiplier(12)).toBe(1.0);
    expect(getMonthlyCpmMultiplier(null)).toBe(1.0);
  });
});

describe("getAverageSeasonalityForRange — single-month windows", () => {
  it("30-day campaign starting Mar 1 returns Mar multiplier", () => {
    const { multiplier, perMonth } = getAverageSeasonalityForRange({
      startDate: "2026-03-01T00:00:00Z",
      durationDays: 30,
    });
    expect(multiplier).toBeCloseTo(0.85, 2);
    expect(perMonth.mar).toBeGreaterThan(20);
  });

  it("7-day campaign in November returns Nov multiplier", () => {
    const { multiplier } = getAverageSeasonalityForRange({
      startDate: "2026-11-05T00:00:00Z",
      durationDays: 7,
    });
    expect(multiplier).toBeCloseTo(1.41, 2);
  });
});

describe("getAverageSeasonalityForRange — month-boundary spans", () => {
  it("Oct 25 → Nov 23 (30d) blends Oct 1.20 + Nov 1.41 day-weighted", () => {
    const { multiplier, perMonth } = getAverageSeasonalityForRange({
      startDate: "2026-10-25T00:00:00Z",
      durationDays: 30,
    });
    // 7 days in Oct (×1.20) + 23 days in Nov (×1.41) / 30 ≈ 1.36
    expect(multiplier).toBeGreaterThan(1.30);
    expect(multiplier).toBeLessThan(1.42);
    expect(perMonth.oct).toBe(7);
    expect(perMonth.nov).toBe(23);
  });

  it("year-boundary span Dec 25 → Jan 23 blends Dec + Jan", () => {
    const { multiplier, perMonth } = getAverageSeasonalityForRange({
      startDate: "2026-12-25T00:00:00Z",
      durationDays: 30,
    });
    // 7 days Dec (×1.35) + 23 days Jan (×0.78) / 30 — should be below 1.0
    expect(multiplier).toBeLessThan(1.0);
    expect(perMonth.dec).toBe(7);
    expect(perMonth.jan).toBe(23);
  });
});

describe("getAverageSeasonalityForRange — full-year and degenerate", () => {
  it("365-day campaign averages close to 1.0 (full-year cycle)", () => {
    const { multiplier } = getAverageSeasonalityForRange({
      startDate: "2026-01-01T00:00:00Z",
      durationDays: 365,
    });
    // Full-year average should be approximately 1.0 since multipliers are
    // calibrated to annual avg. Allow ±5% slop for month-length variance.
    expect(multiplier).toBeGreaterThan(0.95);
    expect(multiplier).toBeLessThan(1.05);
  });

  it("missing startDate returns 1.0 multiplier and empty perMonth", () => {
    const result = getAverageSeasonalityForRange({});
    expect(result.multiplier).toBe(1.0);
    expect(result.perMonth).toEqual({});
  });

  it("ongoing campaign (no duration) defaults to 30-day window from start", () => {
    const { multiplier, perMonth } = getAverageSeasonalityForRange({
      startDate: "2026-11-01T00:00:00Z",
    });
    expect(multiplier).toBeGreaterThan(1.30);
    expect(perMonth.nov).toBeGreaterThan(0);
  });
});

describe("getDailyMultiplierSeries", () => {
  it("emits one entry per day with the matching month multiplier", () => {
    const series = getDailyMultiplierSeries({
      startDate: "2026-10-29T00:00:00Z",
      durationDays: 5,
    });
    expect(series).toHaveLength(5);
    expect(series[0].monthKey).toBe("oct");
    expect(series[0].multiplier).toBeCloseTo(1.20, 2);
    expect(series[3].monthKey).toBe("nov");
    expect(series[3].multiplier).toBeCloseTo(1.41, 2);
  });
});

describe("describeSeasonality", () => {
  it("returns null for full-year campaigns (averages within tolerance)", () => {
    const note = describeSeasonality({
      startDate: "2026-01-01T00:00:00Z",
      durationDays: 365,
    });
    expect(note).toBeNull();
  });

  it("returns null for September-only window (~5% above — at threshold)", () => {
    // Sep is ~1.05, exactly at the ±5% threshold — should not call out.
    const note = describeSeasonality({
      startDate: "2026-09-01T00:00:00Z",
      durationDays: 14,
    });
    expect(note).toBeNull();
  });

  it("calls out Q4 spike with above/below + percent", () => {
    const note = describeSeasonality({
      startDate: "2026-11-01T00:00:00Z",
      durationDays: 30,
    });
    expect(note).toContain("above");
    expect(note).toContain("%");
    expect(note?.toLowerCase()).toContain("nov");
  });

  it("calls out Q1 trough as below average", () => {
    const note = describeSeasonality({
      startDate: "2026-01-01T00:00:00Z",
      durationDays: 30,
    });
    expect(note).toContain("below");
  });
});
