import { describe, it, expect } from "vitest";
import { readOpenItems, withSettledItem, outstandingItems, SETTLED_KEY } from "../planOpenItems";

const planData = {
  objective: "OUTCOME_LEADS",
  commitment: {
    goal_cost_per_result_cents: 4100,
    fix_before_launch: [
      { problem: "The landing page loads in 6.4s on mobile.", fix: "Compress the hero image." },
      { problem: "No pixel is installed.", fix: "Add the Meta pixel." },
    ],
    still_open: [{ missing: "What share of leads become customers", changes: "What a lead can cost." }],
  },
};

describe("planOpenItems", () => {
  it("gives every item a stable id off the immutable list", () => {
    expect(readOpenItems(planData).map((r) => r.id)).toEqual(["fix:0", "fix:1", "open:0"]);
    expect(readOpenItems(planData)[2].what).toBe("What share of leads become customers");
  });

  it("settles one item and leaves the commitment itself untouched", () => {
    const next = withSettledItem(planData, { id: "fix:0", how: "Re-read the page: 1.9s now.", at: "2026-09-23T00:00:00Z" });
    expect(next[SETTLED_KEY]["fix:0"].how).toBe("Re-read the page: 1.9s now.");
    // ⚠️ The record of what Blot SAID must survive the fix, or nothing can grade the call later.
    expect(next.commitment).toBe(planData.commitment);
    expect(outstandingItems(next).map((r) => r.id)).toEqual(["fix:1", "open:0"]);
    expect(readOpenItems(next)[0].settled.how).toBe("Re-read the page: 1.9s now.");
  });

  /**
   * ⚠️ THE SAME-REFERENCE RETURN IS THE GUARD. A made-up id must not leave a resolution behind for
   * an item that does not exist, and the caller uses identity to know there is nothing to write.
   */
  it("writes nothing for an id this plan does not have, or one already settled", () => {
    expect(withSettledItem(planData, { id: "fix:9", how: "made up" })).toBe(planData);
    expect(withSettledItem(planData, { id: "nonsense", how: "made up" })).toBe(planData);
    expect(withSettledItem(planData, { id: "fix:0", how: "" })).toBe(planData);
    const once = withSettledItem(planData, { id: "fix:0", how: "checked it" });
    expect(withSettledItem(once, { id: "fix:0", how: "checked it again" })).toBe(once);
  });

  it("has nothing to read on a plan with no commitment", () => {
    expect(readOpenItems({ objective: "OUTCOME_SALES" })).toEqual([]);
    expect(withSettledItem(null, { id: "fix:0", how: "x" })).toEqual({});
  });
});
