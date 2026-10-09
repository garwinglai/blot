/**
 * The lead row's brand JSON, translated into the business record the Business
 * tab expects. Pure, so the translation is testable without a browser. Only the
 * business half exists before signup: the rest is walled (leadStore.toPublicBrand).
 *
 * ⚠️ THIS MAPPING IS THE THING THAT BREAKS SILENTLY. BusinessContextSection
 * renders whatever it is handed, so a key renamed on either side
 * produces an EMPTY FIELD, not an error — and an empty field on this panel does
 * not read as a bug, it reads as "Blot did not find anything about my
 * business". That is the worst possible failure on the one screen where a
 * stranger is deciding whether the product works.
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

/** The analysis keys the business record is built from. */
export const BUSINESS_KEYS = [
  "business_name",
  "business_description",
  "industry",
  "target_audience",
];
