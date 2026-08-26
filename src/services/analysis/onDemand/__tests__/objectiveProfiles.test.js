import { describe, it, expect } from "vitest";
import { profileForObjective, isTrackedObjective, resolveObjectiveProfile, applyResultEvent } from "../objectiveProfiles";

describe("profileForObjective", () => {
  it("maps ODAX outcome objectives", () => {
    expect(profileForObjective("OUTCOME_SALES").key).toBe("sales");
    expect(profileForObjective("OUTCOME_LEADS").key).toBe("leads");
    expect(profileForObjective("OUTCOME_TRAFFIC").key).toBe("traffic");
    expect(profileForObjective("OUTCOME_ENGAGEMENT").key).toBe("engagement");
    expect(profileForObjective("OUTCOME_AWARENESS").key).toBe("awareness");
    expect(profileForObjective("OUTCOME_APP_PROMOTION").key).toBe("app");
  });

  it("maps legacy objectives", () => {
    expect(profileForObjective("CONVERSIONS").key).toBe("sales");
    expect(profileForObjective("PRODUCT_CATALOG_SALES").key).toBe("sales");
    expect(profileForObjective("LEAD_GENERATION").key).toBe("leads");
    expect(profileForObjective("LINK_CLICKS").key).toBe("traffic");
    expect(profileForObjective("POST_ENGAGEMENT").key).toBe("engagement");
    expect(profileForObjective("BRAND_AWARENESS").key).toBe("awareness");
    expect(profileForObjective("APP_INSTALLS").key).toBe("app");
  });

  it("returns null rather than guessing when the objective is missing or unknown", () => {
    // This test used to assert the opposite ("defaults to sales"). That default is what
    // shipped a purchase verdict on a live LEADS campaign on 2026-08-26: getCampaign lost
    // a throttle race, the objective arrived empty, and a whole ecom funnel was inferred
    // from nothing. A missing objective is always a failed READ — Meta requires one at
    // creation and it is immutable — so null is the only honest answer here, and the
    // recovery belongs to resolveObjectiveProfile below.
    expect(profileForObjective(null)).toBeNull();
    expect(profileForObjective("")).toBeNull();
    expect(profileForObjective("SOMETHING_NEW")).toBeNull();
  });

  it("maps the optimization GOALS that ad-set recovery depends on", () => {
    // Not objectives — these are `optimization_goal` values, the fallback source when the
    // campaign node is unreadable. Without them that recovery silently fails for traffic,
    // awareness, value-optimised and video campaigns.
    expect(profileForObjective("LANDING_PAGE_VIEWS").key).toBe("traffic");
    expect(profileForObjective("IMPRESSIONS").key).toBe("awareness");
    expect(profileForObjective("VALUE").key).toBe("sales");
    expect(profileForObjective("THRUPLAY").key).toBe("engagement");
    expect(profileForObjective("OFFSITE_CONVERSIONS").key).toBe("sales");
    expect(profileForObjective("QUALITY_LEAD").key).toBe("leads");
  });

  it("only sales carries revenue", () => {
    expect(profileForObjective("OUTCOME_SALES").revenue).toBe(true);
    expect(profileForObjective("OUTCOME_LEADS").revenue).toBe(false);
    expect(profileForObjective("OUTCOME_AWARENESS").revenue).toBe(false);
  });
});

describe("isTrackedObjective", () => {
  it("is true for objectives whose result is tracked off-platform", () => {
    expect(isTrackedObjective("OUTCOME_SALES")).toBe(true);
    expect(isTrackedObjective("OUTCOME_LEADS")).toBe(true);
    expect(isTrackedObjective("OUTCOME_APP_PROMOTION")).toBe(true);
  });

  it("is false for on-platform objectives", () => {
    expect(isTrackedObjective("OUTCOME_TRAFFIC")).toBe(false);
    expect(isTrackedObjective("OUTCOME_ENGAGEMENT")).toBe(false);
    expect(isTrackedObjective("OUTCOME_AWARENESS")).toBe(false);
  });
});

describe("resolveObjectiveProfile", () => {
  it("prefers Meta's own campaign objective and says so", () => {
    const r = resolveObjectiveProfile({ objective: "OUTCOME_LEADS" });
    expect(r.profile.key).toBe("leads");
    expect(r.source).toBe("meta_campaign");
  });

  it("recovers from the ad set's conversion event, then its goal, then Blot's plan", () => {
    // The order is deliberate: an event names the family exactly, a bid goal only hints,
    // and the plan is our own record rather than Meta's state.
    expect(resolveObjectiveProfile({ optimization: { event_code: "LEAD" } })).toMatchObject({ source: "adset_event" });
    expect(resolveObjectiveProfile({ optimization: { goal: "Landing page views" } })).toMatchObject({ source: "adset_goal" });
    expect(resolveObjectiveProfile({ planObjective: "LEADS" })).toMatchObject({ source: "blot_plan" });
  });

  it("does not let a weaker source override a readable objective", () => {
    // A traffic-goal ad set inside a sales campaign must not re-label the campaign.
    const r = resolveObjectiveProfile({
      objective: "OUTCOME_SALES",
      optimization: { goal: "Landing page views" },
      planObjective: "LEADS",
    });
    expect(r.profile.key).toBe("sales");
    expect(r.source).toBe("meta_campaign");
  });

  it("reports unknown when every source is empty", () => {
    const r = resolveObjectiveProfile({});
    expect(r.profile).toBeNull();
    expect(r.source).toBe("unknown");
  });
});

describe("applyResultEvent", () => {
  const leads = profileForObjective("OUTCOME_LEADS");

  it("re-points the result at the event the campaign actually optimizes for", () => {
    // The requirement this exists for: Blot can build a leads campaign optimizing for any
    // event, and counting generic `lead` on a Schedule campaign reports zero forever.
    const p = applyResultEvent(leads, { event_code: "SCHEDULE" });
    expect(p.resultStage).toBe("event:schedule");
    expect(p.resultLabel).toBe("Schedule");
    expect(p.costLabel).toBe("Cost per schedule");
    expect(p.resultEvent).toEqual({ code: "SCHEDULE", action: "schedule", label: "Schedule" });
    // The funnel SHAPE is unchanged — only its terminal stage is re-pointed, because how
    // traffic reaches the page doesn't depend on what converts there.
    expect(p.stages.map((st) => st.key)).toEqual(["impressions", "clicks", "landing_page_views", "event:schedule"]);
  });

  it("handles Meta's enum-vs-action spelling mismatch", () => {
    expect(applyResultEvent(profileForObjective("OUTCOME_SALES"), { event_code: "INITIATED_CHECKOUT" }).resultStage)
      .toBe("event:initiate_checkout");
  });

  it("leaves the profile untouched when the event IS the family default", () => {
    expect(applyResultEvent(leads, { event_code: "LEAD" })).toBe(leads);
    const sales = profileForObjective("OUTCOME_SALES");
    expect(applyResultEvent(sales, { event_code: "PURCHASE" })).toBe(sales);
  });

  it("leaves the profile untouched with no event, an unmappable event, or a shallow objective", () => {
    expect(applyResultEvent(leads, null)).toBe(leads);
    expect(applyResultEvent(leads, { event_code: "OTHER" })).toBe(leads);
    const awareness = profileForObjective("OUTCOME_AWARENESS");
    // Awareness is judged on reach and frequency; a promoted object on it is noise.
    expect(applyResultEvent(awareness, { event_code: "LEAD" })).toBe(awareness);
  });
});
