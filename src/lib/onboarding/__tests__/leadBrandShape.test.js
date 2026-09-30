import { describe, it, expect } from "vitest";
import {
  BUSINESS_KEYS,
  FEEDSTOCK_KEYS,
  businessPatch,
  leadBusiness,
  leadFeedstock,
  leadScrapeInput,
  leadWhatYouSell,
} from "../leadBrandShape";

/**
 * ⚠️ THIS MAPPING FAILS SILENTLY, WHICH IS WHY IT IS TESTED AT ALL.
 *
 * The brand-kit tabs render whatever they are handed. A key renamed on either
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

describe("businessPatch", () => {
  it("sends only the four fields the business form owns", () => {
    expect(Object.keys(businessPatch({ business_name: "Acme", nonsense: 1 })).sort())
      .toEqual([...BUSINESS_KEYS].sort());
  });

  /**
   * The tabs call onUpdate with a whole spread business object, which carries
   * source_url and last_scraped_at along with it. Those are ours, not theirs:
   * writing them back would let a form overwrite when the site was read.
   */
  it("drops source_url and last_scraped_at on the way back", () => {
    const patch = businessPatch({ ...leadBusiness(brandJson.analysis, lead), business_name: "Acme 2" });
    expect(patch.business_name).toBe("Acme 2");
    expect(patch).not.toHaveProperty("source_url");
    expect(patch).not.toHaveProperty("last_scraped_at");
  });
});

describe("leadFeedstock", () => {
  it("maps snake_case storage onto the camelCase the tabs read", () => {
    expect(leadFeedstock(brandJson.feedstock)).toEqual({
      positioningNotes: "The last kettle you buy.",
      brandVoiceExamples: ["Built to outlive you."],
    });
  });

  it("defaults lists to arrays, because .map on undefined is a blank panel", () => {
    const empty = leadFeedstock({});
    expect(empty.brandVoiceExamples).toEqual([]);
    expect(empty.positioningNotes).toBe("");
  });

  it("coerces a non-array to an array rather than passing it through", () => {
    // deriveBrandFeedstock declines on some sites and returns a decline object;
    // a string where a list belongs must not reach a .map.
    expect(leadFeedstock({ brand_voice_examples: "not a list" }).brandVoiceExamples).toEqual([]);
  });

  it("survives being handed nothing", () => {
    expect(() => leadFeedstock(undefined)).not.toThrow();
  });
});

describe("leadWhatYouSell", () => {
  it("reads the tagline and what it does off the analysis", () => {
    expect(leadWhatYouSell(brandJson.analysis)).toEqual({
      tagline: "Kettles for slow mornings",
      valueProps: ["Hand-hammered copper", "Lifetime repairs"],
    });
  });

  it("defaults to an empty string and an empty list", () => {
    expect(leadWhatYouSell({})).toEqual({ tagline: "", valueProps: [] });
    expect(leadWhatYouSell({ value_props: "not a list" }).valueProps).toEqual([]);
  });
});

describe("leadScrapeInput", () => {
  it("hands the gap reading the tagline and value props, and no retired buyer fields", () => {
    const input = leadScrapeInput({
      ...brandJson,
      feedstock: { ...brandJson.feedstock, pain_points: ["old"], use_cases: ["old"] },
    });
    expect(input.tagline).toBe("Kettles for slow mornings");
    expect(input.value_props).toEqual(["Hand-hammered copper", "Lifetime repairs"]);
    expect(input).not.toHaveProperty("pain_points");
    expect(input).not.toHaveProperty("use_cases");
  });
});

describe("the two directions agree", () => {
  /**
   * ⚠️ THE ROUND TRIP IS THE REAL TEST. leadFeedstock reads snake_case and the
   * update path writes it back through FEEDSTOCK_KEYS. If those two ever name a
   * field differently, an edit saves into a key nothing reads — the value
   * vanishes on the next load and looks like the save silently failed.
   */
  it("every readable feedstock field has a writable key", () => {
    expect(Object.keys(leadFeedstock({})).sort()).toEqual(Object.keys(FEEDSTOCK_KEYS).sort());
  });

  it("writes back into the keys it read from", () => {
    const stored = Object.values(FEEDSTOCK_KEYS).sort();
    expect(Object.keys(brandJson.feedstock).sort()).toEqual(stored);
  });
});
