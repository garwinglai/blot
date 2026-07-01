/**
 * pickStyleReference — choose ONE real brand image to use as a STYLE anchor for
 * creative-phase image generation.
 *
 * Why this exists (the source-level anti-slop fix): nano-banana renders the
 * scene against its generic training mean — centered product, soft gradient,
 * stock-photo lighting — unless it is shown what "good" looks like for THIS
 * brand. The brand's own photography (or, failing that, its homepage) already
 * encodes the palette, lighting, and photographic treatment we want the ad to
 * inherit. Passing that image as a STYLE-only reference grounds the look at the
 * source, instead of patching slop with prompt adjectives after the fact.
 *
 * Pure — reads only the already-loaded creative-phase ctx (no IO). Returns a URL
 * string, or null when the brand has no usable visual anchor (generation then
 * falls back to its current text-only style cues — no regression).
 *
 * Priority:
 *   1. A real brand photo asset — not the product being advertised, not a logo.
 *      The truest signal of the brand's lifestyle/photographic aesthetic.
 *   2. The homepage screenshot — universally available for scraped brands. It
 *      carries palette + typographic mood even though it includes page UI; the
 *      instruction tells the model to take only look/feel, never the contents.
 *   3. null — no anchor.
 */
export function pickStyleReference(ctx = {}) {
  const assets = Array.isArray(ctx.assets) ? ctx.assets : [];
  const brandPhoto = assets.find(
    (a) =>
      a?.source_url &&
      !a.is_logo &&
      a.asset_category !== "logo" &&
      a.asset_category !== "product",
  );
  if (brandPhoto?.source_url) return brandPhoto.source_url;

  const homepage = ctx.brand?.visual?.homepage_screenshot_url;
  if (homepage) return homepage;

  return null;
}
