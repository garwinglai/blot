import { describe, it, expect } from "vitest";
import { resolveAdSetOptimization } from "../resolveOptimization";
import { buildAdSetPixelUpdate } from "../adSetEditTransforms";
import { getAdSets } from "../adSetAccessors";

/**
 * The pixel is an AD SET field on Meta (promoted_object), so an ad set may name
 * its own and the plan's is only the default. These pin both halves, because a
 * campaign that silently reports to the wrong pixel looks like it is working.
 */
const salesPlan = (adSets) => ({
  objective: "OUTCOME_SALES",
  optimization_event: "PURCHASE",
  ad_sets: adSets,
});

describe("the ad set's own pixel", () => {
  it("falls back to the plan's pixel when the ad set names none", () => {
    const out = resolveAdSetOptimization(salesPlan([{}]), {}, { pixelId: "111" });
    expect(out.promotedObject.pixel_id).toBe("111");
  });

  it("uses the ad set's pixel over the plan's", () => {
    const out = resolveAdSetOptimization(salesPlan([{}]), { pixel_id: "222" }, { pixelId: "111" });
    expect(out.promotedObject.pixel_id).toBe("222");
  });

  // Without this an ad set carrying its own pixel would still be refused for a
  // plan that has none set, which is the exact case the field exists to fix.
  it("is enough on its own when the plan has no pixel", () => {
    const out = resolveAdSetOptimization(salesPlan([{}]), { pixel_id: "222" }, { pixelId: null });
    expect(out.promotedObject.pixel_id).toBe("222");
  });

  it("still refuses a sales ad set with no pixel anywhere", () => {
    expect(() => resolveAdSetOptimization(salesPlan([{}]), {}, { pixelId: null })).toThrow(/pixel/i);
  });
});

describe("buildAdSetPixelUpdate", () => {
  it("sets the pixel on one ad set and leaves its siblings alone", () => {
    const plan = salesPlan([{ name: "A" }, { name: "B" }]);
    const next = getAdSets({ ...plan, ...buildAdSetPixelUpdate(plan, 1, "999") });
    expect(next[0].pixel_id).toBeUndefined();
    expect(next[1].pixel_id).toBe("999");
  });

  it("clears back to the plan's pixel rather than to nothing", () => {
    const plan = salesPlan([{ pixel_id: "999" }]);
    const next = getAdSets({ ...plan, ...buildAdSetPixelUpdate(plan, 0, null) });
    expect(next[0].pixel_id).toBeNull();
    expect(resolveAdSetOptimization(plan, next[0], { pixelId: "111" }).promotedObject.pixel_id).toBe("111");
  });
});
