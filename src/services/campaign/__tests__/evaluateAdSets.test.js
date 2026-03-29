import { describe, it, expect } from "vitest";
import { evaluateAdSets } from "../evaluateAdSets";

describe("evaluateAdSets", () => {
  it("detects winner when one ad set significantly outperforms", () => {
    const adSets = [
      { id: "as1", impressions: 10000, conversions: 100, days_running: 5 }, // 1% CVR
      { id: "as2", impressions: 10000, conversions: 30, days_running: 5 },  // 0.3% CVR
    ];
    const result = evaluateAdSets({ adSets });
    expect(result.winners).toHaveLength(1);
    expect(result.winners[0].id).toBe("as1");
    expect(result.losers).toHaveLength(1);
    expect(result.losers[0].id).toBe("as2");
  });

  it("marks ad sets as not ready before 3 days", () => {
    const adSets = [
      { id: "as1", impressions: 10000, conversions: 100, days_running: 2 },
      { id: "as2", impressions: 10000, conversions: 50, days_running: 2 },
    ];
    const result = evaluateAdSets({ adSets });
    expect(result.notReady).toHaveLength(2);
    expect(result.winners).toHaveLength(0);
  });

  it("marks ad sets as not ready with insufficient impressions", () => {
    const adSets = [
      { id: "as1", impressions: 2000, conversions: 10, days_running: 4 },
      { id: "as2", impressions: 2000, conversions: 5, days_running: 4 },
    ];
    const result = evaluateAdSets({ adSets });
    expect(result.notReady).toHaveLength(2);
  });

  it("marks as expired after MAX_DAYS (5) without enough data", () => {
    const adSets = [
      { id: "as1", impressions: 2000, conversions: 5, days_running: 6 },
      { id: "as2", impressions: 3000, conversions: 8, days_running: 6 },
    ];
    const result = evaluateAdSets({ adSets });
    expect(result.expired.length).toBeGreaterThan(0);
  });

  it("marks as expired when no significance after MAX_DAYS", () => {
    const adSets = [
      { id: "as1", impressions: 10000, conversions: 100, days_running: 6 }, // 1%
      { id: "as2", impressions: 10000, conversions: 98, days_running: 6 },  // 0.98%
    ];
    const result = evaluateAdSets({ adSets });
    // Similar rates → no winner, should expire
    expect(result.winners).toHaveLength(0);
    expect(result.expired.length).toBeGreaterThan(0);
  });

  it("preserves post ID for winner promotion", () => {
    const adSets = [
      { id: "as1", impressions: 10000, conversions: 100, days_running: 5 },
      { id: "as2", impressions: 10000, conversions: 30, days_running: 5 },
    ];
    const result = evaluateAdSets({ adSets });
    if (result.winners.length > 0) {
      expect(result.winners[0].preservePostId).toBe(true);
    }
  });

  it("returns empty results for single ad set", () => {
    const result = evaluateAdSets({ adSets: [{ id: "as1", impressions: 10000, conversions: 100, days_running: 5 }] });
    expect(result.winners).toHaveLength(0);
    expect(result.losers).toHaveLength(0);
  });

  it("handles empty input", () => {
    const result = evaluateAdSets({ adSets: [] });
    expect(result.winners).toHaveLength(0);
  });
});
