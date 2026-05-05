import { describe, it, expect } from "vitest";
import { checkCpaSanity } from "../checkCpaSanity";

describe("checkCpaSanity", () => {
  it("returns ok with no anomalies when metrics sit within ±2× of industry", () => {
    const r = checkCpaSanity({
      cpm: { userValue: 1200, industryValue: 1000, kind: "cost", label: "CPM" },
      ctr: { userValue: 1.8, industryValue: 1.5, kind: "rate", label: "CTR" },
    });
    expect(r.ok).toBe(true);
    expect(r.anomalies).toEqual([]);
  });

  it("flags CTR > 2× industry as a high anomaly", () => {
    const r = checkCpaSanity({
      ctr: { userValue: 5.4, industryValue: 1.8, kind: "rate", label: "CTR" },
    });
    expect(r.ok).toBe(false);
    expect(r.anomalies).toHaveLength(1);
    expect(r.anomalies[0].metric).toBe("CTR");
    expect(r.anomalies[0].direction).toBe("high");
    expect(r.anomalies[0].ratio).toBeCloseTo(3.0, 5);
    expect(r.anomalies[0].statement).toContain("3.0×");
  });

  it("flags CPM < 0.5× industry as a low anomaly", () => {
    const r = checkCpaSanity({
      cpm: { userValue: 400, industryValue: 1200, kind: "cost", label: "CPM" },
    });
    expect(r.ok).toBe(false);
    expect(r.anomalies).toHaveLength(1);
    expect(r.anomalies[0].direction).toBe("low");
    expect(r.anomalies[0].statement).toContain("3.0×"); // 1/0.333 ≈ 3.0× lower
  });

  it("surfaces only the most divergent anomaly when multiple flag", () => {
    const r = checkCpaSanity({
      ctr: { userValue: 4.0, industryValue: 1.8, kind: "rate", label: "CTR" },   // 2.22×
      cvr: { userValue: 8.0, industryValue: 1.5, kind: "rate", label: "CVR" },   // 5.33×
    });
    expect(r.anomalies).toHaveLength(1);
    expect(r.anomalies[0].metric).toBe("CVR");
  });

  it("includes side-by-side recommendation when both daily values supplied", () => {
    const r = checkCpaSanity({
      ctr: { userValue: 6.0, industryValue: 1.8, kind: "rate", label: "CTR" },
      industryRecommendedDailyCents: 18000,
      userBlendedRecommendedDailyCents: 6000,
    });
    expect(r.anomalies[0].statement).toContain("$180");
    expect(r.anomalies[0].statement).toContain("$60");
  });

  it("ignores zero / non-finite inputs", () => {
    const r = checkCpaSanity({
      cpm: { userValue: 0, industryValue: 1000, kind: "cost", label: "CPM" },
      ctr: { userValue: NaN, industryValue: 1.5, kind: "rate", label: "CTR" },
    });
    expect(r.ok).toBe(true);
  });

  it("treats high CTR as advantage and low CTR as disadvantage in copy", () => {
    const high = checkCpaSanity({
      ctr: { userValue: 5.4, industryValue: 1.8, kind: "rate", label: "CTR" },
    });
    expect(high.anomalies[0].statement).toMatch(/won't repeat|narrow-audience|influencer/i);

    const low = checkCpaSanity({
      ctr: { userValue: 0.5, industryValue: 1.8, kind: "rate", label: "CTR" },
    });
    expect(low.anomalies[0].statement).toMatch(/broken pixel|audience mismatch|industry is the safer/i);
  });
});
