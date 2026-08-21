import { describe, it, expect } from "vitest";
import {
  resultForRow,
  resultLabel,
  actionValue,
  primaryTierKey,
  tierValue,
  tierUnit,
  FUNNEL_ORDER,
} from "../adResults";

// The real payload from campaign 120249882053350214 on 2026-08-20, which the
// old code turned into "14 leads" at $2.05 each — 97% better than benchmark on
// a campaign that converted nobody.
const LIVE_ACTIONS = [
  { action_type: "link_click", value: "8" },
  { action_type: "landing_page_view", value: "3" },
  { action_type: "omni_landing_page_view", value: "3" },
  { action_type: "post_engagement", value: "9" },
  { action_type: "post_interaction_gross", value: "1" },
  { action_type: "page_engagement", value: "9" },
  { action_type: "post_interaction_net", value: "1" },
  { action_type: "post", value: "1" },
];

describe("the inflated-results regression", () => {
  it("reports 0 leads for a leads campaign that produced none", () => {
    const r = resultForRow(LIVE_ACTIONS, "OUTCOME_LEADS");
    expect(r.count).toBe(0);
    expect(r.label).toBe("Leads");
  });
  it("never lets clicks and views add up into a conversion count", () => {
    // 8 + 3 + 3 = 14 was the old answer.
    expect(resultForRow(LIVE_ACTIONS, "OUTCOME_LEADS").count).not.toBe(14);
    expect(resultForRow(LIVE_ACTIONS, "OUTCOME_SALES").count).toBe(0);
  });
  it("counts link clicks once for a traffic campaign, not clicks + both view aliases", () => {
    const r = resultForRow(LIVE_ACTIONS, "OUTCOME_TRAFFIC");
    expect(r.count).toBe(8);
    expect(r.label).toBe("Link clicks");
  });
});

describe("alias handling", () => {
  it("takes the first alias present and never sums across them", () => {
    const actions = [
      { action_type: "lead", value: "5" },
      { action_type: "onsite_conversion.lead_grouped", value: "5" },
      { action_type: "offsite_conversion.fb_pixel_lead", value: "5" },
    ];
    expect(resultForRow(actions, "OUTCOME_LEADS").count).toBe(5);
  });
  it("matches action_type exactly, so omni_ aliases never stand in", () => {
    expect(actionValue([{ action_type: "omni_landing_page_view", value: "3" }], "landing_page_view")).toBe(0);
  });
  it("falls to the next tier within a family (registrations for a leads campaign)", () => {
    const r = resultForRow([{ action_type: "complete_registration", value: "4" }], "OUTCOME_LEADS");
    expect(r.count).toBe(4);
    expect(r.label).toBe("Registrations");
  });
});

describe("labels track the objective even with no data", () => {
  it("names the result before any has arrived", () => {
    expect(resultLabel("OUTCOME_LEADS")).toBe("Leads");
    expect(resultLabel("OUTCOME_SALES")).toBe("Purchases");
    expect(resultLabel("OUTCOME_TRAFFIC")).toBe("Link clicks");
  });
  it("reports no conversion result for awareness rather than borrowing one", () => {
    const r = resultForRow(LIVE_ACTIONS, "OUTCOME_AWARENESS");
    expect(r.count).toBe(0);
    expect(r.label).toBe("Results");
  });
  it("survives a missing or malformed actions array", () => {
    expect(resultForRow(undefined, "OUTCOME_LEADS").count).toBe(0);
    expect(resultForRow(null, "OUTCOME_SALES").count).toBe(0);
  });
});

describe("the full-spectrum columns the analyst gets", () => {
  it("names the objective's own metric even when nothing converted", () => {
    expect(primaryTierKey("OUTCOME_LEADS")).toBe("leads");
    expect(tierValue(LIVE_ACTIONS, "leads")).toBe(0);
  });
  it("carries the supporting funnel alongside it, each counted once", () => {
    expect(tierValue(LIVE_ACTIONS, "linkClicks")).toBe(8);
    expect(tierValue(LIVE_ACTIONS, "landingViews")).toBe(3); // not 6 — omni_ is the same 3
  });
  it("refuses to pin a metric when the objective is unknown", () => {
    // Guessing "Purchases" onto a lead-gen campaign is the mislabel this exists to stop.
    expect(primaryTierKey(null)).toBe(null);
    expect(primaryTierKey(undefined)).toBe(null);
  });
  it("uses a singular for per-unit labels", () => {
    expect(tierUnit("leads")).toBe("lead");
    expect(tierUnit("landingViews")).toBe("landing view");
  });
  it("orders the funnel clicks -> views -> outcomes", () => {
    expect(FUNNEL_ORDER.indexOf("linkClicks")).toBeLessThan(FUNNEL_ORDER.indexOf("landingViews"));
    expect(FUNNEL_ORDER.indexOf("landingViews")).toBeLessThan(FUNNEL_ORDER.indexOf("leads"));
  });
});
