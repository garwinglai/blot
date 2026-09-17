import { describe, it, expect } from "vitest";
import { resolveOptimization, resolveAdSetOptimization } from "../push";
import { resolveAdSetEvent } from "@/lib/ads/plan/resolveOptimization";

// Strip the field resolveAdSetOptimization ADDS (leadFormId) so we
// can assert exact parity with the plan-level resolveOptimization on the shared
// keys. destinationType is compared as-is (undefined on SALES/upper-funnel).
function core({ optimizationGoal, billingEvent, promotedObject, destinationType }) {
  return { optimizationGoal, billingEvent, promotedObject, destinationType };
}

// INVARIANT: an ad set that overrides nothing must resolve identically to the
// plan-level resolver — this is what keeps a single consolidated ad set (the
// default) byte-identical to today.
describe("resolveAdSetOptimization — parity with resolveOptimization (no ad-set override)", () => {
  const cases = [
    { name: "SALES/PURCHASE", plan: { objective: "SALES", optimization_event: "PURCHASE" }, pixelId: "px1", pageId: "pg1" },
    { name: "SALES/ATC", plan: { objective: "SALES", optimization_event: "ADD_TO_CART" }, pixelId: "px1", pageId: "pg1" },
    { name: "LEADS INSTANT_FORM", plan: { objective: "LEADS", lead_conversion_location: "INSTANT_FORM", lead_form_id: "f1" }, pixelId: null, pageId: "pg1" },
    { name: "LEADS WEBSITE", plan: { objective: "LEADS", lead_conversion_location: "WEBSITE" }, pixelId: "px1", pageId: "pg1" },
    { name: "bare LEADS", plan: { objective: "LEADS", lead_form_id: "f1" }, pixelId: null, pageId: "pg1" },
    { name: "TRAFFIC/LPV", plan: { objective: "TRAFFIC", optimization_event: "LANDING_PAGE_VIEWS" }, pixelId: null, pageId: null },
    { name: "AWARENESS", plan: { objective: "AWARENESS" }, pixelId: null, pageId: null },
  ];

  for (const c of cases) {
    it(`matches for ${c.name}`, () => {
      const planLevel = resolveOptimization(c.plan, c.pixelId, c.pageId);
      const adSetLevel = resolveAdSetOptimization(c.plan, {}, { pixelId: c.pixelId, pageId: c.pageId });
      expect(core(adSetLevel)).toEqual(core(planLevel));
    });
  }

  it("returns the plan-pinned form id for a lone INSTANT_FORM ad set", () => {
    const plan = { objective: "LEADS", lead_conversion_location: "INSTANT_FORM", lead_form_id: "plan_form" };
    expect(resolveAdSetOptimization(plan, {}, { pageId: "pg1" }).leadFormId).toBe("plan_form");
  });
});

// The whole point: two ad sets in ONE Leads plan resolving to different Meta
// destinations.
describe("resolveAdSetOptimization — mixed destinations in one plan", () => {
  const plan = { objective: "LEADS", lead_conversion_location: "INSTANT_FORM", lead_form_id: "plan_form" };
  const formSet = { name: "Form set", conversion_location: "INSTANT_FORM", lead_form_id: "as_form" };
  const siteSet = { name: "Website set", conversion_location: "WEBSITE", landing_url: "https://x.com/lp" };

  it("the form ad set optimizes ON_AD with its own form", () => {
    const r = resolveAdSetOptimization(plan, formSet, { pixelId: "px1", pageId: "pg1" });
    expect(r.optimizationGoal).toBe("LEAD_GENERATION");
    expect(r.destinationType).toBe("ON_AD");
    expect(r.promotedObject).toEqual({ page_id: "pg1" });
    expect(r.leadFormId).toBe("as_form");
  });

  it("the website ad set optimizes for the pixel LEAD event", () => {
    const r = resolveAdSetOptimization(plan, siteSet, { pixelId: "px1", pageId: "pg1" });
    expect(r.optimizationGoal).toBe("OFFSITE_CONVERSIONS");
    expect(r.destinationType).toBe("WEBSITE");
    expect(r.promotedObject).toEqual({ pixel_id: "px1", custom_event_type: "LEAD" });
    expect(r.leadFormId).toBeNull();
  });

  it("a website ad set without a pixel fails with an ad-set-scoped message", () => {
    expect(() => resolveAdSetOptimization(plan, siteSet, { pixelId: null, pageId: "pg1" }))
      .toThrow(/Website set.*pixel|pixel.*Instant Form/i);
  });

  it("a form ad set with no form (own or plan) fails, naming the ad set", () => {
    const orphan = { objective: "LEADS" };
    expect(() => resolveAdSetOptimization(orphan, { name: "Form set", conversion_location: "INSTANT_FORM" }, { pageId: "pg1" }))
      .toThrow(/Form set.*form/i);
  });

  it("honors a per-ad-set SALES conversion event over the plan event", () => {
    const salesPlan = { objective: "SALES", optimization_event: "PURCHASE" };
    const r = resolveAdSetOptimization(salesPlan, { optimization_event: "ADD_TO_CART" }, { pixelId: "px1" });
    expect(r.promotedObject).toEqual({ pixel_id: "px1", custom_event_type: "ADD_TO_CART" });
  });

  // Regression: a SALES ad set carrying a stale LEAD event (written by the ad-set
  // destination editor before it was objective-aware) must NOT push LEAD — Meta
  // rejects it ("conversion event isn't available with the objective"). It falls
  // back to the plan's valid sales event.
  it("coerces a stale non-sales event (LEAD) to the plan's sales event", () => {
    const salesPlan = { objective: "SALES", optimization_event: "PURCHASE" };
    const r = resolveAdSetOptimization(salesPlan, { optimization_event: "LEAD" }, { pixelId: "px1" });
    expect(r.promotedObject).toEqual({ pixel_id: "px1", custom_event_type: "PURCHASE" });
  });

  it("falls back to PURCHASE when both ad-set and plan events are non-sales", () => {
    const salesPlan = { objective: "SALES", optimization_event: "LEAD" };
    const r = resolveAdSetOptimization(salesPlan, { optimization_event: "LEAD" }, { pixelId: "px1" });
    expect(r.promotedObject).toEqual({ pixel_id: "px1", custom_event_type: "PURCHASE" });
  });
});

describe("the picked event survives to the ad set", () => {
  // ⚠️ THIS IS THE LAYER A PICK DIES AT. push.js reads the AD SET resolver, and
  // a value that only reaches the plan-level one is discarded at the last step —
  // the same way a hardcoded custom_event_type once threw away every objective
  // upstream had chosen.
  const WEBSITE_LEADS = {
    objective: "LEADS", optimization_event: "LEAD", lead_conversion_location: "WEBSITE",
    optimization_custom_event: "Lead | Try Free",
  };

  it("carries the plan's pick onto the ad set", () => {
    const out = resolveAdSetOptimization(WEBSITE_LEADS, {}, { pixelId: "px_1", pageId: "page_1" });
    expect(out.promotedObject).toEqual({
      pixel_id: "px_1", custom_event_type: "OTHER", custom_event_str: "Lead | Try Free",
    });
  });

  it("lets an ad set name its own event over the plan's", () => {
    const out = resolveAdSetOptimization(
      WEBSITE_LEADS, { optimization_custom_event: "Lead | Start Challenge" },
      { pixelId: "px_1", pageId: "page_1" });
    expect(out.promotedObject.custom_event_str).toBe("Lead | Start Challenge");
  });
});

/**
 * The ad set's name reads resolveAdSetEvent, push reads resolveAdSetOptimization. If
 * they disagree, Ads Manager shows an ad set named for an event it does not optimize on.
 */
describe("resolveAdSetEvent — the event in the name is the event push sends", () => {
  const pixel = { pixelId: "px1", pageId: "pg1" };
  const pushedEvent = (plan, adSet) => {
    const r = resolveAdSetOptimization(plan, adSet, pixel);
    return r.promotedObject?.custom_event_type || null;
  };

  const conversions = [
    { name: "SALES ad set event", plan: { objective: "SALES", optimization_event: "PURCHASE" }, adSet: { optimization_event: "ADD_TO_CART" } },
    { name: "SALES stale LEAD", plan: { objective: "SALES", optimization_event: "LEAD" }, adSet: {} },
    { name: "LEADS website signup", plan: { objective: "LEADS" }, adSet: { conversion_location: "WEBSITE", optimization_event: "COMPLETE_REGISTRATION" } },
    { name: "LEADS website stale PURCHASE", plan: { objective: "LEADS" }, adSet: { conversion_location: "WEBSITE", optimization_event: "PURCHASE" } },
    { name: "owner picked a standard event by its pixel name", plan: { objective: "LEADS" }, adSet: { conversion_location: "WEBSITE", optimization_custom_event: "CompleteRegistration" } },
  ];
  for (const c of conversions) {
    it(`agrees for ${c.name}`, () => {
      expect(resolveAdSetEvent(c.plan, c.adSet).event).toBe(pushedEvent(c.plan, c.adSet));
    });
  }

  it("carries the owner's own pixel event by name", () => {
    const plan = { objective: "SALES" };
    const adSet = { optimization_custom_event: "Lead | Try Free" };
    expect(resolveAdSetEvent(plan, adSet)).toEqual({ event: "OTHER", customEvent: "Lead | Try Free" });
    expect(resolveAdSetOptimization(plan, adSet, pixel).promotedObject.custom_event_str).toBe("Lead | Try Free");
  });

  it("names an Instant Form ad set for the lead it collects", () => {
    const adSet = { conversion_location: "INSTANT_FORM", lead_form_id: "f1" };
    expect(resolveAdSetOptimization({ objective: "LEADS" }, adSet, pixel).optimizationGoal).toBe("LEAD_GENERATION");
    expect(resolveAdSetEvent({ objective: "LEADS" }, adSet).event).toBe("LEAD");
  });

  it("names an upper-funnel ad set for the goal push resolves, falling back the same way", () => {
    const goalOf = { LINK_CLICK: "LINK_CLICKS", LANDING_PAGE_VIEWS: "LANDING_PAGE_VIEWS", REACH: "REACH", POST_ENGAGEMENT: "POST_ENGAGEMENT" };
    for (const [plan, adSet] of [
      [{ objective: "TRAFFIC" }, { optimization_event: "LANDING_PAGE_VIEWS" }],
      [{ objective: "TRAFFIC" }, { optimization_event: "PURCHASE" }],
      [{ objective: "AWARENESS" }, {}],
      [{ objective: "ENGAGEMENT" }, {}],
    ]) {
      const named = resolveAdSetEvent(plan, adSet).event;
      expect(goalOf[named]).toBe(resolveAdSetOptimization(plan, adSet, pixel).optimizationGoal);
    }
  });

  it("names no event while the plan has no objective", () => {
    expect(resolveAdSetEvent({}, {})).toBeNull();
  });
});
