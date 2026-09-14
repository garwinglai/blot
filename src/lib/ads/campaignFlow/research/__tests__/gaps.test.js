import { describe, it, expect } from "vitest";
import { deriveGaps } from "../gaps";
import { buildProductSection } from "../productSection";
import { buildBrandSection } from "../brandSection";
import { buildAccountSection } from "../accountSection";
import { buildPageSection } from "../pageSection";

const sectionsFor = ({ product, brandKit = {}, account = null, page = {} }) => ({
  product: buildProductSection(product),
  brand: buildBrandSection(brandKit),
  account: buildAccountSection({ account }),
  page: buildPageSection(page),
});

describe("deriveGaps", () => {
  it("turns each missing input into one gap with a way to fix it", () => {
    const { gaps } = deriveGaps(sectionsFor({ product: { id: "p", title: "Ellie Pad" } }));
    const byId = Object.fromEntries(gaps.map((g) => [g.id, g]));
    expect(byId.price.fix).toEqual({ kind: "panel", href: "/panel/products?searchQuery=Ellie%20Pad", label: "Add the price" });
    expect(byId.margin.fix.kind).toBe("ask");
    expect(byId.buyer.fix.href).toBe("/panel/brandkit?tab=avatar");
    expect(byId.meta_connection.fix.href).toBe("/panel/integrations");
  });

  it("returns no gaps when everything is on record", () => {
    const { gaps } = deriveGaps(sectionsFor({
      product: { id: "p", title: "Blot", price_cents: 5900, margin_percent: 75, product_url: "https://blot.dev", product_type: "subscription" },
      brandKit: { business_description: "AI ads", target_audience: "owners", brand_voice_examples: ["plain"] },
      account: { integration: { id: "i" } },
    }));
    expect(gaps).toEqual([]);
  });

  it("states what cannot be fixed now instead of asking for it", () => {
    const { gaps, blindTo } = deriveGaps({
      ...sectionsFor({ product: null }),
      page: buildPageSection({ url: "https://a.com", audit: { status: "error" } }),
      account: { meta: { connected: true }, pixel: { state: "none_assigned" }, past: { count: 0 }, missing: [] },
    });
    expect(blindTo).toEqual(["landing_page_unreadable", "no_campaign_history", "no_pixel_assigned"]);
    expect(gaps.map((g) => g.id)).not.toContain("no_campaign_history");
  });
});
