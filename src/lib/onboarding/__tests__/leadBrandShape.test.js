import { describe, it, expect } from "vitest";
import { BUSINESS_KEYS, leadBusiness } from "../leadBrandShape";

/**
 * ⚠️ THIS MAPPING FAILS SILENTLY, WHICH IS WHY IT IS TESTED AT ALL.
 *
 * The Business tab renders whatever it is handed. A key renamed on either
 * side of this translation produces an EMPTY FIELD, never an error — and an
 * empty field on the pre-signup panel does not read as a bug. It reads as "Blot
 * did not find anything about my business", on the one screen where a stranger
 * is deciding whether the product works.
 */

// The shape services/brand/analyzeBrandFromUrl.js actually returns.
const brandJson = {
  website_url: "https://acme.com",
  analysis: {
    business_name: "Acme",
    business_description: "Hand-made kettles.",
    industry: "Ecommerce",
    target_audience: "Slow-coffee people",
    colors: ["#111111", "#eeeeee"],
    tagline: "Kettles for slow mornings",
    value_props: ["Hand-hammered copper", "Lifetime repairs"],
  },
  feedstock: {
    positioning_notes: "The last kettle you buy.",
    brand_voice_examples: ["Built to outlive you."],
  },
};

const lead = { brand: brandJson, websiteUrl: "https://acme.com", createdAt: "2026-08-30T00:00:00.000Z" };

describe("leadBusiness", () => {
  it("maps every field the tabs read", () => {
    const business = leadBusiness(brandJson.analysis, lead);
    expect(business.business_name).toBe("Acme");
    expect(business.business_description).toBe("Hand-made kettles.");
    expect(business.industry).toBe("Ecommerce");
    expect(business.target_audience).toBe("Slow-coffee people");
  });

  /**
   * ⚠️ ScrapeGapsBanner RENDERS NOTHING WITHOUT A source_url. That banner is what
   * names the fields Blot could not find on their site, and this panel is where
   * that question is most useful — before they have committed to anything.
   */
  it("carries source_url so the gaps banner can render", () => {
    expect(leadBusiness(brandJson.analysis, lead).source_url).toBe("https://acme.com");
  });

  it("falls back to the lead's own URL when the brand read has none", () => {
    const partial = { websiteUrl: "https://acme.com", createdAt: null };
    expect(leadBusiness({}, partial).source_url).toBe("https://acme.com");
  });

  it("gives empty strings, never undefined", () => {
    // An undefined value in a controlled input flips React to an uncontrolled
    // one and logs a warning the first time someone types.
    const business = leadBusiness({}, {});
    for (const key of BUSINESS_KEYS) {
      expect(business[key], key).toBe("");
    }
  });

  it("survives a missing analysis entirely", () => {
    expect(() => leadBusiness(undefined, undefined)).not.toThrow();
  });
});
