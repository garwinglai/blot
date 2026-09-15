import { describe, it, expect } from "vitest";
import { deriveGaps, destinationQuestion } from "../gaps";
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

// Where leads go is its own step after research (destinationQuestion), never a gap.
describe("where leads go", () => {
  const leads = [{ objective: "LEADS", priced: true, needs_lead_value: false }];
  const withPage = (url) => ({ economics: buildEconomicsSection(leads, { goal: "more signups" }), page: buildPageSection({ url, audit: { status: "ok" } }) });

  it("lays out the website against the form when there is a website link", () => {
    const q = destinationQuestion(withPage("https://www.northgate.studio/book"));
    expect(q.options.map((o) => o.label)).toEqual(["Send leads to my website", "Use an Instant Form"]);
    expect(q.why).toMatch(/^northgate\.studio keeps the signup/);
    expect(q.why).toContain("needs a lead event it can see there");
  });

  it("with no website link, explains the Instant Form and offers adding the link", () => {
    const q = destinationQuestion({ ...withPage(null), product: { found: true, title: "Blot" } });
    expect(q.why).toMatch(/^the product has no website link, so leads would go to an Instant Form/);
    expect(q.options).toEqual([
      { kind: "panel", label: "Add product website link", href: "/panel/products?searchQuery=Blot", field: "website link" },
      { label: "Use an Instant Form", text: "Use an Instant Form" },
    ]);
  });

  it("is never one of the gaps", () => {
    expect(deriveGaps(withPage("https://blot.dev")).gaps.map((g) => g.id)).not.toContain("lead_destination");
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

  // A product detail like any other: the Instant Form comes up in its own step, after research.
  it("asks a lead campaign for the link as a product detail, with no Instant Form in it", () => {
    const leads = { ...noUrl, economics: buildEconomicsSection([{ objective: "LEADS", priced: true }], { goal: "more signups" }) };
    const { gaps } = deriveGaps(leads);
    expect(gaps.map((g) => g.id)).toEqual(["product_url"]);
    expect(gaps[0].why).toMatch(/^it's where people who tap the ads can sign up/);
    expect(gaps[0].why).not.toMatch(/Instant Form/);
    expect(gaps[0].fix).toEqual({ kind: "panel", label: "Add product website link", href: "/panel/products", field: "website link" });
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
    expect(deriveGaps({ economics: buildEconomicsSection(options, { goal: "free trials" }) }).gaps.map((g) => g.id)).toEqual(["lead_value"]);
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
