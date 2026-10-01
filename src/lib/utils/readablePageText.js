/**
 * Crawled markdown as the text a visitor actually reads. Pure.
 *
 * Shared by the brand-kit feedstock read and the campaign's page section, so a page reaches
 * every prompt stripped the same way before anything caps it.
 */
/**
 * Markdown images and links, including the multi-line ones Firecrawl emits for
 * a card whose whole tile is a link. Written to tolerate one level of nested
 * parentheses in a URL, which product URLs do contain.
 */
const MARKDOWN_IMAGE = /!\[[^\]]*\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g;
const MARKDOWN_LINK = /\[([\s\S]*?)\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g;

/**
 * One page's markdown as the sentences a reader would actually see.
 *
 * Three passes, each earning its place on real crawls (see PAGE_CHAR_CAP):
 *   - images go entirely, alt text included. A collection page is mostly
 *     `![Model wearing The Point III in Cherry.](https://cdn.shopify.com/...)`
 *     and the URL is pure token cost with nothing to extract from it.
 *   - links keep their LABEL and lose their target. "SHOP NEW CLOGS" is worth
 *     reading; the href behind it is not.
 *   - repeated lines collapse. The promo banner, nav and footer repeat several
 *     times within a single page and identically across every page of a site.
 *
 * ⚠️ IT MUST NOT DROP SHORT LINES WHOLESALE. Headlines are short, and headlines
 * are where a brand's voice actually lives — "CELEBRATE FLAVOR®" is four words
 * and it is the single best voice example snacks.com has.
 */
export function readablePageText(markdown) {
  const stripped = String(markdown || "")
    .replace(MARKDOWN_IMAGE, " ")
    .replace(MARKDOWN_LINK, "$1");

  const seen = new Set();
  const lines = [];
  for (const raw of stripped.split("\n")) {
    const text = raw.replace(/\\/g, "").replace(/\s+/g, " ").trim();
    // Two characters or fewer is punctuation left behind by a stripped link,
    // not a sentence. A bare URL is what an unlinked asset path leaves.
    if (text.length < 3 || /^https?:\/\//.test(text)) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(text);
  }
  return lines.join("\n");
}
