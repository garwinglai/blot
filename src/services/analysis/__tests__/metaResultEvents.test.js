import { describe, it, expect } from "vitest";
import {
  actionAliasesFor,
  actionForEventCode,
  countEventInActions,
  standardEventCounts,
} from "../metaResultEvents";

/**
 * The alias shapes here are copied from a live Meta response for a website lead campaign
 * (campaign 120249882053350214, 2026-08-26), where ONE lead was reported simultaneously as
 * `lead`, `offsite_conversion.fb_pixel_lead` and `onsite_web_lead`. Summing those is how a
 * single conversion becomes three.
 */
const LIVE_LEAD_ACTIONS = [
  { action_type: "link_click", value: "24" },
  { action_type: "landing_page_view", value: "15" },
  { action_type: "onsite_web_lead", value: "1" },
  { action_type: "lead", value: "1" },
  { action_type: "offsite_conversion.fb_pixel_lead", value: "1" },
  { action_type: "view_content", value: "2" },
  { action_type: "offsite_conversion.fb_pixel_view_content", value: "2" },
];

describe("actionForEventCode", () => {
  it("maps Meta's custom_event_type enum to the action name it reports under", () => {
    expect(actionForEventCode("LEAD")).toBe("lead");
    expect(actionForEventCode("PURCHASE")).toBe("purchase");
    expect(actionForEventCode("COMPLETE_REGISTRATION")).toBe("complete_registration");
    expect(actionForEventCode("SCHEDULE")).toBe("schedule");
    expect(actionForEventCode("START_TRIAL")).toBe("start_trial");
    expect(actionForEventCode("SUBMIT_APPLICATION")).toBe("submit_application");
  });

  it("handles the enum-vs-action spelling mismatch", () => {
    // Meta's enum is past tense; the action row is not. Getting this wrong reports zero
    // results forever on a checkout-optimized campaign.
    expect(actionForEventCode("INITIATED_CHECKOUT")).toBe("initiate_checkout");
    expect(actionForEventCode("INITIATE_CHECKOUT")).toBe("initiate_checkout");
  });

  it("returns null for events with no standard action row", () => {
    // OTHER and bare custom conversions cannot be counted from `actions`, and saying so
    // is what lets the caller report "unknown" instead of a confident zero.
    expect(actionForEventCode("OTHER")).toBeNull();
    expect(actionForEventCode(null)).toBeNull();
    expect(actionForEventCode("NOT_A_META_EVENT")).toBeNull();
  });
});

describe("actionAliasesFor", () => {
  it("covers the pixel, onsite and omni spellings of the same event", () => {
    const aliases = actionAliasesFor("lead");
    expect(aliases).toContain("lead");
    expect(aliases).toContain("offsite_conversion.fb_pixel_lead");
    expect(aliases).toContain("onsite_web_lead");
    expect(aliases).toContain("omni_lead");
    // Instant-form leads report ONLY here, so a lead campaign using Meta's native form
    // counts zero without it.
    expect(aliases).toContain("onsite_conversion.lead_grouped");
  });

  it("includes Meta's cross-device purchase aggregate", () => {
    expect(actionAliasesFor("purchase")).toContain("omni_purchase");
  });
});

describe("countEventInActions", () => {
  it("counts a live lead exactly once despite three overlapping aliases", () => {
    expect(countEventInActions(LIVE_LEAD_ACTIONS, "lead")).toBe(1);
  });

  it("distinguishes 'Meta reported zero' from 'Meta reported nothing'", () => {
    // Not pedantry: 0 means the campaign is failing, null means we cannot judge it. They
    // lead to opposite sentences on screen, so only the caller may flatten them.
    expect(countEventInActions([{ action_type: "purchase", value: "0" }], "purchase")).toBe(0);
    expect(countEventInActions(LIVE_LEAD_ACTIONS, "purchase")).toBeNull();
    expect(countEventInActions([], "lead")).toBeNull();
    expect(countEventInActions(null, "lead")).toBeNull();
  });

  it("finds an event reported only under its pixel alias", () => {
    expect(countEventInActions([{ action_type: "offsite_conversion.fb_pixel_schedule", value: "4" }], "schedule")).toBe(4);
  });
});

describe("standardEventCounts", () => {
  it("returns only the events actually present, so absence stays meaningful", () => {
    const counts = standardEventCounts(LIVE_LEAD_ACTIONS);
    expect(counts.lead).toBe(1);
    expect(counts.view_content).toBe(2);
    expect(counts.landing_page_view).toBe(15);
    expect(counts).not.toHaveProperty("purchase");
    expect(counts).not.toHaveProperty("schedule");
  });

  it("returns null when there is nothing to report", () => {
    expect(standardEventCounts([])).toBeNull();
    expect(standardEventCounts(null)).toBeNull();
    expect(standardEventCounts([{ action_type: "post_reaction", value: "3" }])).toBeNull();
  });
});
