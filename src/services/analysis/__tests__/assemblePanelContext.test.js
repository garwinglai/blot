import { vi, describe, it, expect } from "vitest";

// The sub-builders are unit-tested on their own; here we test the DISPATCHER's routing + snapshot.
vi.mock("../buildCampaignContext", () => ({ assembleCampaignContext: vi.fn(async () => "CAMPAIGN_CTX") }));
vi.mock("../assembleProductContext", () => ({ assembleProductContext: vi.fn(async () => "PRODUCTS_CTX") }));
vi.mock("../assembleAssetsContext", () => ({ assembleAssetsContext: vi.fn(async () => "ASSETS_CTX") }));
vi.mock("../assembleCampaignsOverview", () => ({ assembleCampaignsOverview: vi.fn(async () => "CAMPAIGNS_OVERVIEW") }));
vi.mock("../assemblePlansOverview", () => ({ assemblePlansOverview: vi.fn(async () => "PLANS_OVERVIEW") }));

import { assemblePanelContext } from "../assemblePanelContext";

// Supabase stub for the campaign-name lookup in the detail branch.
const supa = (name = "Glow Serum") => ({
  from() { return this; },
  select() { return this; },
  eq() { return this; },
  maybeSingle() { return Promise.resolve({ data: name ? { name } : null }); },
});

describe("assemblePanelContext", () => {
  it("campaign DETAIL → analyst context + labeled snapshot", async () => {
    const r = await assemblePanelContext({ supabase: supa(), userId: "u1", panel: "campaigns", campaignId: "c1" });
    expect(r.campaignContext).toBe("CAMPAIGN_CTX");
    expect(r.hasCampaignContext).toBe(true);
    expect(r.knowledge).toBe("");
    expect(r.snapshot).toEqual({ panel: "campaigns", campaignId: "c1", label: 'Campaign "Glow Serum"' });
  });

  it("plan DETAIL → same builder, 'Plan' snapshot label", async () => {
    const r = await assemblePanelContext({ supabase: supa("Summer Push"), userId: "u1", panel: "plan", campaignId: "c9" });
    expect(r.campaignContext).toBe("CAMPAIGN_CTX");
    expect(r.snapshot).toEqual({ panel: "plan", campaignId: "c9", label: 'Plan "Summer Push"' });
  });

  it("falls back to a generic label when the campaign has no name", async () => {
    const r = await assemblePanelContext({ supabase: supa(null), userId: "u1", panel: "campaigns", campaignId: "c1" });
    expect(r.snapshot.label).toBe("Campaign view");
  });

  it("campaigns LIST (no id) → overview in knowledge, no analyst context", async () => {
    const r = await assemblePanelContext({ supabase: supa(), userId: "u1", panel: "campaigns", campaignId: null });
    expect(r.knowledge).toBe("CAMPAIGNS_OVERVIEW");
    expect(r.campaignContext).toBe("");
    expect(r.hasCampaignContext).toBe(false);
    expect(r.snapshot).toEqual({ panel: "campaigns", label: "Campaigns overview" });
  });

  it("plans LIST (no id) → plans overview in knowledge", async () => {
    const r = await assemblePanelContext({ supabase: supa(), userId: "u1", panel: "plan", campaignId: null });
    expect(r.knowledge).toBe("PLANS_OVERVIEW");
    expect(r.snapshot).toEqual({ panel: "plan", label: "Plans overview" });
  });

  it("products → catalog knowledge", async () => {
    const r = await assemblePanelContext({ supabase: supa(), userId: "u1", panel: "products" });
    expect(r.knowledge).toBe("PRODUCTS_CTX");
    expect(r.snapshot).toEqual({ panel: "products", label: "Products catalog" });
  });

  it("assets → inventory knowledge", async () => {
    const r = await assemblePanelContext({ supabase: supa(), userId: "u1", panel: "assets" });
    expect(r.knowledge).toBe("ASSETS_CTX");
    expect(r.snapshot).toEqual({ panel: "assets", label: "Asset library" });
  });

  it("brand kit (and other builder-less panels) → empty shape, no snapshot", async () => {
    const r = await assemblePanelContext({ supabase: supa(), userId: "u1", panel: "brandkit" });
    expect(r).toEqual({ campaignContext: "", knowledge: "", hasCampaignContext: false, snapshot: null });
  });
});
