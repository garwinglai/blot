import { describe, it, expect } from "vitest";
import { buildCreativeBrief } from "../refreshTrigger";

describe("buildCreativeBrief", () => {
  it("returns shouldRefresh=false when no fatigue diagnoses", () => {
    const result = buildCreativeBrief({ diagnoses: [{ ruleKey: "high_cpa" }] });
    expect(result.shouldRefresh).toBe(false);
  });

  it("triggers on creative_fatigue diagnosis", () => {
    const result = buildCreativeBrief({ diagnoses: [{ ruleKey: "creative_fatigue" }] });
    expect(result.shouldRefresh).toBe(true);
    expect(result.brief.angles.length).toBeGreaterThan(0);
  });

  it("triggers on frequency_fatigue diagnosis", () => {
    const result = buildCreativeBrief({ diagnoses: [{ ruleKey: "frequency_fatigue" }] });
    expect(result.shouldRefresh).toBe(true);
  });

  it("triggers on ctr_decline diagnosis", () => {
    const result = buildCreativeBrief({ diagnoses: [{ ruleKey: "ctr_decline" }] });
    expect(result.shouldRefresh).toBe(true);
  });

  it("excludes existing angles from suggestions", () => {
    const result = buildCreativeBrief({
      diagnoses: [{ ruleKey: "creative_fatigue" }],
      existingAngles: ["benefit", "social_proof", "curiosity"],
    });
    expect(result.shouldRefresh).toBe(true);
    // Should suggest angles NOT in existing list
    for (const angle of result.brief.angles) {
      expect(["benefit", "social_proof", "curiosity"]).not.toContain(angle);
    }
  });

  it("recycles angles when all are exhausted", () => {
    const allAngles = ["benefit", "promo", "social_proof", "curiosity", "lifestyle", "comparison", "authority", "stat_driven"];
    const result = buildCreativeBrief({
      diagnoses: [{ ruleKey: "creative_fatigue" }],
      existingAngles: allAngles,
    });
    expect(result.shouldRefresh).toBe(true);
    expect(result.brief.angles.length).toBeGreaterThan(0);
  });

  it("includes hook patterns and headline formulas", () => {
    const result = buildCreativeBrief({ diagnoses: [{ ruleKey: "creative_fatigue" }] });
    expect(result.brief.hookPatterns.length).toBeGreaterThan(0);
    expect(result.brief.headlineFormulas.length).toBeGreaterThan(0);
  });

  it("handles empty diagnoses array", () => {
    const result = buildCreativeBrief({ diagnoses: [] });
    expect(result.shouldRefresh).toBe(false);
  });

  it("includes reason describing which fatigue signals fired", () => {
    const result = buildCreativeBrief({
      diagnoses: [{ ruleKey: "creative_fatigue" }, { ruleKey: "frequency_fatigue" }],
    });
    expect(result.brief.reason).toContain("creative fatigue");
    expect(result.brief.reason).toContain("frequency fatigue");
  });
});
