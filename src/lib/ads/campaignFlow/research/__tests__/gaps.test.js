import { describe, it, expect } from "vitest";
import { deriveGaps } from "../gaps";
import { buildProductSection } from "../productSection";
import { buildBrandSection } from "../brandSection";
import { buildAccountSection } from "../accountSection";
import { buildPageSection } from "../pageSection";
import { buildEconomicsSection } from "../economicsSection";

const sectionsFor = ({ product, brandKit = {}, account = null, page = {}, statedLtvCents = null }) => ({
  product: buildProductSection(product, { statedLtvCents }),
  brand: buildBrandSection(brandKit),
  account: buildAccountSection({ account }),
  page: buildPageSection(page),
});

describe("where leads go", () => {
  const leads = [{ objective: "LEADS", priced: true, needs_lead_value: false }];
  const withPage = (url) => ({ economics: buildEconomicsSection(leads, { goal: "more signups" }), page: buildPageSection({ url, audit: { status: "ok" } }) });

  it("is the owner's call when a lead campaign is likely and there is a site to send people to", () => {
    const gap = deriveGaps(withPage("https://www.northgate.studio/book")).gaps.find((g) => g.id === "lead_destination");
    expect(gap.fix.options.map((o) => o.label)).toEqual(["Send leads to my website", "Use an Instant Form"]);
    expect(gap.why).toMatch(/^northgate\.studio keeps the signup/);
    expect(gap.why).toContain("needs a lead event it can see there");
  });

  it("isn't asked with no site, once chosen, or for a sales campaign", () => {
    const ids = (sections, intake) => deriveGaps(sections, { intake }).gaps.map((g) => g.id);
    expect(ids({ economics: buildEconomicsSection(leads, { goal: "more signups" }), page: buildPageSection({}) })).not.toContain("lead_destination");
    expect(ids(withPage("https://blot.dev"), { lead_destination: "WEBSITE" })).not.toContain("lead_destination");
    const sales = [{ objective: "SALES", priced: true }, { objective: "LEADS", priced: true }];
    expect(ids({ economics: buildEconomicsSection(sales, { goal: "more sales" }), page: buildPageSection({ url: "https://blot.dev", audit: { status: "ok" } }) })).not.toContain("lead_destination");
  });
});

describe("the product page link", () => {
  const why = (sections, intake) => deriveGaps(sections, { intake }).gaps.find((g) => g.id === "product_url").why;
  const noUrl = { product: { found: true, missing: ["product_url"] } };

  it("is required for a sales campaign, and nothing is read in its place", () => {
    expect(why(noUrl)).toMatch(/^a sales campaign sends people to this website, so Meta won't launch one without its link/);
    expect(why(noUrl, { objective: "TRAFFIC" })).toMatch(/^a traffic campaign/);
    expect(why(noUrl)).not.toMatch(/homepage/i);
  });

  // A lead campaign with no link asks whether they have a page, and explains the form, before
  // anything is chosen for them.
  it("asks a lead campaign whether it has a page, with the Instant Form as the other answer", () => {
    const leads = { ...noUrl, economics: buildEconomicsSection([{ objective: "LEADS", priced: true }], { goal: "more signups" }) };
    const { gaps } = deriveGaps(leads);
    expect(gaps.map((g) => g.id)).toEqual(["lead_page"]);
    expect(gaps[0].why).toContain("Instant Form: a short form that opens inside Facebook or Instagram");
    expect(gaps[0].fix.options).toEqual([
      { kind: "panel", label: "Add product website link", href: "/panel/products", field: "website link" },
      { label: "Use an Instant Form", text: "Use an Instant Form" },
    ]);
  });

  it("stops asking for a link once they choose a form, and requires it once they choose their site", () => {
    const leads = { ...noUrl, economics: buildEconomicsSection([{ objective: "LEADS", priced: true }], { goal: "more signups" }) };
    expect(deriveGaps(leads, { intake: { lead_destination: "INSTANT_FORM" } }).gaps).toEqual([]);
    expect(why(leads, { lead_destination: "WEBSITE" })).toMatch(/^they chose to send leads to their website, so Meta won't launch/);
  });

  it("is optional for awareness and engagement", () => {
    expect(why(noUrl, { objective: "AWARENESS" })).toMatch(/^optional for this campaign/);
    expect(why(noUrl, { objective: "ENGAGEMENT" })).toMatch(/^optional/);
  });
});

describe("deriveGaps", () => {
  it("turns each missing input into one gap with a way to fix it", () => {
    const { gaps } = deriveGaps(sectionsFor({ product: { id: "p", title: "Ellie Pad" } }));
    const byId = Object.fromEntries(gaps.map((g) => [g.id, g]));
    expect(byId.price.fix).toEqual({ kind: "panel", href: "/panel/products?searchQuery=Ellie%20Pad", label: "Add product price", field: "price" });
    expect(byId.margin.fix.kind).toBe("ask");
    expect(byId.buyer.fix.href).toBe("/panel/brandkit?tab=avatar");
    expect(byId.meta_connection.fix.href).toBe("/panel/integrations");
  });

  it("returns no gaps when everything is on record", () => {
    const { gaps } = deriveGaps(sectionsFor({
      product: { id: "p", title: "Blot", price_cents: 5900, margin_percent: 75, product_url: "https://blot.dev", product_type: "subscription" },
      brandKit: { business_description: "AI ads", target_audience: "owners", brand_voice_examples: ["plain"] },
      account: { integration: { id: "i" } },
      statedLtvCents: 47200,
    }));
    expect(gaps).toEqual([]);
  });

  it("asks a subscription how long a subscriber stays, and nobody else", () => {
    const product = { id: "p", title: "Blot", price_cents: 5900, margin_percent: 75, product_url: "https://blot.dev", product_type: "subscription" };
    const ids = (p) => deriveGaps(sectionsFor({ product: p })).gaps.map((g) => g.id);
    expect(ids(product)).toContain("customer_lifetime");
    expect(deriveGaps(sectionsFor({ product })).gaps.find((g) => g.id === "customer_lifetime").fix.kind).toBe("ask");
    expect(ids({ ...product, product_type: "physical_product" })).not.toContain("customer_lifetime");
  });

  /**
   * Live 2026-09-14: "$50/day and I want more signups" on a subscription. Sales priced, so the
   * trial-to-paid rate was never asked, and the strategy told the owner to scale while a
   * signup cost under the $44 profit on a paying customer.
   */
  it("asks how many leads become customers when the owner wants leads, even if a sale priced", () => {
    const options = [
      { objective: "SALES", priced: true, needs_lead_value: false },
      { objective: "LEADS", priced: true, needs_lead_value: true },
    ];
    expect(buildEconomicsSection(options, { goal: "more signups" }).needs_lead_value).toBe(true);
    expect(buildEconomicsSection(options, { goal: "book more calls" }).needs_lead_value).toBe(true);
    expect(buildEconomicsSection(options, { goal: "more sales" }).needs_lead_value).toBe(false);
    expect(deriveGaps({ economics: buildEconomicsSection(options, { goal: "free trials" }) }).gaps.map((g) => g.id)).toEqual(["lead_value", "lead_page"]);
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
