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
    expect(s.missing).toEqual(["customer_lifetime"]);
  });

  it("asks a subscription how long a subscriber stays until a lifetime value is on record", () => {
    const s = buildProductSection({ ...BLOT, customer_value_cents: 47200 });
    expect(s.missing).toEqual([]);
    expect(s.revenue_basis).toBe("customer_value");
    expect(s.break_even_per_sale_cents).toBe(35400);
    expect(buildProductSection({ ...BLOT, product_type: "service" }).missing).toEqual([]);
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
  it("reads each off-limits rule with the owner's reason", () => {
    const s = buildBrandSection({ restricted_topics: [{ topic: "Prices or discounts", reason: "Quoted in person" }, { topic: "Competitor names", reason: null }, "Politics"] });
    expect(s.voice.off_limits).toEqual(["Prices or discounts (Quoted in person)", "Competitor names", "Politics"]);
  });

  it("flags business, buyer and voice when all are empty", () => {
    expect(buildBrandSection({}).missing).toEqual(["business_description", "buyer", "voice"]);
  });

  it("takes the buyer from the owner's own audience sentence", () => {
    const s = buildBrandSection({ business_description: "x", target_audience: "busy founders", tone_descriptors: ["plain"] });
    expect(s.missing).toEqual([]);
    expect(s.buyer).toEqual({ who: "busy founders" });
  });

  it("no longer reads the retired buyer fields, so they cannot stand in for a buyer", () => {
    const s = buildBrandSection({
      business_description: "x", tone_descriptors: ["plain"],
      pain_points: ["slow ads"], use_cases: ["launch day"], brand_story: "Started in a garage.",
    });
    expect(s.missing).toEqual(["buyer"]);
    expect(JSON.stringify(s)).not.toMatch(/slow ads|launch day|garage/);
  });

  it("carries up to eight value props, and no tagline", () => {
    const s = buildBrandSection({ tagline: "Wool shoes", value_props: Array.from({ length: 10 }, (_, i) => `v${i}`) });
    expect(s.business).not.toHaveProperty("tagline");
    expect(s.business.value_props).toHaveLength(8);
  });
});

describe("buildPageSection", () => {
  it("strips the chrome and drops what an earlier page already said", () => {
    const home = "![hero](https://cdn/x.webp)\n# The AI agent for \nStart for free\n[Pricing](https://blot.dev/pricing)";
    const pricing = `${home}\nLight $79 a month`;
    const { site_copy: copy } = buildPageSection({ scrapedPages: [{ url: "/", markdown: home }, { url: "/pricing", markdown: pricing }, { url: "/reviews", markdown: home }] });
    expect(copy.map((p) => p.url)).toEqual(["/", "/pricing"]);
    expect(copy[0].text).not.toContain("cdn/x.webp");
    expect(copy[0].text).toContain("Pricing");
    expect(copy[1].text).toBe("Light $79 a month");
  });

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

  it("marks a finding that quotes a price other than the product's, for any product", () => {
    const audit = {
      status: "ok",
      summary: "A clean page for a $50/month tool.",
      findings: [
        { issue: "The hero shows $50/month, a demo's budget", fix: "Lead with the price" },
        { issue: "Priced at $59 but it's below the fold" },
        { issue: "Says $590/year beside the $59 plan" },
        { issue: "No reviews" },
      ],
    };
    const s = buildPageSection({ url: "https://a.com", audit, priceCents: 5900 });
    expect(s.summary_price_note).toBe("This names $50, but the product's price on record is $59. The two disagree.");
    expect(s.findings.map((f) => f.price_note)).toEqual([s.summary_price_note, null, null, null]);
    expect(buildPageSection({ url: "https://a.com", audit: { status: "ok", findings: [{ issue: "costs $590/year" }] }, priceCents: 5900 }).findings[0].price_note).toMatch(/names \$590,/);
    expect(buildPageSection({ url: "https://a.com", audit }).summary_price_note).toBeNull();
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

  /**
   * Live 2026-09-14: one campaign spent $345 for 1 lead, another $25 for 5. Both were set
   * aside as too thin, yet the objective total averaged them to "$62 a lead" and Blot
   * quoted it as their history.
   */
  it("reads pixel counts and never averages past campaigns it set aside as too thin", () => {
    const adSet = (id, spend, conversions, impressions = 0, clicks = 0) => ({ ad_set_id: id, campaign_id: `c${id}`, campaign: `Campaign ${id}`, campaign_objective: "OUTCOME_LEADS", performance: { spend_cents: spend, conversions, impressions, link_clicks: clicks } });
    const s = buildAccountSection({
      account: { integration: { id: "i1", metadata: { ad_account_name: "Blot Ads" } } },
      pixelVolumes: { PURCHASE: 12, LEAD: 0 },
      pastAdSets: [adSet("s1", 34547, 1, 24000, 210), adSet("s2", 2471, 5, 1800, 26)],
      objective: "LEADS",
      dailyBudgetCents: 5000,
    });
    expect(s.pixel).toMatchObject({ state: "read", purchases_28d_any_source: 12 });
    expect(s.past.count).toBe(2);
    expect(s.past.by_objective).toBeUndefined();
    // ⚠️ AND THEY TAKE THEIR FIGURES WITH THEM. A set-aside campaign's numbers are the
    // numbers we just decided cannot be read; handing them over with the reason attached
    // hands over the ingredients of the average the reason forbids.
    expect(s.past.set_aside.map((a) => a.spend_display)).toEqual([undefined, undefined]);
    expect(s.past.set_aside.every((a) => a.why && !/\$|\d/.test(a.why))).toBe(true);
    // Both were too thin to say what a lead costs, and both still say what this account
    // pays to be seen: 25,800 impressions is a real read even when 6 conversions is not.
    expect(s.delivery).toMatchObject({ ad_sets: 2, impressions: 25800, cpm_display: "$14.35", ctr_pct: 0.91 });
    /**
     * ⚠️ AND NO COST PER RESULT ANYWHERE. This asserted $61.70 — $370.18 across 6 leads —
     * on the reasoning that the count rode along so the strategy could weigh it. Live
     * 2026-09-21 Blot quoted it as "what your own recent ads actually paid" and trusted it
     * over the $94.12 benchmark. Each campaign is independent; the blend is a $345 lead and
     * a $5 lead in a trench coat. The COUNT is still a fact, so it stays.
     */
    expect(s.delivery.ad_attributed_results).toBe(6);
    expect(JSON.stringify(s.delivery)).not.toContain("61.7");
    expect(s.delivery.cost_per_ad_attributed_result_display).toBeUndefined();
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
