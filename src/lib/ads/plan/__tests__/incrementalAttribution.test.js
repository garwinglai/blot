import { describe, it, expect } from "vitest";
import { incrementalAttributionEligibility, attributionModelLabel } from "../incrementalAttribution";
import {
  buildAdSetIncrementalAttributionUpdate, buildAdSetPerformanceGoalUpdate,
} from "../adSetEditTransforms";
import { getAdSets } from "../adSetAccessors";
import { resolveAdSetOptimization } from "../resolveOptimization";

const eligible = { metaObjective: "OUTCOME_SALES", conversionLocation: "WEBSITE", performanceGoal: "CONVERSIONS" };

/**
 * Meta greys this option out in Ads Manager without saying why, and an owner who has heard
 * of incremental attribution then hunts for it. Every refusal here has to name the field
 * standing in the way — the value of the check is the sentence, not the boolean.
 */
describe("incrementalAttributionEligibility", () => {
  it("allows it on the conversion objectives with a website conversion", () => {
    expect(incrementalAttributionEligibility(eligible).eligible).toBe(true);
    expect(incrementalAttributionEligibility({ ...eligible, metaObjective: "OUTCOME_LEADS" }).eligible).toBe(true);
    // Value optimisation still qualifies — it is maximising the worth of conversions.
    expect(incrementalAttributionEligibility({ ...eligible, performanceGoal: "VALUE" }).eligible).toBe(true);
  });

  it("names the objective when that is what blocks it", () => {
    const { eligible: ok, reason } = incrementalAttributionEligibility({ ...eligible, metaObjective: "OUTCOME_TRAFFIC" });
    expect(ok).toBe(false);
    expect(reason).toMatch(/Sales and Leads/);
    expect(reason).toMatch(/objective/i);
  });

  it("names the conversion location when the lead is captured inside Facebook", () => {
    const { eligible: ok, reason } = incrementalAttributionEligibility({
      ...eligible, metaObjective: "OUTCOME_LEADS", conversionLocation: "INSTANT_FORM",
    });
    expect(ok).toBe(false);
    expect(reason).toMatch(/website/i);
  });

  it("names the performance goal when the ad set optimises for something else", () => {
    const { eligible: ok, reason } = incrementalAttributionEligibility({ ...eligible, performanceGoal: "LINK_CLICKS" });
    expect(ok).toBe(false);
    expect(reason).toMatch(/performance goal/i);
  });

  it("every refusal is a sentence, never a code", () => {
    for (const ctx of [
      { ...eligible, metaObjective: "OUTCOME_AWARENESS" },
      { ...eligible, conversionLocation: "INSTANT_FORM", metaObjective: "OUTCOME_LEADS" },
      { ...eligible, performanceGoal: "REACH" },
    ]) {
      const { reason } = incrementalAttributionEligibility(ctx);
      expect(reason.length).toBeGreaterThan(40);
      expect(reason).toMatch(/\.$/);
    }
  });
});

describe("attributionModelLabel", () => {
  it("names the model the ad set actually runs", () => {
    expect(attributionModelLabel({})).toBe("Standard");
    expect(attributionModelLabel({ incremental_attribution: true })).toBe("Incremental attribution");
  });
});

const plan = () => ({ objective: "SALES", pixel_id: "px1", campaigns: [{ ad_sets: [{ name: "A" }, { name: "B" }] }] });

describe("the two ad set fields behind it", () => {
  it("turns incremental on for one ad set only", () => {
    const next = getAdSets(buildAdSetIncrementalAttributionUpdate(plan(), 1, true));
    expect(next[0].incremental_attribution).toBeFalsy();
    expect(next[1].incremental_attribution).toBe(true);
  });

  it("stores the default performance goal as nothing, not as a second spelling of it", () => {
    const next = getAdSets(buildAdSetPerformanceGoalUpdate(plan(), 0, "CONVERSIONS"));
    expect(next[0].performance_goal).toBeNull();
  });

  /**
   * ⚠️ THE PICKER HAS TO REACH THE PUSH OR IT IS A CONTROL THAT LIES. VALUE is a different
   * Meta optimization_goal, not a label — and anything but an explicit VALUE has to resolve
   * exactly as it did before, or every plan built before the field existed changes at launch.
   */
  it("reaches Meta as the VALUE goal, and changes nothing otherwise", () => {
    const pd = plan();
    const value = getAdSets(buildAdSetPerformanceGoalUpdate(pd, 0, "VALUE"))[0];
    expect(resolveAdSetOptimization(pd, value, { pixelId: "px1" }).optimizationGoal).toBe("VALUE");
    expect(resolveAdSetOptimization(pd, { name: "A" }, { pixelId: "px1" }).optimizationGoal).toBe("OFFSITE_CONVERSIONS");
  });
});
