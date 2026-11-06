import { describe, it, expect } from "vitest";
import { pickFactPages } from "../pickFactPages";
import { fontFamilies } from "../fontFamilies";
import { buildFactsSection } from "@/lib/ads/campaignFlow/research/factsSection";

describe("pickFactPages", () => {
  const home = [
    "[Shop](/collections/all) [Reviews](/pages/reviews) [Pricing](https://acme.com/pricing)",
    "[How it works](/how-it-works) [Privacy](/privacy) [Instagram](https://instagram.com/acme)",
    "[FAQ](/faq?ref=nav) [About us](/about) [Log in](/account/login)",
  ].join("\n");

  it("ranks the site's own fact pages first, and skips legal, account and other sites", () => {
    const picked = pickFactPages(home, "https://acme.com", ["https://acme.com/about"]);
    expect(picked[0]).toBe("https://acme.com/pages/reviews");
    expect(picked).toContain("https://acme.com/pricing");
    expect(picked.some((u) => /privacy|login|instagram|about/.test(u))).toBe(false);
    expect(picked).toHaveLength(4);
  });

  it("returns nothing for a bad address", () => {
    expect(pickFactPages(home, "not a url")).toEqual([]);
  });
});

describe("fontFamilies", () => {
  it("reads chosen fonts and ignores style labels", () => {
    expect(fontFamilies(["fonts", "Inter", "Fraunces"])).toEqual(["Inter", "Fraunces"]);
    expect(fontFamilies(["styles", "Sans-Serif", "Modern"])).toEqual([]);
    expect(fontFamilies({ mode: "fonts", values: ["Inter"] })).toEqual(["Inter"]);
    expect(fontFamilies([{ family: "Geist" }, { family: "Geist" }])).toEqual(["Geist"]);
    expect(fontFamilies(null)).toEqual([]);
  });
});

describe("buildFactsSection", () => {
  it("groups facts by kind and counts them", () => {
    const s = buildFactsSection([{ kind: "proof", text: " 4.8 stars from 2,000 reviews " }, { kind: "nope", text: "x" }, { kind: "proof", text: "" }]);
    expect(s.proof).toEqual(["4.8 stars from 2,000 reviews"]);
    expect(s.count).toBe(1);
  });

  it("drops the old kit's copies once the site or the owner has said something", () => {
    const old = { kind: "detail", text: "Integrates seamlessly", source: "old_brand_kit" };
    expect(buildFactsSection([old]).detail).toEqual(["Integrates seamlessly"]);
    expect(buildFactsSection([old, { kind: "detail", text: "Free for 7 days", source: "site" }]).detail).toEqual(["Free for 7 days"]);
  });
});

describe("a product's own facts stand apart (owner call 2026-11-04)", async () => {
  const { buildFactsSection } = await import("@/lib/ads/campaignFlow/research/factsSection");
  const { renderClientBlock } = await import("@/lib/ads/campaignFlow/prompt/renderClientBlock");
  const rows = [
    { kind: "detail", text: "Crew socks are 44% TENCEL.", source: "site", product_id: null },
    { kind: "how_it_works", text: "Merino wool keeps feet cool in summer and warm in winter.", source: "site", product_id: "p1" },
    { kind: "customer_words", text: "Like walking on clouds.", source: "site", product_id: "p1" },
  ];
  it("files a product's facts under the product, and its quotes with the quotes", () => {
    const f = buildFactsSection(rows);
    expect(f.about_product).toEqual(["Merino wool keeps feet cool in summer and warm in winter."]);
    expect(f.detail).toEqual(["Crew socks are 44% TENCEL."]);
    expect(f.customer_words).toHaveLength(1);
    expect(f.count).toBe(3);
  });
  it("shows the product's facts first and labels the business's", () => {
    const out = renderClientBlock({ facts: buildFactsSection(rows), product: { found: true, title: "Wool Runner" } });
    expect(out.indexOf("About this product:")).toBeLessThan(out.indexOf("WHAT IS TRUE ABOUT THE BUSINESS"));
    expect(out).not.toMatch(/Nothing on file describes this product/);
  });
  it("says so when nothing describes the product", () => {
    const out = renderClientBlock({ facts: buildFactsSection(rows.slice(0, 1)), product: { found: true, title: "Wool Runner" } });
    expect(out).toMatch(/Nothing on file describes this product itself/);
  });
});
