import { describe, it, expect } from "vitest";
import { buildObjectiveUpdate } from "../planEditTransforms";
import { resolveOptimization, mergedAdSetEvent } from "../resolveOptimization";

/**
 * ⚠️ TWO REAL PLANS IN THE LIVE DB CARRIED THE DAMAGE:
 *   plan_objective "OUTCOME_TRAFFIC"  (Meta form where Blot form belongs)
 *   campaign_objective "OUTCOME_LEADS" (never updated at all)
 * The screen kept showing Leads, and resolveOptimization matched no branch.
 */
const LEADS_PLAN = {
  objective: "LEADS",
  optimization_event: "LEAD",
  optimization_custom_event: "Lead | Try Free",
  conversion_event_confirmed_at: "2026-08-20T00:00:00Z",
  campaigns: [{ objective: "OUTCOME_LEADS", ad_sets: [{ optimization_event: "LEAD" }] }],
};

describe("changing the objective actually changes it", () => {
  it("writes the plan level in Blot form, which is what resolveOptimization reads", () => {
    const next = buildObjectiveUpdate(LEADS_PLAN, "OUTCOME_SALES");
    expect(next.objective).toBe("SALES");
  });

  it("writes the campaign in Meta form, which is what push and the brief read", () => {
    const next = buildObjectiveUpdate(LEADS_PLAN, "OUTCOME_SALES");
    expect(next.campaigns[0].objective).toBe("OUTCOME_SALES");
  });

  // adSetContainerPartial rebuilds `campaigns` from the ORIGINAL plan, so a
  // stamp written before it is silently reverted — the ad-set rows cleared
  // correctly while the objective on screen never moved.
  it("survives the ad-set clearing that rewrites the same container", () => {
    const next = buildObjectiveUpdate(LEADS_PLAN, "OUTCOME_SALES");
    expect(next.campaigns[0].objective).toBe("OUTCOME_SALES");
    expect(next.campaigns[0].ad_sets[0].optimization_event).toBeNull();
  });

  it("leaves the new objective resolvable end to end", () => {
    const next = buildObjectiveUpdate(LEADS_PLAN, "OUTCOME_SALES");
    const merged = { ...LEADS_PLAN, ...next };
    // Would have fallen through to LINK_CLICKS with promotedObject null before.
    const out = resolveOptimization({ ...merged, optimization_event: "PURCHASE" }, "px_1");
    expect(out.optimizationGoal).toBe("OFFSITE_CONVERSIONS");
    expect(out.promotedObject).toEqual({ pixel_id: "px_1", custom_event_type: "PURCHASE" });
  });

  it("takes Blot form in too", () => {
    expect(buildObjectiveUpdate(LEADS_PLAN, "SALES").objective).toBe("SALES");
    expect(buildObjectiveUpdate(LEADS_PLAN, "SALES").campaigns[0].objective).toBe("OUTCOME_SALES");
  });
});

describe("what the change clears", () => {
  it("clears the event, the custom pick and the confirmation", () => {
    const next = buildObjectiveUpdate(LEADS_PLAN, "OUTCOME_SALES");
    expect(next.optimization_event).toBeNull();
    expect(next.optimization_custom_event).toBeNull();
    expect(next.conversion_event_confirmed_at).toBeNull();
  });

  it("leaves a still-legal event alone", () => {
    const sales = { ...LEADS_PLAN, objective: "SALES", optimization_event: "PURCHASE",
      campaigns: [{ objective: "OUTCOME_SALES", ad_sets: [{ optimization_event: "PURCHASE" }] }] };
    const next = buildObjectiveUpdate(sales, "OUTCOME_SALES");
    expect("optimization_event" in next).toBe(false);
    expect(next.campaigns[0].ad_sets[0].optimization_event).toBe("PURCHASE");
  });
});

/**
 * A structure rebuild runs right after an objective change on the chat path
 * (applyPlanEdit regenerates "structure"). These lock the rule that it cannot
 * refill the conversion event the change deliberately cleared.
 */
describe("mergedAdSetEvent — a rebuild may not pick the conversion event", () => {
  it("keeps a deliberately cleared Leads event cleared, ignoring the rebuilt LEAD", () => {
    // buildCampaignStructure really does return "LEAD" for OUTCOME_LEADS —
    // probed, not assumed. Taking it would refill the unchecked row.
    expect(mergedAdSetEvent("OUTCOME_LEADS", "LEAD", null)).toBe(null);
  });

  it("keeps a deliberately cleared Sales event cleared", () => {
    expect(mergedAdSetEvent("OUTCOME_SALES", "PURCHASE", null)).toBe(null);
  });

  it("keeps the owner's own choice over the rebuilt default", () => {
    expect(mergedAdSetEvent("LEADS", "LEAD", "COMPLETE_REGISTRATION")).toBe("COMPLETE_REGISTRATION");
  });

  /**
   * ⚠️ UPPER-FUNNEL USED TO BE EXEMPT HERE and no longer is. Traffic / Awareness
   * / Engagement have no pixel conversion to get wrong, which is why the rebuilt
   * default looked harmless — but they do have a real choice (link clicks and
   * landing page views buy different traffic), and the exemption re-checked the
   * row the objective change had just cleared, so those objectives never went
   * unchecked the way Sales and Leads did.
   */
  it("lets NO objective take a goal from the rebuild, upper-funnel included", () => {
    expect(mergedAdSetEvent("OUTCOME_TRAFFIC", "LINK_CLICK", null)).toBe(null);
    expect(mergedAdSetEvent("OUTCOME_AWARENESS", "REACH", null)).toBe(null);
    expect(mergedAdSetEvent("OUTCOME_ENGAGEMENT", "POST_ENGAGEMENT", null)).toBe(null);
  });

  it("still keeps a goal the owner picked above the funnel", () => {
    expect(mergedAdSetEvent("OUTCOME_TRAFFIC", "LINK_CLICK", "LANDING_PAGE_VIEWS")).toBe("LANDING_PAGE_VIEWS");
  });

  it("accepts either objective spelling", () => {
    expect(mergedAdSetEvent("SALES", "PURCHASE", null)).toBe(null);
    expect(mergedAdSetEvent("OUTCOME_SALES", "PURCHASE", null)).toBe(null);
  });
});
