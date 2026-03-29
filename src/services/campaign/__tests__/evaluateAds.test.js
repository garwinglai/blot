import { describe, it, expect } from "vitest";
import { evaluateAds } from "../evaluateAds";

describe("evaluateAds", () => {
  it("returns inconclusive when less than 2 ads", () => {
    const result = evaluateAds({ ads: [{ id: "a1", impressions: 1000, conversions: 50, days_running: 5 }] });
    expect(result.winners).toHaveLength(0);
    expect(result.losers).toHaveLength(0);
    expect(result.inconclusive).toHaveLength(1);
  });

  it("detects a significant winner when one ad clearly outperforms", () => {
    const ads = [
      { id: "a1", impressions: 5000, conversions: 100, days_running: 5 }, // 2% CVR
      { id: "a2", impressions: 5000, conversions: 30, days_running: 5 },  // 0.6% CVR
    ];
    const result = evaluateAds({ ads });
    expect(result.winners).toHaveLength(1);
    expect(result.winners[0].id).toBe("a1");
    expect(result.losers).toHaveLength(1);
    expect(result.losers[0].id).toBe("a2");
  });

  it("returns inconclusive when ads have similar performance", () => {
    const ads = [
      { id: "a1", impressions: 5000, conversions: 50, days_running: 5 }, // 1% CVR
      { id: "a2", impressions: 5000, conversions: 48, days_running: 5 }, // 0.96% CVR
    ];
    const result = evaluateAds({ ads });
    expect(result.winners).toHaveLength(0);
    expect(result.losers).toHaveLength(0);
  });

  it("requires minimum impressions (500) before evaluating", () => {
    const ads = [
      { id: "a1", impressions: 200, conversions: 10, days_running: 5 },
      { id: "a2", impressions: 200, conversions: 2, days_running: 5 },
    ];
    const result = evaluateAds({ ads });
    expect(result.inconclusive).toHaveLength(2);
    expect(result.winners).toHaveLength(0);
  });

  it("requires minimum 3 days running", () => {
    const ads = [
      { id: "a1", impressions: 5000, conversions: 100, days_running: 1 },
      { id: "a2", impressions: 5000, conversions: 30, days_running: 1 },
    ];
    const result = evaluateAds({ ads });
    expect(result.inconclusive).toHaveLength(2);
  });

  it("handles empty ads array", () => {
    const result = evaluateAds({ ads: [] });
    expect(result.winners).toHaveLength(0);
    expect(result.losers).toHaveLength(0);
    expect(result.inconclusive).toHaveLength(0);
  });

  it("handles null/undefined ads", () => {
    const result = evaluateAds({ ads: null });
    expect(result.winners).toHaveLength(0);
  });

  it("identifies multiple losers against one winner", () => {
    const ads = [
      { id: "a1", impressions: 10000, conversions: 200, days_running: 5 }, // 2% CVR - winner
      { id: "a2", impressions: 10000, conversions: 50, days_running: 5 },  // 0.5% CVR - loser
      { id: "a3", impressions: 10000, conversions: 40, days_running: 5 },  // 0.4% CVR - loser
    ];
    const result = evaluateAds({ ads });
    expect(result.winners).toHaveLength(1);
    expect(result.losers.length).toBeGreaterThanOrEqual(1);
  });
});
