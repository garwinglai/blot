import { describe, it, expect } from "vitest";
import { checkLeadForm } from "../checkLeadForm";

describe("checkLeadForm", () => {
  it("is soft (dropped) for non-leads plans", () => {
    const g = checkLeadForm({ planData: { objective: "OUTCOME_SALES" } });
    expect(g.severity).toBe("soft");
    expect(g.ok).toBe(true);
  });

  it("is soft for a WEBSITE leads plan (no in-ad form needed)", () => {
    const g = checkLeadForm({ planData: { objective: "OUTCOME_LEADS", lead_conversion_location: "WEBSITE" } });
    expect(g.severity).toBe("soft");
  });

  it("hard-blocks an Instant Form leads plan with no form yet", () => {
    const g = checkLeadForm({ planData: { objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM" } });
    expect(g.severity).toBe("hard");
    expect(g.ok).toBe(false);
    expect(g.cta?.label).toMatch(/go to form/i);
    expect(g.meta?.needs_completion).toBe(true);
    expect(g.meta?.go_to).toBe("creative");
  });

  it("passes once the form spec has a privacy policy (form is created at push)", () => {
    const g = checkLeadForm({
      planData: {
        objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM",
        lead_form_spec: { name: "Waitlist", privacyPolicyUrl: "https://example.com/privacy" },
      },
    });
    expect(g.severity).toBe("hard");
    expect(g.ok).toBe(true);
    expect(g.meta?.spec_ready).toBe(true);
  });

  it("still blocks an Instant Form plan whose spec has no privacy policy yet", () => {
    const g = checkLeadForm({
      planData: {
        objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM",
        lead_form_spec: { name: "Draft", standardFields: ["full_name", "email"] },
      },
    });
    expect(g.ok).toBe(false);
    expect(g.meta?.needs_completion).toBe(true);
  });

  it("blocks bare LEADS (defaults to Instant Form) until a form exists", () => {
    const g = checkLeadForm({ planData: { objective: "LEADS" } });
    expect(g.ok).toBe(false);
    expect(g.severity).toBe("hard");
  });

  // Per-ad-set (mixed destinations): the form ad sets ride on the campaign
  // default spec being complete (form is created at push).
  it("passes a mixed plan when the campaign form spec is complete and the website ad set doesn't need one", () => {
    const g = checkLeadForm({
      planData: {
        objective: "OUTCOME_LEADS",
        lead_form_spec: { name: "Waitlist", privacyPolicyUrl: "https://example.com/privacy" },
        ad_sets: [
          { conversion_location: "INSTANT_FORM" },
          { conversion_location: "WEBSITE", landing_url: "https://x.com/lp" },
        ],
      },
    });
    expect(g.ok).toBe(true);
  });

  it("blocks a mixed plan when the form spec is unfinished", () => {
    const g = checkLeadForm({
      planData: {
        objective: "OUTCOME_LEADS",
        ad_sets: [
          { conversion_location: "INSTANT_FORM" },
          { conversion_location: "WEBSITE" },
        ],
      },
    });
    expect(g.ok).toBe(false);
    expect(g.meta?.needs_completion).toBe(true);
  });

  // ── Per-ad completeness (creatives passed) ──
  const withPrivacy = { name: "F", privacyPolicyUrl: "https://example.com/privacy" };
  const noPrivacy = { name: "F", standardFields: ["full_name", "email"] };

  it("reports which ads are missing a privacy policy (per-ad forms)", () => {
    const g = checkLeadForm({
      planData: { objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM" },
      creatives: [
        { ad_index: 0, lead_form_spec: withPrivacy },
        { ad_index: 1, lead_form_spec: noPrivacy },
        { ad_index: 2 }, // no own spec, no plan default → missing
      ],
    });
    expect(g.ok).toBe(false);
    expect(g.meta.missing_count).toBe(2);
    expect(g.meta.missing_ads).toEqual(["Ad 2", "Ad 3"]);
    expect(g.detail).toMatch(/2 of 3/);
    expect(g.detail).toMatch(/Ad 2 and Ad 3/);
  });

  it("passes when every ad's form has a privacy policy", () => {
    const g = checkLeadForm({
      planData: { objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM" },
      creatives: [
        { ad_index: 0, lead_form_spec: withPrivacy },
        { ad_index: 1, lead_form_spec: { ...withPrivacy, headline: "Hi" } },
      ],
    });
    expect(g.ok).toBe(true);
    expect(g.meta.forms_total).toBe(2);
  });

  it("covers ads with no own spec via a complete campaign default", () => {
    const g = checkLeadForm({
      planData: { objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM", lead_form_spec: withPrivacy },
      creatives: [{ ad_index: 0 }, { ad_index: 1 }],
    });
    expect(g.ok).toBe(true);
  });

  it("is not required when every ad set is a website ad set", () => {
    const g = checkLeadForm({
      planData: { objective: "OUTCOME_LEADS", ad_sets: [{ conversion_location: "WEBSITE" }] },
    });
    expect(g.severity).toBe("soft");
    expect(g.ok).toBe(true);
  });
});
