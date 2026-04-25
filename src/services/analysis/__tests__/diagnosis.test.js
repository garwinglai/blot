import { describe, it, expect } from "vitest";
import { checkLearningPhase, checkColdStart, checkMinimumData } from "../diagnosis/safetyGates";
import { runDiagnosis } from "../diagnosis/runDiagnosis";

describe("safetyGates", () => {
  describe("checkLearningPhase", () => {
    it("blocks LEARNING status", () => {
      expect(checkLearningPhase("LEARNING").blocked).toBe(true);
    });
    it("blocks LEARNING_LIMITED status", () => {
      expect(checkLearningPhase("LEARNING_LIMITED").blocked).toBe(true);
    });
    it("does not block ACTIVE", () => {
      expect(checkLearningPhase("ACTIVE").blocked).toBe(false);
    });
    it("does not block null", () => {
      expect(checkLearningPhase(null).blocked).toBe(false);
    });
  });

  describe("checkColdStart", () => {
    it("observe-only when < 30 days", () => {
      expect(checkColdStart(15, 100).observeOnly).toBe(true);
    });
    it("observe-only when < 50 conversions", () => {
      expect(checkColdStart(60, 30).observeOnly).toBe(true);
    });
    it("not observe-only when both thresholds met", () => {
      expect(checkColdStart(60, 100).observeOnly).toBe(false);
    });
  });

  describe("checkMinimumData", () => {
    it("insufficient with 400 impressions", () => {
      expect(checkMinimumData(400, 30).sufficient).toBe(false);
    });
    it("insufficient with 15 clicks", () => {
      expect(checkMinimumData(1000, 15).sufficient).toBe(false);
    });
    it("sufficient with 500+ impressions and 20+ clicks", () => {
      expect(checkMinimumData(600, 25).sufficient).toBe(true);
    });
  });
});

describe("runDiagnosis", () => {
  const healthyScore = {
    breakEven: { status: "above", ratio: 2.0 },
    benchmark: { status: "above" },
    trajectory: { status: "improving" },
    funnel: { status: "healthy", bottleneckStep: null, details: [] },
    segment: { status: "efficient", wasteful: [], highPerforming: [] },
    creative: { status: "uniform" },
    compositeHealth: "healthy",
  };

  const baseMetrics = {
    totalSpendCents: 50000, totalConversions: 100, totalImpressions: 10000,
    totalClicks: 500, avgFrequency: 1.5, avgCPMCents: 1500,
    effectiveStatus: "ACTIVE", daysSinceStart: 60, targetCPACents: 3000,
    latestCTR: 2.0, priorCTR: 2.0, ctrChangePct: 0, cpmChangePct: 0, adCount: 3,
  };

  it("returns learning_hold when in learning phase", () => {
    const result = runDiagnosis(healthyScore, { ...baseMetrics, effectiveStatus: "LEARNING" }, {});
    expect(result).toHaveLength(1);
    expect(result[0].ruleKey).toBe("learning_hold");
  });

  it("returns empty when insufficient data", () => {
    const result = runDiagnosis(healthyScore, { ...baseMetrics, totalImpressions: 100, totalClicks: 5 }, {});
    expect(result).toHaveLength(0);
  });

  it("returns only info rules during cold start", () => {
    const result = runDiagnosis(healthyScore, { ...baseMetrics, daysSinceStart: 10, totalConversions: 20 }, {});
    for (const d of result) {
      expect(d.severity).toBe("info");
    }
  });

  it("fires statistically_dead when spend > 2x CPA with 0 conversions (even during cold start)", () => {
    const score = { ...healthyScore, breakEven: { status: "below" } };
    const metrics = { ...baseMetrics, totalConversions: 0, totalSpendCents: 7000, targetCPACents: 3000 };
    const result = runDiagnosis(score, metrics, {});
    expect(result.find((d) => d.ruleKey === "statistically_dead")).toBeTruthy();
  });

  it("fires creative_fatigue when frequency high and CTR declining", () => {
    const metrics = { ...baseMetrics, avgFrequency: 4.0, ctrChangePct: -15 };
    const result = runDiagnosis(healthyScore, metrics, {});
    expect(result.find((d) => d.ruleKey === "creative_fatigue")).toBeTruthy();
  });

  it("does not fire scale_opportunity anymore (Phase 4E moved scaling to cron surface)", () => {
    const score = { ...healthyScore, breakEven: { status: "above", ratio: 2.0 } };
    const result = runDiagnosis(score, baseMetrics, {});
    expect(result.find((d) => d.ruleKey === "scale_opportunity")).toBeUndefined();
  });

  it("returns empty array for healthy campaign with no issues", () => {
    const score = { ...healthyScore, breakEven: { status: "above", ratio: 1.3 } };
    const result = runDiagnosis(score, baseMetrics, {});
    const nonInfo = result.filter((d) => d.severity !== "info");
    expect(nonInfo).toHaveLength(0);
  });

  it("fires margin_issue when below break-even but funnel is healthy", () => {
    const score = { ...healthyScore, breakEven: { status: "below" }, funnel: { status: "healthy" }, segment: { status: "efficient" }, compositeHealth: "warning" };
    const result = runDiagnosis(score, baseMetrics, {});
    expect(result.find((d) => d.ruleKey === "margin_issue")).toBeTruthy();
  });
});
