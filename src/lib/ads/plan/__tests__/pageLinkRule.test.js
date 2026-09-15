import { describe, it, expect } from "vitest";
import { needsPageLink, adNeedsPageLink, adPageLink, adsMissingPageLink } from "../pageLinkRule";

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

  // Meta's link_data reference: the link "is required for a carousel ad".
  it("needs one for a carousel even on awareness", () => {
    expect(adNeedsPageLink(plan("OUTCOME_AWARENESS"), ad())).toBe(false);
    expect(adNeedsPageLink(plan("OUTCOME_AWARENESS"), ad({ media_type: "carousel" }))).toBe(true);
  });
});

describe("adPageLink — the ad's Destination and nothing else", () => {
  it("is the ad's own link, trimmed", () => {
    expect(adPageLink(ad({ landing_url: " https://shop.com/ad " }))).toBe("https://shop.com/ad");
  });

  it("is no link when the Destination is empty, whatever the product or ad set has", () => {
    expect(adPageLink(ad({ landing_url: "  " }))).toBeNull();
    expect(adPageLink(ad())).toBeNull();
  });
});

describe("adsMissingPageLink", () => {
  it("lists the ads that need a link and have none, even when the product has a page", () => {
    const creatives = [ad(), ad({ ad_index: 1, landing_url: "https://shop.com/b" }), ad({ ad_index: 2 })];
    expect(adsMissingPageLink(plan("OUTCOME_SALES", {}, "https://shop.com/p"), creatives)).toEqual([0, 2]);
    expect(adsMissingPageLink(plan("OUTCOME_AWARENESS"), creatives)).toEqual([]);
  });
});
