/**
 * Competitor creative that the owner saved from Ad Library research.
 *
 * ## Why these live in `assets` at all
 *
 * Saving used to write only a `saved_competitor_ads` row, which meant a saved ad
 * was invisible to `@`/`#` in chat — the one place the owner actually wants to
 * point at it ("make me one like this"). Favouriting now also writes an `assets`
 * row so it is taggable like anything else in the library.
 *
 * ## Why the marker is the STORAGE PATH, not a category
 *
 * ⚠️ THIS IS SOMEONE ELSE'S AD. It can be a REFERENCE for a new picture, and it
 * must never become the owner's own ad creative — pushing a competitor's
 * creative to Meta under your own page is a trademark problem and a Meta policy
 * problem, not an untidy library. Dragging a research card into chat was already
 * deliberately reference-only for this reason; writing an assets row reopens the
 * hole, so every surface that binds an asset to an ad filters these out and
 * `isCompetitorReference` is the single predicate they share.
 *
 * The obvious marker would be a new `asset_category`, and that was the first
 * attempt — it fails on a CHECK constraint that allows only
 * logo/product/screenshot/hero/lifestyle/general, and widening it is a schema
 * change. The path is a real signal rather than a workaround: research creative
 * is the ONLY thing written under `<user>/competitor/`, by exactly one function
 * (storeCreativeThumbnail), and that function builds the path from the constant
 * below — so the writer and this check cannot drift apart.
 */

/** The one directory research creative is stored under. Shared with the writer. */
export const COMPETITOR_DIR = "competitor";

const PATH_MARKER = `/${COMPETITOR_DIR}/`;

/**
 * True when an asset row is saved competitor creative.
 *
 * Accepts either casing because some consumers see the raw row (`storage_path`)
 * and some see a transformed one (`storagePath`); missing one is a silent hole.
 *
 * @param {{storage_path?: string, storagePath?: string}|null} asset
 */
export function isCompetitorReference(asset) {
  const path = asset?.storage_path ?? asset?.storagePath;
  return typeof path === "string" && path.includes(PATH_MARKER);
}

/** Everything in `list` that the owner may bind to their own ad. */
export function excludeCompetitorReferences(list) {
  return (Array.isArray(list) ? list : []).filter((a) => !isCompetitorReference(a));
}

/** Postgres `like` pattern matching every competitor path for one user. */
export function competitorPathPattern(userId) {
  return `${userId}${PATH_MARKER}%`;
}
