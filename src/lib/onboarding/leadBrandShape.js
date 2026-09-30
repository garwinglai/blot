/**
 * The lead row's brand JSON, translated into the shape the real brand-kit tabs
 * expect. Pure, so the translation is testable without a browser.
 *
 * ⚠️ THIS MAPPING IS THE THING THAT BREAKS SILENTLY. BusinessTab, VoiceTab and
 * AvatarTab render whatever they are handed, so a key renamed on either side
 * produces an EMPTY FIELD, not an error — and an empty field on this panel does
 * not read as a bug, it reads as "Blot did not find anything about my
 * business". That is the worst possible failure on the one screen where a
 * stranger is deciding whether the product works.
 *
 * The two sides it bridges:
 *   analyzeBrandFromUrl  → { analysis: {business_name, tagline, ...}, feedstock: {positioning_notes, ...} }
 *   the tabs             → { business: {...}, tagline, valueProps, positioningNotes, ... }
 */

/**
 * The business record, in the column names business_profiles uses.
 *
 * ⚠️ `source_url` AND `last_scraped_at` ARE LOAD-BEARING, not decoration.
 * ScrapeGapsBanner renders nothing without a source_url, and that banner is what
 * tells someone which fields Blot could not find on their site. The question is
 * at its most useful right here, before they have committed to anything.
 */
export function leadBusiness(analysis = {}, lead = {}) {
  return {
    business_name: analysis.business_name || "",
    business_description: analysis.business_description || "",
    industry: analysis.industry || "",
    target_audience: analysis.target_audience || "",
    source_url: lead?.brand?.website_url || lead?.websiteUrl || null,
    last_scraped_at: lead?.createdAt || null,
  };
}

/** Which analysis keys an edit to the business record is allowed to touch. */
export const BUSINESS_KEYS = [
  "business_name",
  "business_description",
  "industry",
  "target_audience",
];

export function businessPatch(next = {}) {
  return Object.fromEntries(BUSINESS_KEYS.map((k) => [k, next[k]]));
}

/**
 * The "What you sell" fields. They live on the analysis, not the feedstock,
 * because analyzeBrandFromContent is what reads them off the site.
 */
export function leadWhatYouSell(analysis = {}) {
  return {
    tagline: typeof analysis.tagline === "string" ? analysis.tagline : "",
    valueProps: Array.isArray(analysis.value_props) ? analysis.value_props : [],
  };
}

/**
 * The feedstock fields, defaulted so a tab never receives undefined where it
 * expects a list. `.map` on undefined is a blank panel and a console error.
 *
 * ⚠️ THESE ARE FEEDSTOCK, NOT A TEMPLATE. They hold the owner's own words, which
 * is what stops an angle built on them from being something a competitor could
 * run verbatim. Empty arrays are a real answer here (the site did not say), and
 * ScrapeGapsBanner reads exactly that to name the gap.
 */
export function leadFeedstock(feedstock = {}) {
  return {
    positioningNotes: feedstock.positioning_notes || "",
    brandVoiceExamples: Array.isArray(feedstock.brand_voice_examples)
      ? feedstock.brand_voice_examples
      : [],
  };
}

/** The reverse: a tab's camelCase update, back into the stored snake_case. */
export const FEEDSTOCK_KEYS = {
  positioningNotes: "positioning_notes",
  brandVoiceExamples: "brand_voice_examples",
};

/**
 * The crawl's raw answer, in the shape `scrapeGapsFrom` reads.
 *
 * ⚠️ Reads the stored `brand` directly, NOT the overlay-merged analysis and
 * feedstock the tabs render. The overlay holds the visitor's own edits, and an
 * edit is not the crawl's answer — folding it in would put a field they just
 * cleared back on the "we couldn't find this" list, which is the bug this
 * whole path exists to avoid.
 *
 * Returns null when no analysis is stored yet. A lead still loading has an
 * empty everything, and calling that a crawl failure would name all eight
 * fields before the crawl has even run.
 */
export function leadScrapeInput(brand) {
  const analysis = brand?.analysis;
  if (!analysis) return null;
  const feedstock = brand?.feedstock || {};
  return {
    business: {
      business_description: analysis.business_description,
      target_audience: analysis.target_audience,
      industry: analysis.industry,
    },
    brand_voice: analysis.brand_voice,
    tagline: analysis.tagline,
    value_props: analysis.value_props,
    brand_voice_examples: feedstock.brand_voice_examples,
    positioning_notes: feedstock.positioning_notes,
  };
}
