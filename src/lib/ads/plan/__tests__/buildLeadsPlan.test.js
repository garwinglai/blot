import { describe, it, expect } from "vitest";
import { buildLeadsPlan } from "../buildLeadsPlan";

const BASE_INPUT = {
  brand_name: "Acme Legal",
  product_focus: {
    product_id: "service-consultation",
    name: "Free Consultation",
    price_cents: 15000,   // Lead value: $150 expected
    margin_percent: 70,
  },
  geo: { type: "nationwide", countries: ["US"] },
  budget: { period: "daily", daily_budget_cents: 20000 },  // $200/day
  schedule: { start_date: "2026-04-25", end_date: "2026-05-09", duration_days: 14 },
  customer_list_audiences: null,
  cohort: null,
};

describe("buildLeadsPlan", () => {
  describe("INSTANT_FORM variant", () => {
    it("builds an instant-form leads plan", () => {
      const out = buildLeadsPlan({
        ...BASE_INPUT,
        conversion_location: "INSTANT_FORM",
        page_id: "1234567890",
      });
      expect(out.campaign.objective).toBe("OUTCOME_LEADS");
      expect(out.campaign.expected_advantage_state).toBe("ADVANTAGE_PLUS_LEADS");
      expect(out.campaign.promoted_object.page_id).toBe("1234567890");
      expect(out.campaign.promoted_object.pixel_id).toBeNull();

      expect(out.ad_sets).toHaveLength(1);
      expect(out.ad_sets[0].optimization_goal).toBe("LEAD_GENERATION");
      expect(out.ad_sets[0].optimization_event).toBe("LEAD");
    });

    it("builds (does NOT throw) when page_id missing, flagging the pending requirement", () => {
      // A missing page is confirmed at review + enforced by the pre-launch gate,
      // not a build-time error — so the leads plan uses the adaptive path instead
      // of throwing and silently falling back to legacy.
      const out = buildLeadsPlan({
        ...BASE_INPUT,
        conversion_location: "INSTANT_FORM",
        page_id: null,
      });
      expect(out.campaign.objective).toBe("OUTCOME_LEADS");
      expect(out.campaign.promoted_object.page_id).toBeNull();
      const entry = out.audit.entries.find((e) => e.key === "lead_conversion_location");
      expect(entry.output.pending_requirement).toBe("facebook_page");
    });
  });

  describe("WEBSITE variant", () => {
    it("builds a website-lead plan with pixel Lead event", () => {
      const out = buildLeadsPlan({
        ...BASE_INPUT,
        conversion_location: "WEBSITE",
        pixel_id: "123456789",
      });
      expect(out.campaign.promoted_object.pixel_id).toBe("123456789");
      expect(out.campaign.promoted_object.custom_event_type).toBe("LEAD");
      expect(out.campaign.promoted_object.page_id).toBeNull();
      expect(out.ad_sets[0].optimization_goal).toBe("OFFSITE_CONVERSIONS");
    });

    it("builds (does NOT throw) when pixel_id missing, flagging the pending requirement", () => {
      const out = buildLeadsPlan({
        ...BASE_INPUT,
        conversion_location: "WEBSITE",
        pixel_id: null,
      });
      expect(out.campaign.promoted_object.custom_event_type).toBe("LEAD");
      expect(out.campaign.promoted_object.pixel_id).toBeNull();
      const entry = out.audit.entries.find((e) => e.key === "lead_conversion_location");
      expect(entry.output.pending_requirement).toBe("pixel");
    });
  });

  describe("Quality Lead optimization", () => {
    it("uses QUALITY_LEAD optimization when has_crm_quality_signal = true", () => {
      const out = buildLeadsPlan({
        ...BASE_INPUT,
        conversion_location: "WEBSITE",
        pixel_id: "123456789",
        has_crm_quality_signal: true,
      });
      expect(out.ad_sets[0].optimization_goal).toBe("QUALITY_LEAD");
    });
  });

  describe("unsupported conversion locations", () => {
    it("throws for MESSAGING (deferred scope)", () => {
      expect(() => buildLeadsPlan({
        ...BASE_INPUT,
        conversion_location: "MESSAGING",
      })).toThrow(/Unsupported conversion_location/);
    });
  });

  describe("advantage_audience defaults", () => {
    it("prospecting ad set has advantage_audience = 1", () => {
      const out = buildLeadsPlan({
        ...BASE_INPUT,
        conversion_location: "INSTANT_FORM",
        page_id: "1",
      });
      expect(out.ad_sets[0].targeting.targeting_automation.advantage_audience).toBe(1);
    });
  });

  describe("aov_provenance", () => {
    // Per-plan AOV override is Sales-only — past Meta Sales campaigns produce
    // purchase action_values, but Leads campaigns don't. Leads plans should
    // always carry product_price provenance regardless of any override.
    it("provenance is always product_price (no override path for Leads)", () => {
      const out = buildLeadsPlan({
        ...BASE_INPUT,
        conversion_location: "INSTANT_FORM",
        page_id: "1",
      });
      expect(out.economics.aov_provenance).toEqual({ source: "product_price" });
    });
  });
});

// Signup-led businesses need a terminal event that names what the person
// actually did. Before this, every Leads plan was hardcoded to LEAD.
describe("buildLeadsPlan — conversion event", () => {
  const website = (conversion_event) => buildLeadsPlan({
    ...BASE_INPUT,
    conversion_location: "WEBSITE",
    pixel_id: "px_1",
    conversion_event,
  });

  it("honors CompleteRegistration on the ad set and the promoted object", () => {
    const out = website("COMPLETE_REGISTRATION");
    expect(out.ad_sets[0].optimization_event).toBe("COMPLETE_REGISTRATION");
    expect(out.campaign.promoted_object.custom_event_type).toBe("COMPLETE_REGISTRATION");
  });

  it("honors Subscribe", () => {
    expect(website("SUBSCRIBE").ad_sets[0].optimization_event).toBe("SUBSCRIBE");
  });

  it("defaults to LEAD when nothing is passed (unchanged behaviour)", () => {
    expect(website(undefined).ad_sets[0].optimization_event).toBe("LEAD");
  });

  it("coerces an event that is illegal for Leads rather than building a plan Meta will reject", () => {
    expect(website("PURCHASE").ad_sets[0].optimization_event).toBe("LEAD");
  });

  it("keeps instant forms on LEAD — they have no pixel event to choose", () => {
    const out = buildLeadsPlan({
      ...BASE_INPUT,
      conversion_location: "INSTANT_FORM",
      page_id: "1234567890",
      conversion_event: "COMPLETE_REGISTRATION",
    });
    expect(out.ad_sets[0].optimization_event).toBe("LEAD");
    expect(out.campaign.promoted_object.custom_event_type).toBeNull();
  });
});
