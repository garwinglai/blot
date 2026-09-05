import { describe, it, expect } from "vitest";
import { deriveChatScope, chatScopeLabel } from "../panelScope";

describe("deriveChatScope", () => {
  it("scopes a campaign DETAIL and the campaigns LIST (both have context)", () => {
    expect(deriveChatScope("campaigns", { campaignId: "c1", campaignName: "Glow" })).toEqual({
      panel: "campaigns",
      campaignId: "c1",
      campaignName: "Glow",
    });
    expect(deriveChatScope("campaigns", {})).toEqual({ panel: "campaigns" }); // list overview
  });

  it("scopes products, brand kit, and assets", () => {
    expect(deriveChatScope("products")).toEqual({ panel: "products" });
    expect(deriveChatScope("brandkit")).toEqual({ panel: "brandkit" });
    expect(deriveChatScope("assets")).toEqual({ panel: "assets" });
  });

  // "plan" is no longer a panel — WorkspaceContext's resolvePanel rewrites it to
  // the Campaigns panel's draft view before the scope is ever derived, so a
  // draft scopes exactly like any other campaign.
  it("scopes a DRAFT the same as a campaign — it reaches here as 'campaigns'", () => {
    expect(deriveChatScope("campaigns", { campaignId: "c9", draftView: true })).toEqual({
      panel: "campaigns",
      campaignId: "c9",
      campaignName: null,
    });
    expect(deriveChatScope("plan", { campaignId: "c9" })).toBeNull();
  });

  it("CLEARS the scope for panels with no context builder (the stale-chip fix)", () => {
    // Navigating away from a scoped panel to any of these must return null so the chip is removed.
    expect(deriveChatScope("canvas")).toBeNull();
    expect(deriveChatScope("settings")).toBeNull();
    expect(deriveChatScope("defaults")).toBeNull();
  });
});

describe("chatScopeLabel", () => {
  it("prefers the carried campaign name", () => {
    expect(chatScopeLabel({ panel: "campaigns", campaignId: "c1", campaignName: "Glow Serum" })).toBe("Glow Serum");
  });

  it("falls back to the campaigns list, then a generic label", () => {
    const list = [{ id: "c1", meta_campaign_id: "999", name: "From List" }];
    expect(chatScopeLabel({ panel: "campaigns", campaignId: "999" }, list)).toBe("From List");
    expect(chatScopeLabel({ panel: "campaigns", campaignId: "unknown" }, list)).toBe("Campaign");
  });

  it("labels the campaigns LIST (no id) as 'Campaigns'", () => {
    expect(chatScopeLabel({ panel: "campaigns" })).toBe("Campaigns");
  });

  it("labels the static panels", () => {
    expect(chatScopeLabel({ panel: "products" })).toBe("Products");
    expect(chatScopeLabel({ panel: "brandkit" })).toBe("Brand kit");
    // Renamed with the panel: the rail says "Creatives", so the chip has to.
    expect(chatScopeLabel({ panel: "assets" })).toBe("Creatives");
  });

  it("labels a draft by its own name — a draft IS a campaign row", () => {
    const list = [{ id: "c9", name: "Summer Push" }];
    expect(chatScopeLabel({ panel: "campaigns", campaignId: "c9" }, list)).toBe("Summer Push");
  });

  it("returns null for no scope or an unlabeled panel (hides the chip)", () => {
    expect(chatScopeLabel(null)).toBeNull();
    expect(chatScopeLabel({ panel: "canvas" })).toBeNull();
  });
});
