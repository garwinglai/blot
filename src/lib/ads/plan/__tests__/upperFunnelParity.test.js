import { describe, it, expect } from "vitest";
import {
  optimizationEventOptions,
  defaultOptimizationEvent,
  resolveAdSetOptimization,
  mergedAdSetEvent,
} from "../resolveOptimization";

/**
 * Upper-funnel objectives are the same decision made at a different depth, not a
 * lesser version of Sales and Leads. These lock the three ways they used to
 * differ: a two-item menu, an option with no real Meta goal behind it, and a
 * goal that got auto-filled so the row could never go unchecked.
 */
describe("upper-funnel objectives offer Meta's real goals", () => {
  const UPPER = ["TRAFFIC", "AWARENESS", "ENGAGEMENT"];

  it("offers more than the old two options each", () => {
    for (const obj of UPPER) {
      expect(optimizationEventOptions(obj).length).toBeGreaterThan(2);
    }
  });

  /**
   * ⚠️ THE REAL GUARD. An option with no entry in UPPER_FUNNEL_GOALS silently
   * collapses to that objective's `default` at push — the menu offers a choice
   * the platform never receives. Resolve each option for real and assert the
   * goal actually differs from what the default would produce.
   */
  it("maps every option to a distinct Meta optimization_goal, not the default", () => {
    for (const obj of UPPER) {
      const goals = optimizationEventOptions(obj).map((event) => {
        const plan = { objective: obj, optimization_event: event };
        return resolveAdSetOptimization(plan, {}, {}).optimizationGoal;
      });
      // Distinct proves none silently folded into `default`.
      expect(new Set(goals).size).toBe(goals.length);
    }
  });

  it("still has a safe default for a plan that reaches push unasked", () => {
    for (const obj of UPPER) {
      const goal = resolveAdSetOptimization({ objective: obj }, {}, {}).optimizationGoal;
      expect(goal).toBeTruthy();
      expect(optimizationEventOptions(obj)).toContain(defaultOptimizationEvent(obj));
    }
  });

  it("lets no objective take a goal from a structure rebuild", () => {
    // Upper-funnel used to be exempt, which re-checked the row an objective
    // change had just cleared.
    for (const obj of [...UPPER, "SALES", "LEADS"]) {
      expect(mergedAdSetEvent(obj, "REACH", null)).toBe(null);
    }
  });
});
