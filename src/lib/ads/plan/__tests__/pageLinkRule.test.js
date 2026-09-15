import { describe, it, expect } from "vitest";
import { needsPageLink, adNeedsPageLink, adPageLink, adsMissingPageLink, linkFor } from "../pageLinkRule";

const plan = (objective, adSet = {}, landing_url = null) => ({
  objective,
  product_focus: { name: "Kit", landing_url },
  campaigns: [{ objective, ad_sets: [adSet] }],
});
const ad = (over = {}) => ({ ad_index: 0, ad_set_index: 0, ...over });

describe("needsPageLink — Meta's rule by objective", () => {
  it("requires a link for sales and traffic, in either spelling", () => {
    expect(needsPageLink("SALES")).toBe(true);
    expect(needsPageLink("OUTCOME_TRAFFIC")).toBe(true);
  });

  it("requires one for leads only when they go to the website", () => {
    expect(needsPageLink("LEADS", "WEBSITE")).toBe(true);
    expect(needsPageLink("OUTCOME_LEADS", "INSTANT_FORM")).toBe(false);
  });

  it("lets awareness and engagement run without one", () => {
    expect(needsPageLink("AWARENESS")).toBe(false);
    expect(needsPageLink("OUTCOME_ENGAGEMENT")).toBe(false);
  });
});

describe("adNeedsPageLink", () => {
  it("reads the ad set's destination on a leads campaign", () => {
    expect(adNeedsPageLink(plan("OUTCOME_LEADS", { conversion_location: "WEBSITE" }), ad())).toBe(true);
    expect(adNeedsPageLink(plan("OUTCOME_LEADS", { conversion_location: "INSTANT_FORM" }), ad())).toBe(false);
  });

  it("needs one for a carousel even on awareness, since each card is a link", () => {
    expect(adNeedsPageLink(plan("OUTCOME_AWARENESS"), ad())).toBe(false);
    expect(adNeedsPageLink(plan("OUTCOME_AWARENESS"), ad({ media_type: "carousel" }))).toBe(true);
  });
});

describe("adPageLink — the link an ad sends people to", () => {
  it("prefers the ad's own Destination, then its ad set's, then the product page", () => {
    const p = plan("OUTCOME_SALES", { landing_url: "https://shop.com/set" }, "https://shop.com/product");
    expect(adPageLink(p, ad({ landing_url: "https://shop.com/ad" }), "https://shop.com/product")).toBe("https://shop.com/ad");
    expect(adPageLink(p, ad(), "https://shop.com/product")).toBe("https://shop.com/set");
    expect(adPageLink(plan("OUTCOME_SALES"), ad(), "https://shop.com/product")).toBe("https://shop.com/product");
  });

  it("treats a Destination the owner emptied as no link, the way the field shows it", () => {
    expect(adPageLink(plan("OUTCOME_SALES"), ad({ landing_url: "  " }), "https://shop.com/product")).toBeNull();
    expect(linkFor("", "https://shop.com/product")).toBeNull();
  });

  it("never falls back to anything else", () => {
    expect(adPageLink(plan("OUTCOME_SALES"), ad(), null)).toBeNull();
  });
});

describe("adsMissingPageLink", () => {
  it("lists the ads that need a link and have none", () => {
    const creatives = [ad(), ad({ ad_index: 1, landing_url: "https://shop.com/b" }), ad({ ad_index: 2 })];
    expect(adsMissingPageLink(plan("OUTCOME_SALES"), creatives, null)).toEqual([0, 2]);
    expect(adsMissingPageLink(plan("OUTCOME_SALES"), creatives, "https://shop.com/p")).toEqual([]);
    expect(adsMissingPageLink(plan("OUTCOME_AWARENESS"), creatives, null)).toEqual([]);
  });
});
