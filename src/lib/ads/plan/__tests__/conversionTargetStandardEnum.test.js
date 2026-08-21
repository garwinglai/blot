import { describe, it, expect } from "vitest";
import { resolveAdSetOptimization } from "../resolveOptimization";

/**
 * The picker lists whatever the pixel actually fires, and plenty of pixels fire
 * Meta's own standard names. Picking one must ship as the ENUM, not as OTHER
 * plus a free string describing Meta's event back to Meta.
 */
describe("a picked standard event ships as the enum, not as OTHER", () => {
  const salesPlan = (custom) => ({
    objective: "SALES",
    optimization_event: "PURCHASE",
    optimization_custom_event: custom,
  });

  it("matches across case and separators (CompleteRegistration → COMPLETE_REGISTRATION)", () => {
    const r = resolveAdSetOptimization(
      {
        objective: "LEADS",
        lead_conversion_location: "WEBSITE",
        optimization_event: "LEAD",
        optimization_custom_event: "CompleteRegistration",
      },
      {},
      { pixelId: "px1" },
    );
    expect(r.promotedObject.custom_event_type).toBe("COMPLETE_REGISTRATION");
    expect(r.promotedObject.custom_event_str).toBeUndefined();
  });

  it("still ships a genuinely custom event as OTHER + the verbatim string", () => {
    const r = resolveAdSetOptimization(salesPlan("Lead | Try Free"), {}, { pixelId: "px1" });
    expect(r.promotedObject.custom_event_type).toBe("OTHER");
    expect(r.promotedObject.custom_event_str).toBe("Lead | Try Free");
  });

  it("does NOT promote a standard name that is illegal for this objective", () => {
    // "Subscribe" is a Leads event. On a Sales plan it must stay a custom string
    // rather than become an enum Meta rejects for OFFSITE_CONVERSIONS sales.
    const r = resolveAdSetOptimization(salesPlan("Subscribe"), {}, { pixelId: "px1" });
    expect(r.promotedObject.custom_event_type).toBe("OTHER");
    expect(r.promotedObject.custom_event_str).toBe("Subscribe");
  });

  it("falls back to the standard event when nothing was picked", () => {
    const r = resolveAdSetOptimization(salesPlan(null), {}, { pixelId: "px1" });
    expect(r.promotedObject.custom_event_type).toBe("PURCHASE");
  });
});
