import { describe, it, expect } from "vitest";
import { resolveOptimization } from "../push";
import { optimizationEventOptions, legalOptimizationEvent } from "@/lib/ads/plan/resolveOptimization";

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

  it("upper-funnel needs no pixel; SALES still requires one", () => {
    expect(() => resolveOptimization({ objective: "AWARENESS" }, null)).not.toThrow();
    expect(() => resolveOptimization({ objective: "SALES", optimization_event: "PURCHASE" }, null)).toThrow(/pixel/i);
  });

  it("SALES keeps the pixel-promoted conversion path unchanged", () => {
    const res = resolveOptimization({ objective: "SALES", optimization_event: "ADD_TO_CART" }, "px_1");
    expect(res.optimizationGoal).toBe("OFFSITE_CONVERSIONS");
    expect(res.promotedObject).toEqual({ pixel_id: "px_1", custom_event_type: "ADD_TO_CART" });
  });
});

// Slice D: LEADS resolves by lead destination. INSTANT_FORM runs Meta's native
// in-ad form (LEAD_GENERATION + Page promoted_object + ON_AD, no pixel); WEBSITE
// fires the LEAD event on the landing page (OFFSITE_CONVERSIONS + pixel).
describe("resolveOptimization — LEADS by destination", () => {
  it("INSTANT_FORM optimizes for LEAD_GENERATION on the Page, ON_AD, no pixel", () => {
    const res = resolveOptimization(
      { objective: "LEADS", lead_conversion_location: "INSTANT_FORM" }, null, "page_9",
    );
    expect(res.optimizationGoal).toBe("LEAD_GENERATION");
    expect(res.promotedObject).toEqual({ page_id: "page_9" });
    expect(res.destinationType).toBe("ON_AD");
  });

  it("INSTANT_FORM needs a Page, not a pixel", () => {
    expect(() => resolveOptimization({ objective: "LEADS", lead_conversion_location: "INSTANT_FORM" }, null, null))
      .toThrow(/Page/i);
  });

  it("bare LEADS defaults to INSTANT_FORM (no site / no pixel path)", () => {
    const res = resolveOptimization({ objective: "LEADS" }, null, "page_1");
    expect(res.optimizationGoal).toBe("LEAD_GENERATION");
    expect(res.destinationType).toBe("ON_AD");
  });

  it("WEBSITE fires the LEAD event via the pixel", () => {
    const res = resolveOptimization(
      { objective: "LEADS", lead_conversion_location: "WEBSITE" }, "px_5", "page_1",
    );
    expect(res.optimizationGoal).toBe("OFFSITE_CONVERSIONS");
    expect(res.promotedObject).toEqual({ pixel_id: "px_5", custom_event_type: "LEAD" });
    expect(res.destinationType).toBe("WEBSITE");
  });

  it("WEBSITE without a pixel throws (suggesting the Instant Form)", () => {
    expect(() => resolveOptimization({ objective: "LEADS", lead_conversion_location: "WEBSITE" }, null, "page_1"))
      .toThrow(/pixel|Instant Form/i);
  });

  it("infers INSTANT_FORM from a LEAD_GENERATION ad set when no explicit field", () => {
    const res = resolveOptimization(
      { objective: "LEADS", ad_sets: [{ optimization_goal: "LEAD_GENERATION" }] }, null, "page_1",
    );
    expect(res.optimizationGoal).toBe("LEAD_GENERATION");
    expect(res.destinationType).toBe("ON_AD");
  });
});

// Same invariant, LEADS side. A signup-led campaign optimizing on
// CompleteRegistration used to be hardcoded back to LEAD at push, so the
// strategist's choice never reached Meta.
describe("resolveOptimization — LEADS signup events pass through to Meta", () => {
  const websitePlan = (event) => ({
    objective: "LEADS",
    lead_conversion_location: "WEBSITE",
    optimization_event: event,
  });

  it("honors CompleteRegistration and Subscribe", () => {
    expect(resolveOptimization(websitePlan("COMPLETE_REGISTRATION"), "px_1").promotedObject)
      .toEqual({ pixel_id: "px_1", custom_event_type: "COMPLETE_REGISTRATION" });
    expect(resolveOptimization(websitePlan("SUBSCRIBE"), "px_1").promotedObject)
      .toEqual({ pixel_id: "px_1", custom_event_type: "SUBSCRIBE" });
  });

  it("still defaults to LEAD when nothing was chosen", () => {
    expect(resolveOptimization(websitePlan(undefined), "px_1").promotedObject.custom_event_type).toBe("LEAD");
  });

  it("coerces an event that is illegal for LEADS rather than letting Meta reject the push", () => {
    expect(resolveOptimization(websitePlan("PURCHASE"), "px_1").promotedObject.custom_event_type).toBe("LEAD");
  });

  it("keeps the optimization goal and destination unchanged", () => {
    const res = resolveOptimization(websitePlan("COMPLETE_REGISTRATION"), "px_1");
    expect(res.optimizationGoal).toBe("OFFSITE_CONVERSIONS");
    expect(res.destinationType).toBe("WEBSITE");
  });
});

describe("optimizing on the pixel's OWN event name", () => {
  // ⚠️ META MATCHES EXACTLY. A pixel whose buttons fire "Lead | Try Free" never
  // satisfies a standard LEAD target, so the campaign optimised against an event
  // that had never once fired and Meta bid blind at a $119 CPM.
  const WEBSITE_LEADS = { objective: "LEADS", optimization_event: "LEAD", lead_conversion_location: "WEBSITE" };

  it("ships the standard enum when nothing was picked", () => {
    expect(resolveOptimization(WEBSITE_LEADS, "px_1", "page_1").promotedObject)
      .toEqual({ pixel_id: "px_1", custom_event_type: "LEAD" });
  });

  it("ships OTHER + the exact string once the owner picks their event", () => {
    const out = resolveOptimization(
      { ...WEBSITE_LEADS, optimization_custom_event: "Lead | Try Free" }, "px_1", "page_1");
    expect(out.promotedObject).toEqual({
      pixel_id: "px_1", custom_event_type: "OTHER", custom_event_str: "Lead | Try Free",
    });
  });

  it("ignores a blank pick rather than sending an empty name", () => {
    expect(resolveOptimization({ ...WEBSITE_LEADS, optimization_custom_event: "   " }, "px_1", "page_1").promotedObject)
      .toEqual({ pixel_id: "px_1", custom_event_type: "LEAD" });
  });
});

describe("the menu and push read one list", () => {
  // ⚠️ THE SIXTH LAYER. The value survived legalOptions, the LLM schema,
  // buildLeadsPlan, both edit transforms and push — then died at the dropdown,
  // which kept its own copy offering Leads a single option. Every objective's
  // menu now comes from here, so it cannot drift from what push validates.
  it("offers Leads all three events push accepts", () => {
    expect(optimizationEventOptions("OUTCOME_LEADS"))
      .toEqual(["SUBSCRIBE", "COMPLETE_REGISTRATION", "LEAD"]);
  });

  it("never offers Sales an event validSalesEvent would discard", () => {
    // "Link click" was on the menu and silently became PURCHASE at push.
    expect(optimizationEventOptions("OUTCOME_SALES")).not.toContain("LINK_CLICK");
    for (const e of optimizationEventOptions("OUTCOME_SALES")) {
      expect(resolveOptimization({ objective: "SALES", optimization_event: e }, "px").promotedObject.custom_event_type).toBe(e);
    }
  });

  it("gives every upper-funnel objective its second option", () => {
    expect(optimizationEventOptions("OUTCOME_TRAFFIC")).toContain("LANDING_PAGE_VIEWS");
    expect(optimizationEventOptions("OUTCOME_AWARENESS")).toContain("THRUPLAY");
    expect(optimizationEventOptions("OUTCOME_ENGAGEMENT")).toContain("THRUPLAY");
  });

  it("takes either objective spelling", () => {
    expect(optimizationEventOptions("LEADS")).toEqual(optimizationEventOptions("OUTCOME_LEADS"));
  });
});

describe("legalOptimizationEvent", () => {
  it("keeps a deliberate choice that is legal here", () => {
    expect(legalOptimizationEvent("OUTCOME_LEADS", "COMPLETE_REGISTRATION")).toBe("COMPLETE_REGISTRATION");
  });

  // Flip a Sales plan to Leads and optimization_event may still read PURCHASE.
  it("drops a stale event carried over from another objective", () => {
    expect(legalOptimizationEvent("OUTCOME_LEADS", "PURCHASE")).toBe("LEAD");
  });

  it("falls back to what Meta can always deliver, not the top of the list", () => {
    // SUBSCRIBE leads the Leads list by signal quality, but a new pixel has none.
    expect(legalOptimizationEvent("OUTCOME_LEADS", null)).toBe("LEAD");
    expect(legalOptimizationEvent("OUTCOME_SALES", undefined)).toBe("PURCHASE");
  });
});
