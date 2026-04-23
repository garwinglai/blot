import { describe, it, expect } from "vitest";
import { buildAppPlan } from "../buildAppPlan";

const BASE_INPUT = {
  brand_name: "Acme Apps",
  app: {
    application_id: "1234567890",
    object_store_url: "https://apps.apple.com/us/app/acme/id123",
    name: "Acme Habit Tracker",
  },
  geo: { type: "nationwide", countries: ["US"] },
  budget: { period: "daily", daily_budget_cents: 10000 },
  schedule: { start_date: "2026-04-25", end_date: "2026-05-09", duration_days: 14 },
  target_cpi_cents: 500,   // $5 CPI
  platform: "iOS",
};

describe("buildAppPlan", () => {
  describe("INSTALL stage", () => {
    it("builds a single-ad-set install campaign", () => {
      const out = buildAppPlan({
        ...BASE_INPUT,
        optimization_stage: "INSTALL",
      });
      expect(out.campaign.objective).toBe("OUTCOME_APP_PROMOTION");
      expect(out.campaign.expected_advantage_state).toBe("ADVANTAGE_PLUS_APP");
      expect(out.campaign.promoted_object.application_id).toBe("1234567890");

      expect(out.ad_sets).toHaveLength(1);
      expect(out.ad_sets[0].optimization_goal).toBe("APP_INSTALLS");
      expect(out.ad_sets[0].optimization_event).toBe("INSTALL");
    });

    it("ad_set_count audit always shows single ad set", () => {
      const out = buildAppPlan({ ...BASE_INPUT, optimization_stage: "INSTALL" });
      const adSetAudit = out.audit.entries.find((e) => e.key === "ad_set_count");
      expect(adSetAudit.output.count).toBe(1);
      expect(adSetAudit.reason_code).toBe("app_campaigns_single_ad_set");
    });
  });

  describe("APP_EVENT stage (graduated)", () => {
    it("builds an event-optimized campaign when app_event provided", () => {
      const out = buildAppPlan({
        ...BASE_INPUT,
        optimization_stage: "APP_EVENT",
        app_event: "fb_mobile_purchase",
      });
      expect(out.ad_sets[0].optimization_goal).toBe("OFFSITE_CONVERSIONS");
      expect(out.ad_sets[0].optimization_event).toBe("fb_mobile_purchase");
      expect(out.campaign.promoted_object.custom_event_type).toBe("fb_mobile_purchase");
    });

    it("throws when app_event missing at APP_EVENT stage", () => {
      expect(() => buildAppPlan({
        ...BASE_INPUT,
        optimization_stage: "APP_EVENT",
        app_event: null,
      })).toThrow(/APP_EVENT optimization stage requires app_event/);
    });
  });

  describe("iOS-specific audit messaging", () => {
    it("iOS mentions SKAN attenuation in ads-per-ad-set reasoning", () => {
      const out = buildAppPlan({ ...BASE_INPUT, platform: "iOS", optimization_stage: "INSTALL" });
      const audit = out.audit.entries.find((e) => e.key === "ads_per_ad_set");
      expect(audit.reason_code).toBe("ios_skan_attenuated");
      expect(audit.explanation.toLowerCase()).toContain("skan");
    });

    it("Android uses the standard budget tier message", () => {
      const out = buildAppPlan({ ...BASE_INPUT, platform: "ANDROID", optimization_stage: "INSTALL" });
      const audit = out.audit.entries.find((e) => e.key === "ads_per_ad_set");
      expect(audit.reason_code).toBe("standard_budget_tier");
    });
  });

  describe("validation", () => {
    it("throws without application_id", () => {
      expect(() => buildAppPlan({
        ...BASE_INPUT,
        app: { application_id: null, name: "X" },
        optimization_stage: "INSTALL",
      })).toThrow(/application_id/);
    });

    it("throws without target_cpi_cents", () => {
      expect(() => buildAppPlan({
        ...BASE_INPUT,
        target_cpi_cents: 0,
        optimization_stage: "INSTALL",
      })).toThrow(/target_cpi_cents/);
    });
  });
});
