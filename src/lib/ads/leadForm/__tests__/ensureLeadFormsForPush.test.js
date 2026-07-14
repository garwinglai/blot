import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the Meta service layer so no network call happens.
const createLeadForm = vi.fn();
const resolvePageAccessToken = vi.fn();
vi.mock("@/services/meta/leadForms", () => ({ createLeadForm: (...a) => createLeadForm(...a) }));
vi.mock("@/services/meta/pages", () => ({ resolvePageAccessToken: (...a) => resolvePageAccessToken(...a) }));

import { ensureLeadFormsForPush } from "../ensureLeadFormsForPush";

const PLAN_SPEC = { name: "Waitlist", privacyPolicyUrl: "https://x.com/privacy", standardFields: ["full_name", "email"] };

beforeEach(() => {
  createLeadForm.mockReset();
  resolvePageAccessToken.mockReset();
  resolvePageAccessToken.mockResolvedValue("PAGE_TOKEN");
});

describe("ensureLeadFormsForPush", () => {
  it("no-ops for a non-leads plan (no Meta calls)", async () => {
    const r = await ensureLeadFormsForPush({ planData: { objective: "SALES" }, generatedAds: [], accessToken: "t", pageId: "p" });
    expect(r.planFormId).toBeNull();
    expect(createLeadForm).not.toHaveBeenCalled();
  });

  it("no-ops for a website-only leads plan", async () => {
    const r = await ensureLeadFormsForPush({
      planData: { objective: "LEADS", ad_sets: [{ conversion_location: "WEBSITE" }] },
      generatedAds: [], accessToken: "t", pageId: "p",
    });
    expect(r.planFormId).toBeNull();
    expect(createLeadForm).not.toHaveBeenCalled();
  });

  it("creates one form from the campaign default spec and stamps every ad", async () => {
    createLeadForm.mockResolvedValue({ id: "form_1", name: "Waitlist" });
    const ads = [{ metadata: {} }, { metadata: {} }];
    const r = await ensureLeadFormsForPush({
      planData: { objective: "LEADS", lead_conversion_location: "INSTANT_FORM", lead_form_spec: PLAN_SPEC },
      generatedAds: ads, accessToken: "t", pageId: "p", campaignName: "Launch",
    });
    expect(createLeadForm).toHaveBeenCalledTimes(1);
    expect(r.planFormId).toBe("form_1");
    expect(ads[0].metadata.lead_form_id).toBe("form_1");
    expect(ads[1].metadata.lead_form_id).toBe("form_1");
  });

  it("dedupes: ads sharing the plan spec create only one form; a distinct per-ad spec creates another", async () => {
    createLeadForm
      .mockResolvedValueOnce({ id: "form_default", name: "Default" })
      .mockResolvedValueOnce({ id: "form_custom", name: "Custom" });
    const ads = [
      { metadata: {} }, // falls back to plan default
      { metadata: { lead_form_spec: { ...PLAN_SPEC, headline: "VIP" } } }, // distinct
    ];
    const r = await ensureLeadFormsForPush({
      planData: { objective: "LEADS", lead_conversion_location: "INSTANT_FORM", lead_form_spec: PLAN_SPEC },
      generatedAds: ads, accessToken: "t", pageId: "p",
    });
    expect(createLeadForm).toHaveBeenCalledTimes(2);
    expect(ads[0].metadata.lead_form_id).toBe("form_default");
    expect(ads[1].metadata.lead_form_id).toBe("form_custom");
    expect(r.planFormId).toBe("form_default");
  });

  it("returns a friendly error (no throw) when Meta rejects the form", async () => {
    createLeadForm.mockRejectedValue(new Error("(#200) does not have permission"));
    const r = await ensureLeadFormsForPush({
      planData: { objective: "LEADS", lead_conversion_location: "INSTANT_FORM", lead_form_spec: PLAN_SPEC },
      generatedAds: [{ metadata: {} }], accessToken: "t", pageId: "p",
    });
    expect(r.error).toMatch(/permission/i);
    expect(r.rawError).toMatch(/#200/);
    expect(r.planFormId).toBeNull();
  });

  it("errors cleanly when no Page token can be resolved", async () => {
    resolvePageAccessToken.mockResolvedValue(null);
    const r = await ensureLeadFormsForPush({
      planData: { objective: "LEADS", lead_conversion_location: "INSTANT_FORM", lead_form_spec: PLAN_SPEC },
      generatedAds: [{ metadata: {} }], accessToken: "t", pageId: "p",
    });
    expect(r.error).toMatch(/permission|reconnect/i);
    expect(createLeadForm).not.toHaveBeenCalled();
  });
});
