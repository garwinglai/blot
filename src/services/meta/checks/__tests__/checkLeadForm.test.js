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

  it("passes once a form is attached", () => {
    const g = checkLeadForm({
      planData: { objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM", lead_form_id: "f1", lead_form_name: "Waitlist" },
    });
    expect(g.severity).toBe("hard");
    expect(g.ok).toBe(true);
    expect(g.detail).toMatch(/Waitlist/);
  });

  it("blocks bare LEADS (defaults to Instant Form) until a form exists", () => {
    const g = checkLeadForm({ planData: { objective: "LEADS" } });
    expect(g.ok).toBe(false);
    expect(g.severity).toBe("hard");
  });

  // Per-ad-set (mixed destinations): only the Instant Form ad sets need a form.
  it("passes a mixed plan when the form ad set has a form and the website ad set doesn't need one", () => {
    const g = checkLeadForm({
      planData: {
        objective: "OUTCOME_LEADS", lead_form_id: "f1", lead_form_name: "Waitlist",
        ad_sets: [
          { conversion_location: "INSTANT_FORM" },
          { conversion_location: "WEBSITE", landing_url: "https://x.com/lp" },
        ],
      },
    });
    expect(g.ok).toBe(true);
  });

  it("blocks a mixed plan when a form ad set has no form", () => {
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
    expect(g.meta?.missing_count).toBe(1);
  });

  it("is not required when every ad set is a website ad set", () => {
    const g = checkLeadForm({
      planData: { objective: "OUTCOME_LEADS", ad_sets: [{ conversion_location: "WEBSITE" }] },
    });
    expect(g.severity).toBe("soft");
    expect(g.ok).toBe(true);
  });
});
