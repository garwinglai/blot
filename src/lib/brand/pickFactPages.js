/**
 * Which of a site's own pages hold the facts ads are built from. Pure.
 *
 * ⚠️ PICKED FOR FACTS AND CUSTOMER WORDS, NOT FOR PICTURES OR STORY. The signup crawl chooses
 * pages for product images and the About story, so reviews, pricing, how it works and the FAQ
 * were never read, and those are where a buyer's own words and a business's proof live.
 * Deterministic on purpose: the links are already on the page, and ranking them by what their
 * path and anchor say needs no model.
 */
const WANTED = [
  [/review|testimonial|customer|stories|case-stud|results|love/i, 5],
  [/pricing|price|plans|packages|rates/i, 4],
  [/how-it-works|how|process|features|product|services|what-we-do/i, 3],
  [/faq|questions|help/i, 3],
  [/about|story|team|why/i, 1],
];
const SKIP = /privacy|terms|legal|cookie|cart|checkout|account|login|signin|signup|register|careers|jobs|press|blog\/.+|\.(pdf|jpg|png|zip)$/i;
const LINK = /\[([^\]]{0,80})\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g;

const clean = (u) => u.replace(/[#?].*$/, "").replace(/\/$/, "");

/**
 * @param {string} markdown  a page's raw markdown, links still in it
 * @param {string} baseUrl   the site's address
 * @param {string[]} already pages read before
 * @returns {string[]} up to `max` same-site pages, most useful first
 */
export function pickFactPages(markdown, baseUrl, already = [], max = 4) {
  let origin;
  try { origin = new URL(baseUrl).origin; } catch { return []; }
  const seen = new Set([...already, baseUrl].map((u) => clean(String(u || ""))));
  const scored = new Map();
  for (const [, text, href] of String(markdown || "").matchAll(LINK)) {
    let url;
    try { url = new URL(href, origin); } catch { continue; }
    if (url.origin !== origin) continue;
    const key = clean(url.href);
    if (seen.has(key) || SKIP.test(url.pathname)) continue;
    const said = `${url.pathname} ${text}`;
    const score = WANTED.reduce((best, [re, s]) => (re.test(said) ? Math.max(best, s) : best), 0);
    if (score > (scored.get(key) || 0)) scored.set(key, score);
  }
  return [...scored.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([url]) => url);
}
