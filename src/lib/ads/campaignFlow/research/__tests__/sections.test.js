import { describe, it, expect } from "vitest";
import { buildProductSection } from "../productSection";
import { buildBrandSection } from "../brandSection";
import { buildPageSection } from "../pageSection";
import { buildAccountSection } from "../accountSection";
import { buildCreativesSection } from "../creativesSection";

const BLOT = {
  id: "p1", title: "Blot", product_type: "subscription", price_cents: 5900,
  aov_cents: null, margin_percent: 75, product_url: "https://blot.dev",
};

describe("buildProductSection", () => {
  it("prices break-even off the unit price times margin", () => {
    const s = buildProductSection(BLOT);
    expect(s.break_even_per_sale_cents).toBe(4425);
    expect(s.break_even_per_sale_display).toBe("$44.25");
    expect(s.missing).toEqual([]);
  });

  it("never lets a store basket average raise break-even", () => {
    const s = buildProductSection({ ...BLOT, product_type: "physical_product", aov_cents: 9900 });
    expect(s.break_even_per_sale_cents).toBe(4425);
    expect(s.typical_order_display).toBe("$99");
  });

  it("names what is missing", () => {
    const s = buildProductSection({ id: "p2", title: "Pad" });
    expect(s.missing).toEqual(["price", "margin", "product_url", "product_type"]);
    expect(s.break_even_per_sale_cents).toBeNull();
  });

  it("reports a missing product row as not found", () => {
    expect(buildProductSection(null)).toEqual({ found: false, missing: ["product"] });
  });
});

describe("buildBrandSection", () => {
  it("flags business, buyer and voice when all are empty", () => {
    expect(buildBrandSection({}).missing).toEqual(["business_description", "buyer", "voice"]);
  });

  it("accepts pain points alone as a buyer", () => {
    const s = buildBrandSection({ business_description: "x", pain_points: ["slow ads"], tone_descriptors: ["plain"] });
    expect(s.missing).toEqual([]);
    expect(s.buyer.pain_points).toEqual(["slow ads"]);
  });
});

describe("buildPageSection", () => {
  it("separates no link from a failed read", () => {
    expect(buildPageSection({}).reason).toBe("no_url");
    expect(buildPageSection({ url: "https://a.com", audit: { status: "error", error: "timeout" } }).reason).toBe("timeout");
  });

  it("carries the promotion the page advertises", () => {
    const s = buildPageSection({ url: "https://a.com", audit: { status: "ok", promotion: "20% off", findings: [{ issue: "No price" }] } });
    expect(s.read).toBe(true);
    expect(s.promotion).toBe("20% off");
    expect(s.findings[0].issue).toBe("No price");
  });
});

describe("buildAccountSection", () => {
  it("never calls several connected accounts disconnected", () => {
    const s = buildAccountSection({ account: { integration: null, needsChoice: true, accounts: [{ id: "a1", name: "One" }, { id: "a2", name: "Two" }] } });
    expect(s.meta.connected).toBe(false);
    expect(s.meta.choose_account).toHaveLength(2);
    expect(s.pixel.state).toBe("account_not_chosen");
    expect(s.missing).toEqual(["ad_account_choice"]);
  });

  it("asks for a connection only when there is none", () => {
    expect(buildAccountSection({ account: { integration: null, needsChoice: false } }).missing).toEqual(["meta_connection"]);
  });

  it("reads pixel counts and groups past spend by objective", () => {
    const s = buildAccountSection({
      account: { integration: { id: "i1", metadata: { ad_account_name: "Blot Ads" } } },
      pixelVolumes: { PURCHASE: 12, LEAD: 0 },
      pastAdSets: [{ ad_set_id: "s1", campaign_id: "c1", campaign_objective: "OUTCOME_LEADS", performance: { spend_cents: 34547, conversions: 1 } }],
      objective: "LEADS",
      dailyBudgetCents: 5000,
    });
    expect(s.pixel).toMatchObject({ state: "read", purchases_28d: 12 });
    expect(s.past.count).toBe(1);
    expect(s.past.by_objective[0]).toMatchObject({ objective: "LEADS", results: 1 });
  });
});

describe("buildCreativesSection", () => {
  it("counts finished ads and keeps what each argues", () => {
    const s = buildCreativesSection({
      sharedImages: [{ asset_id: "x", ad_ready: true, leads_with: "cheaper than an agency" }, { asset_id: "y", image_kind: "product_photo" }],
      referenceUrls: ["https://cdn/ref.jpg"],
    });
    expect(s.finished_ads).toBe(1);
    expect(s.shared[0]).toMatchObject({ kind: "finished_ad", argues: "cheaper than an agency" });
    expect(s.references).toHaveLength(1);
  });
});
