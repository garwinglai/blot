import { describe, it, expect } from "vitest";
import { resolveOptimization } from "../push";

// Decide-once-passthrough regression: the plan's chosen upper-funnel
// optimization event must survive to Meta. Before this, TRAFFIC always pushed
// LINK_CLICKS (even when the plan chose landing-page views) and AWARENESS
// always pushed REACH (even when the plan chose ThruPlay).
describe("resolveOptimization — upper-funnel events pass through to Meta", () => {
  it("TRAFFIC honors the plan's landing-page-views choice", () => {
    const res = resolveOptimization({ objective: "TRAFFIC", optimization_event: "LANDING_PAGE_VIEWS" }, null);
    expect(res.optimizationGoal).toBe("LANDING_PAGE_VIEWS");
    expect(res.promotedObject).toBeNull();
  });

  it("TRAFFIC defaults to link clicks when the plan chose link clicks (or nothing)", () => {
    expect(resolveOptimization({ objective: "TRAFFIC", optimization_event: "LINK_CLICK" }, null).optimizationGoal).toBe("LINK_CLICKS");
    expect(resolveOptimization({ objective: "TRAFFIC" }, null).optimizationGoal).toBe("LINK_CLICKS");
  });

  it("AWARENESS honors ThruPlay and defaults to reach", () => {
    expect(resolveOptimization({ objective: "AWARENESS", optimization_event: "THRUPLAY" }, null).optimizationGoal).toBe("THRUPLAY");
    expect(resolveOptimization({ objective: "AWARENESS" }, null).optimizationGoal).toBe("REACH");
  });

  it("ENGAGEMENT honors ThruPlay and defaults to post engagement", () => {
    expect(resolveOptimization({ objective: "ENGAGEMENT", optimization_event: "THRUPLAY" }, null).optimizationGoal).toBe("THRUPLAY");
    expect(resolveOptimization({ objective: "ENGAGEMENT" }, null).optimizationGoal).toBe("POST_ENGAGEMENT");
  });

  it("upper-funnel needs no pixel (conversion objectives still require one)", () => {
    expect(() => resolveOptimization({ objective: "AWARENESS" }, null)).not.toThrow();
    expect(() => resolveOptimization({ objective: "SALES", optimization_event: "PURCHASE" }, null)).toThrow(/pixel/i);
    expect(() => resolveOptimization({ objective: "LEADS" }, null)).toThrow(/pixel/i);
  });

  it("SALES keeps the pixel-promoted conversion path unchanged", () => {
    const res = resolveOptimization({ objective: "SALES", optimization_event: "ADD_TO_CART" }, "px_1");
    expect(res.optimizationGoal).toBe("OFFSITE_CONVERSIONS");
    expect(res.promotedObject).toEqual({ pixel_id: "px_1", custom_event_type: "ADD_TO_CART" });
  });
});
