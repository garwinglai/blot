/**
 * Three readings of the same palette, in order of how much they can be trusted.
 *
 * ⚠️ WRITTEN TWICE UNTIL NOW — `mergeColors` in analyzeBrandFromUrl and
 * `mergeExtractedColors` in api/brand-kit/import — with the same rule, the same
 * two bug fixes applied to both by hand, and nothing keeping them honest. The
 * pre-signup panel and the signed-in brand kit disagreeing about a brand's own
 * colours is the kind of thing an owner notices immediately.
 *
 * ⚠️ THE LOGO OUTRANKS THE STYLESHEET, AND THAT IS A CORRECTION. Firecrawl's
 * CSS-extracted colours used to win outright on the reasoning that measured
 * beats guessed. They are measured — just not measured off anything the owner
 * chose. The most-declared colour on a Shopify or Squarespace site is a theme
 * default, a link blue or the near-black of body text, and it came back wrong
 * for a lot of accounts (owner's call 2026-09-10). The logo is the one asset on
 * the site whose colours are definitely deliberate, and paletteFromLogoUrl
 * counts its actual pixels.
 *
 * ⚠️ THE STYLESHEET IS STILL SECOND, NOT DELETED. Plenty of logos are a
 * monochrome wordmark and hold no colour at all; paletteFromLogoUrl returns []
 * for those rather than inventing one, and this falls straight through to the
 * behaviour it had before. The model stays last, filling gaps only.
 */

/** Case and hash insensitive, so "#C8102E" and "c8102e" are one colour. */
const normHex = (c) => String(c).toLowerCase().replace("#", "");

export function mergeBrandColors(logoColors, firecrawlColors, aiColors) {
  /**
   * ⚠️ THE MEASURED COLOURS ARE DEDUPED, AND THEY WERE THE ONE LIST THAT WAS
   * NOT. The loop below has always skipped a repeat of a colour it already
   * holds; this took Firecrawl's primary, secondary and accent on trust — and a
   * brand whose primary IS its secondary (lululemon, #C8102E for both) produced
   * a two-colour palette of the same colour twice.
   *
   * It crashed rather than looking silly: LeadBrandMarks keys its swatches by
   * hex, so React got two children with the key `#C8102E` and threw. The panel
   * dedupes defensively too, because rows written before this fix still carry
   * the pair.
   */
  const measured = [];
  for (const c of [
    ...(Array.isArray(logoColors) ? logoColors : []),
    firecrawlColors?.primary,
    firecrawlColors?.secondary,
    firecrawlColors?.accent,
  ]) {
    if (c && !measured.some((m) => normHex(m) === normHex(c))) measured.push(c);
  }
  if (measured.length >= 2) return measured.slice(0, 2);

  const guessed = Array.isArray(aiColors) ? aiColors : [];
  const merged = [...measured];
  for (const color of guessed) {
    if (merged.length >= 2) break;
    if (!color) continue;
    if (!merged.some((c) => normHex(c) === normHex(color))) merged.push(color);
  }
  return merged.length ? merged : guessed.slice(0, 2);
}
