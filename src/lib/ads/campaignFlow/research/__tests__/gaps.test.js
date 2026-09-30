import { describe, it, expect } from "vitest";
import { deriveGaps, splitAskedGaps, ASKED_GAP_IDS, PRODUCT_GAP_IDS } from "../gaps";
import { settleLeadDestination } from "../researchRecord";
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

/**
 * Where leads go is DERIVED, never asked. The step that put the two options to the owner
 * is gone: a product with a website link sends people there, one without runs a form.
 */
describe("where leads go", () => {
  const leads = [{ objective: "LEADS", priced: true, needs_lead_value: false }];
  const withPage = (url) => ({ economics: buildEconomicsSection(leads, { goal: "more signups" }), page: buildPageSection({ url, audit: { status: "ok" } }) });

  it("sends leads to the website when the product has a link", () => {
    expect(settleLeadDestination({}, withPage("https://www.northgate.studio/book")).lead_destination).toBe("WEBSITE");
  });

  it("runs an Instant Form when it has none", () => {
    expect(settleLeadDestination({}, withPage(null)).lead_destination).toBe("INSTANT_FORM");
  });

  // Nothing asks, so their own words are the only way they can override the derivation.
  it("never overrules what the owner said", () => {
    expect(settleLeadDestination({ lead_destination: "INSTANT_FORM" }, withPage("https://blot.dev")).lead_destination).toBe("INSTANT_FORM");
  });

  // A sales campaign has no leads, so the field would say something nobody decided.
  it("leaves it unset when leads are not the result", () => {
    const sales = { economics: buildEconomicsSection([{ objective: "SALES", priced: true }], {}), page: buildPageSection({ url: null }) };
    expect(settleLeadDestination({}, sales).lead_destination).toBeUndefined();
  });

  it("is never one of the gaps", () => {
    expect(deriveGaps(withPage("https://blot.dev")).gaps.map((g) => g.id)).not.toContain("lead_destination");
  });
});

/**
 * ⚠️ A GAP EARNS A QUESTION TWO WAYS: it leaves nothing real to plan from, or it is a
 * number only the owner has that the whole plan is priced on. Widening this to "would
 * improve the plan" puts the questionnaire back.
 */
describe("which gaps are worth stopping for", () => {
  const g = (id) => ({ id, label: id });

  it("stops for nothing that is merely worth knowing", () => {
    const { asked, reported } = splitAskedGaps([g("margin"), g("voice"), g("pixel_choice"), g("past_campaign_choice")]);
    expect(asked).toEqual([]);
    expect(reported).toHaveLength(4);
  });

  it("stops for no account, no chosen account, and unidentified pixel events", () => {
    const ids = ["meta_connection", "ad_account_choice", "pixel_mapping"];
    expect(splitAskedGaps(ids.map(g)).asked.map((x) => x.id)).toEqual(ids);
  });

  // ⚠️ Only the owner knows these and the whole plan is priced on them. They were briefly
  // demoted to the handoff, which meant a subscription campaign was sized on one payment.
  it("stops for what a subscriber is worth and how many leads close", () => {
    expect(splitAskedGaps([g("customer_lifetime"), g("lead_value")]).asked).toHaveLength(2);
  });

  // pixel_mapping is a HARD gate on the emit itself (pixelMappingGate). Dropping it from
  // this list means the build dies mid-way with nothing to show for the wait.
  it("keeps the gap the plan emit itself refuses without", () => {
    expect(ASKED_GAP_IDS).toContain("pixel_mapping");
  });

  it("splits a mixed list without losing any of it", () => {
    const all = [g("margin"), g("ad_account_choice"), g("voice")];
    const { asked, reported } = splitAskedGaps(all);
    expect([...asked, ...reported]).toHaveLength(all.length);
    expect(asked.map((x) => x.id)).toEqual(["ad_account_choice"]);
  });
});

/**
 * ⚠️ WHICH ECONOMICS QUESTION GETS ASKED IS THE BUSINESS'S CALL, NOT A LIST'S. The rules
 * that raise them live in buildProductSection and buildEconomicsSection, so a one-off
 * physical product is asked neither and that is correct.
 */
/**
 * ⚠️ THE PRODUCT STEP ALWAYS HAS A BUTTON, AND THAT IS STRUCTURAL, NOT LUCK. The message's
 * "set them on the product, then tell me when you're done" line hangs off a panel button
 * existing. margin and product_type were chat-only, so a step missing just the margin
 * rendered no button and no way to say they had finished (live 2026-09-19). All four of
 * these live on the product record and are edited in the same panel, so all four point at
 * it. A new product gap that does not would put the hole straight back.
 */
describe("every product detail opens the product panel", () => {
  const row = { id: "p1", title: "Blot", price_cents: null, margin_percent: null, product_url: null, product_type: null };
  it("gives all four a panel fix on the products panel", () => {
    const gaps = deriveGaps({ product: buildProductSection(row), page: buildPageSection({ url: null }) }).gaps
      .filter((g) => PRODUCT_GAP_IDS.includes(g.id));
    expect(gaps.map((g) => g.id).sort()).toEqual([...PRODUCT_GAP_IDS].sort());
    for (const g of gaps) {
      expect(g.fix.kind, g.id).toBe("panel");
      expect(g.fix.href, g.id).toMatch(/^\/panel\/products/);
      expect(g.fix.field, g.id).toBeTruthy();
    }
  });
});

describe("the economics question each kind of business gets", () => {
  const sub = { id: "p1", title: "Blot", price_cents: 5900, margin_percent: 75, product_url: "https://blot.dev", product_type: "subscription" };
  const oneOff = { ...sub, product_type: "physical_product" };
  const idsFor = (row, over = {}) => deriveGaps({
    product: buildProductSection(row),
    page: buildPageSection({ url: row.product_url }),
    ...over,
  }).gaps.map((g) => g.id);

  it("asks a subscription what a subscriber is worth", () => {
    expect(idsFor(sub)).toContain("customer_lifetime");
    expect(idsFor(oneOff)).not.toContain("customer_lifetime");
  });

  it("asks a lead campaign how many leads become customers", () => {
    const leads = { economics: buildEconomicsSection([{ objective: "LEADS", priced: true, needs_lead_value: true }], { goal: "more signups" }) };
    expect(idsFor(oneOff, leads)).toContain("lead_value");
    expect(idsFor(oneOff)).not.toContain("lead_value");
  });

  it("asks a one-off product neither, because price and margin are its whole economics", () => {
    const ids = idsFor(oneOff);
    expect(ids).not.toContain("customer_lifetime");
    expect(ids).not.toContain("lead_value");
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
    // ⚠️ THE PRODUCT'S OWN DETAILS ALL OPEN THE PRODUCT PANEL. margin and product_type used
    // to be chat-only, which meant a product step missing just the margin rendered no button
    // — and the "tell me when you're done" line hangs off that button. Typing still works.
    expect(byId.margin.fix).toMatchObject({ kind: "panel", label: "Add product profit margin", field: "profit margin" });
    expect(byId.margin.fix.href).toMatch(/^\/panel\/products/);
    expect(byId.buyer.fix.href).toBe("/panel/brandkit?tab=business");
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
