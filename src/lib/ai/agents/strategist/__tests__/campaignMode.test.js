import { describe, it, expect } from "vitest";
import { isLeadGenMode, effectiveLeadValueCents } from "../campaignMode";

describe("isLeadGenMode — infer lead-gen from absence of products", () => {
  it("is lead-gen when the business has no products", () => {
    expect(isLeadGenMode({}, { business: { products: [] } })).toBe(true);
    expect(isLeadGenMode({}, { business: {} })).toBe(true);
  });

  it("is product/sales mode when the business has products", () => {
    expect(isLeadGenMode({}, { business: { products: [{ id: "p1" }] } })).toBe(false);
  });

  it("explicit campaign_mode override wins over inference", () => {
    // product business that wants leads
    expect(isLeadGenMode({ user_inputs: { campaign_mode: "lead_gen" } }, { business: { products: [{ id: "p1" }] } })).toBe(true);
    // no-catalog business that's really selling
    expect(isLeadGenMode({ user_inputs: { campaign_mode: "sales" } }, { business: { products: [] } })).toBe(false);
  });

  it("falls back to draft.context_snapshot when no contextSnapshot passed", () => {
    expect(isLeadGenMode({ context_snapshot: { business: { products: [] } } })).toBe(true);
  });
});

describe("effectiveLeadValueCents — deal value × close rate", () => {
  it("derives lead value from deal value × close rate", () => {
    expect(effectiveLeadValueCents({ user_inputs: { deal_value_cents: 300000, close_rate_pct: 20 } })).toBe(60000);
  });

  it("prefers a direct lead_value_cents", () => {
    expect(effectiveLeadValueCents({ user_inputs: { lead_value_cents: 25000, deal_value_cents: 300000, close_rate_pct: 20 } })).toBe(25000);
  });

  it("returns null when unknown or incomplete", () => {
    expect(effectiveLeadValueCents({ user_inputs: {} })).toBeNull();
    expect(effectiveLeadValueCents({ user_inputs: { deal_value_cents: 300000 } })).toBeNull(); // no close rate
    expect(effectiveLeadValueCents({})).toBeNull();
  });
});
