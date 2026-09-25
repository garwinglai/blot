/**
 * One crawl result, reshaped into the two inputs every brand read needs.
 *
 * ⚠️ THIS EXISTS BECAUSE IT WAS WRITTEN TWICE AND HAD TO BE CHANGED TWICE.
 * analyzeBrandFromUrl (the pre-signup read) and api/brand-kit/import (the
 * signed-in one) both fold a smartCrawlBrand result into the same joined
 * markdown and the same `scraped_pages` array, and both copies were character
 * for character the same logic with different variable names. A fix to one of
 * them silently skipped the other — which is exactly how the truncation in
 * deriveBrandFeedstock went unnoticed on both paths at once.
 *
 * ⚠️ WHAT THE TWO PATHS STILL DO DIFFERENTLY IS THE CRAWL, NOT THIS. /start
 * passes `maxProductPages: 0`; the import route takes smartCrawl's default of 3,
 * and smartCrawl pushes product pages into `additionalPages`, so the import's
 * `scraped_pages` runs longer. That is deliberate and measured — see the note
 * on maxProductPages in analyzeBrandFromUrl.
 */

/** Every page's markdown as one document, in crawl order. */
export function allMarkdownFrom(crawl) {
  return [
    crawl?.homepage?.markdown || "",
    ...(crawl?.additionalPages || []).map((p) => p?.markdown || ""),
  ].join("\n\n---\n\n");
}

/**
 * The pages kept verbatim, so feedstock can be re-derived and angles can quote
 * the owner's own page, without paying for a second crawl.
 *
 * Shape is a contract: `onboarding_leads.brand.scraped_pages`, the `branding`
 * JSONB column and `deriveBrandFeedstock` all read `{ url, markdown }`.
 *
 * @param {Object} crawl        a smartCrawlBrand result
 * @param {string} fallbackUrl  the URL asked for, when the homepage carries no metadata
 */
export function scrapedPagesFrom(crawl, fallbackUrl) {
  const fetchedAt = new Date().toISOString();
  return [
    crawl?.homepage?.markdown
      ? {
          url: crawl.homepage.metadata?.sourceURL || fallbackUrl,
          markdown: crawl.homepage.markdown,
          fetched_at: fetchedAt,
        }
      : null,
    ...(crawl?.additionalPages || []).map((p) =>
      p?.markdown
        ? { url: p.url || p.metadata?.sourceURL || null, markdown: p.markdown, fetched_at: fetchedAt }
        : null,
    ),
  ].filter(Boolean);
}
