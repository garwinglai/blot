/**
 * Clean the markdown Firecrawl hands back, before anything stores or reads it.
 *
 * Scraped markdown is the text of the RENDERED DOM, which is not the same thing
 * as the text a human sees. Anything a page hides with CSS is still in there,
 * and a scraper has no way to know it was hidden. That gap is not cosmetic: this
 * markdown becomes `branding.scraped_pages`, which becomes the copywriter's
 * voice anchors, so a string no visitor has ever seen can end up set in type in
 * a paid ad.
 *
 * Pure — no IO, fully unit-testable.
 */

/**
 * ⚠️ THE ODOMETER. A rolling-number component (components/ui/RollingNumber) draws
 * each digit as a ten-digit strip behind a one-digit window: the strip holds 0-9
 * and CSS translates the right one into view. An invisible "0" in front of each
 * column reserves its width. So `$59/month` reaches the DOM as:
 *
 *   $ 0 0123456789 0 0123456789 /month   →   "$0012345678900123456789/month"
 *
 * and the one piece of information a reader actually gets — that the price is 59
 * — exists nowhere in the text, only in a CSS transform. Unrecoverable from
 * markdown, so there is nothing to repair; the only correct move is to stop the
 * garbage travelling further.
 *
 * Live on blot.dev, and it cost twice in one session (2026-08-15):
 *   1. Blot warned the owner their pricing page was "showing a placeholder
 *      string ($0012345678900123456789/month)" and said it would tank the
 *      campaign. The page was fine. It reported a bug that did not exist, with
 *      total confidence, on the owner's own site.
 *   2. The same snapshot fed ad copy, where a 22-digit run is exactly the kind
 *      of thing a model quietly rounds into a plausible-looking number.
 *
 * No real price is lost by deleting this: prices come from `products.price_cents`,
 * which is authoritative. A scraped page is a VOICE anchor, and a voice anchor
 * has no business carrying figures anyway.
 *
 * The doubled leading zero is what makes the match safe. A font specimen or a
 * keypad graphic prints "0123456789" on its own; only this component prints
 * "00123456789". A currency symbol directly in front belongs to the run and goes
 * with it — left behind alone it reads as a broken price, which is the same false
 * signal one step quieter. Separators are kept inside the run because a formatted
 * number keeps them between the columns they divide ("13,000").
 */
const ODOMETER = /[$£€¥₹]?\s?00123456789(?:[,.\s]?00123456789)*/g;

/**
 * Strip rolling-number odometer artifacts, with any currency symbol that was
 * only ever a prefix to one.
 *
 * @param {string} markdown
 * @returns {string}
 */
export function stripOdometerRuns(markdown) {
  if (typeof markdown !== "string" || !markdown) return markdown;
  return markdown.replace(ODOMETER, "");
}

/**
 * The full normalization pass applied to every scraped page.
 *
 * One entry point on purpose: the next DOM-vs-eye discrepancy we find (screen-
 * reader-only labels, duplicated mobile and desktop nav) belongs here too, and it
 * should not need a second call site wired through the scraper.
 *
 * @param {string} markdown
 * @returns {string}
 */
export function normalizeScrapedMarkdown(markdown) {
  return stripOdometerRuns(markdown);
}
