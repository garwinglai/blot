/**
 * getPlanAdAccountId / pinPlanAdAccount — the plan-pinned ad account contract.
 * A multi-account user has one integration row per account, so the plan records
 * which account this campaign runs on; push honors the pin and never re-picks.
 */
import { describe, it, expect } from "vitest";
import {
  getPlanAdAccountId, pinPlanAdAccount,
  getPlanLeadDestination, getPlanLeadFormId, pinPlanLeadForm,
} from "../planAccessors";

describe("getPlanAdAccountId", () => {
  it("reads the plan-level ad_account_id", () => {
    expect(getPlanAdAccountId({ ad_account_id: "act_123" })).toBe("act_123");
  });

  it("returns null when unpinned", () => {
    expect(getPlanAdAccountId({})).toBeNull();
    expect(getPlanAdAccountId(null)).toBeNull();
    expect(getPlanAdAccountId({ ad_account_id: null })).toBeNull();
  });
});

describe("pinPlanAdAccount", () => {
  it("stamps ad_account_id without mutating the original", () => {
    const plan = { objective: "OUTCOME_LEADS" };
    const next = pinPlanAdAccount(plan, "act_999");
    expect(next.ad_account_id).toBe("act_999");
    expect(next.objective).toBe("OUTCOME_LEADS");
    expect(plan.ad_account_id).toBeUndefined();
  });

  it("round-trips with getPlanAdAccountId", () => {
    expect(getPlanAdAccountId(pinPlanAdAccount({}, "act_abc"))).toBe("act_abc");
  });

  it("handles a null plan", () => {
    expect(pinPlanAdAccount(null, "act_1")).toEqual({ ad_account_id: "act_1" });
  });
});

describe("getPlanLeadDestination", () => {
  it("reads the explicit plan-level field", () => {
    expect(getPlanLeadDestination({ lead_conversion_location: "WEBSITE" })).toBe("WEBSITE");
    expect(getPlanLeadDestination({ lead_conversion_location: "INSTANT_FORM" })).toBe("INSTANT_FORM");
  });

  it("infers INSTANT_FORM from a LEAD_GENERATION ad set", () => {
    expect(getPlanLeadDestination({ ad_sets: [{ optimization_goal: "LEAD_GENERATION" }] })).toBe("INSTANT_FORM");
  });

  it("infers WEBSITE from a pixel promoted_object", () => {
    expect(getPlanLeadDestination({ ad_sets: [{ optimization_goal: "OFFSITE_CONVERSIONS", promoted_object: { pixel_id: "p" } }] })).toBe("WEBSITE");
  });

  it("reads ad sets across v5 campaigns[] shape", () => {
    expect(getPlanLeadDestination({ campaigns: [{ ad_sets: [{ optimization_goal: "LEAD_GENERATION" }] }] })).toBe("INSTANT_FORM");
  });

  it("defaults to INSTANT_FORM when nothing is known", () => {
    expect(getPlanLeadDestination({})).toBe("INSTANT_FORM");
    expect(getPlanLeadDestination(null)).toBe("INSTANT_FORM");
  });
});

describe("getPlanLeadFormId / pinPlanLeadForm", () => {
  it("returns null until a form is pinned", () => {
    expect(getPlanLeadFormId({})).toBeNull();
    expect(getPlanLeadFormId(null)).toBeNull();
  });

  it("pins id + name without mutating the original", () => {
    const plan = { objective: "OUTCOME_LEADS" };
    const next = pinPlanLeadForm(plan, { id: "form_9", name: "Demo request" });
    expect(next.lead_form_id).toBe("form_9");
    expect(next.lead_form_name).toBe("Demo request");
    expect(plan.lead_form_id).toBeUndefined();
    expect(getPlanLeadFormId(next)).toBe("form_9");
  });
});
