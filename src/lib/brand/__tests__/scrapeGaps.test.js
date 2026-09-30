import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { scrapeGapsFrom, gapLabelsForScope } from "../scrapeGaps";
import ScrapeGapsBanner from "@/components/features/brand/ScrapeGapsBanner/ScrapeGapsBanner";

/**
 * The banner claims the CRAWL came back empty. That claim can only be answered
 * by a reading taken at the crawl, never by the fields' current values — an
 * owner who clears their own voice examples is not a failed scrape.
 *
 * ⚠️ No jsdom in this project, so the component renders through
 * `react-dom/server` and the assertions read the markup.
 */

const FULL_CRAWL = {
  business: { business_description: "We sell beds", target_audience: "New parents", industry: "Retail" },
  brand_voice: ["warm"],
  brand_voice_examples: ["Sleep like a baby"],
  positioning_notes: "Premium, not luxury",
  tagline: "Beds that grow with them",
  value_props: ["Converts from crib to toddler bed"],
};

describe("reading the crawl", () => {
  it("names nothing when the crawl filled everything", () => {
    expect(scrapeGapsFrom(FULL_CRAWL)).toEqual([]);
  });

  it("names the fields that came back empty, by column", () => {
    const gaps = scrapeGapsFrom({ ...FULL_CRAWL, brand_voice_examples: [], positioning_notes: "  " });
    expect(gaps).toEqual(["brand_voice_examples", "positioning_notes"]);
  });

  it("treats a crawl that returned nothing as every field missing", () => {
    expect(scrapeGapsFrom({}).length).toBe(8);
  });

  it("claims nothing when no crawl ran", () => {
    expect(scrapeGapsFrom(null)).toEqual([]);
    expect(scrapeGapsFrom(undefined)).toEqual([]);
  });

  it("names an empty tagline and an empty what-it-does list", () => {
    const gaps = scrapeGapsFrom({ ...FULL_CRAWL, tagline: "", value_props: [] });
    expect(gaps).toEqual(["tagline", "value_props"]);
  });

  it("no longer reports the retired buyer fields", () => {
    const gaps = scrapeGapsFrom({ ...FULL_CRAWL, pain_points: [], use_cases: [], brand_story: "" });
    expect(gaps).toEqual([]);
  });

  /**
   * ⚠️ The banner is a claim about the owner's WEBSITE. When the call that
   * reads these two fields never produced a reading, the claim has no
   * evidence behind it and must not be made.
   */
  it("blames nothing on the site when the derivation never ran", () => {
    const empty = {
      ...FULL_CRAWL,
      brand_voice_examples: [],
      positioning_notes: "",
    };
    expect(scrapeGapsFrom(empty, { derivationFailed: true })).toEqual([]);
  });

  it("still names what the crawl itself missed when the derivation failed", () => {
    const gaps = scrapeGapsFrom(
      { ...FULL_CRAWL, business: { ...FULL_CRAWL.business, industry: "" }, brand_voice_examples: [] },
      { derivationFailed: true },
    );
    expect(gaps).toEqual(["industry"]);
  });

  it("keeps naming gaps when the model read the pages and judged them thin", () => {
    // A decline is evidence about the site. Only a FAILURE is evidence about us.
    const gaps = scrapeGapsFrom({ ...FULL_CRAWL, brand_voice_examples: [] }, { derivationFailed: false });
    expect(gaps).toEqual(["brand_voice_examples"]);
  });
});

describe("naming gaps on a tab", () => {
  it("shows a tab only the fields it can fix", () => {
    const gaps = ["business_description", "brand_voice_examples", "value_props"];
    expect(gapLabelsForScope(gaps, "voice")).toEqual(["brand voice examples"]);
    expect(gapLabelsForScope(gaps, "business")).toEqual(["description"]);
    expect(gapLabelsForScope(gaps, "avatar")).toEqual(["what it does"]);
  });

  it("names the audience once, on the Business tab it lives on", () => {
    expect(gapLabelsForScope(["target_audience"], "business")).toEqual(["audience"]);
    expect(gapLabelsForScope(["target_audience"], "avatar")).toEqual([]);
  });

  it("says nothing for an unknown scope or an absent reading", () => {
    expect(gapLabelsForScope(["industry"], "nope")).toEqual([]);
    expect(gapLabelsForScope(null, "business")).toEqual([]);
  });
});

describe("the banner", () => {
  const render = (props) => renderToStaticMarkup(createElement(ScrapeGapsBanner, props));

  it("stays silent with no reading, which is every ordinary page load", () => {
    expect(render({ gaps: null, scope: "voice" })).toBe("");
    expect(render({ gaps: [], scope: "voice" })).toBe("");
  });

  it("names the crawl's gaps for this tab", () => {
    const html = render({ gaps: ["brand_voice_examples", "positioning_notes"], scope: "voice" });
    expect(html).toContain("couldn&#x27;t pull these from your site");
    expect(html).toContain("brand voice examples, positioning");
  });

  it("stays silent when this tab's fields were not the ones missed", () => {
    expect(render({ gaps: ["industry"], scope: "voice" })).toBe("");
  });

  /**
   * The reported bug: clear every example on Voice or What you sell and the banner
   * blamed the scrape. It cannot any more — the component is handed a reading
   * and has no access to the live fields to re-derive one from.
   */
  it("cannot see live fields at all, so deleting content can never raise it", () => {
    const emptiedByHand = { brandVoiceExamples: [], positioningNotes: "", tagline: "", valueProps: [] };
    expect(render({ gaps: [], scope: "voice", brandKit: emptiedByHand })).toBe("");
    expect(render({ gaps: [], scope: "avatar", brandKit: emptiedByHand })).toBe("");
  });
});
