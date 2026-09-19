/**
 * Who an ad appears as on a given surface.
 *
 * ⚠️ FACEBOOK AND INSTAGRAM SHOW DIFFERENT ACCOUNTS, AND THE PREVIEWS DREW ONE
 * FOR BOTH. Facebook shows the Page's name and profile picture; Instagram shows
 * the linked account's HANDLE and its picture. So an ad from the Page "Blot AI"
 * reads "Blot AI" on Facebook and "blot.dev" on Instagram — and every preview
 * drew the Page on every surface, which made the owner's Instagram choice
 * invisible on the one screen built to show them their ad.
 *
 * ⚠️ THE HANDLE IS READ, NEVER DERIVED. The carousel used to build one by
 * lowercasing the Page name and deleting its spaces, so "Blot AI" rendered as
 * "blotai" while the real account is "blot.dev" — a username that does not
 * exist, shown as though it were the owner's.
 *
 * One resolver, so the previews stay dumb: each draws whoever it is handed.
 *
 * @param {Object} params
 * @param {"facebook"|"instagram"} params.surface
 * @param {{name: string|null, avatar_url: string|null}} params.page
 * @param {{name: string|null, avatar_url: string|null}|null} [params.instagram]
 * @param {"account"|"page"} [params.instagramMode] The owner's choice — "page"
 *   is Meta's "use Facebook Page", served by a page-backed account, which shows
 *   the Page's name and picture on Instagram too.
 * @returns {{name: string|null, avatar_url: string|null}}
 */
export function advertiserFor({ surface, page, instagram = null, instagramMode = "account" }) {
  const asPage = { name: page?.name || null, avatar_url: page?.avatar_url || null };
  if (surface !== "instagram") return asPage;
  // No linked account is the same outcome as choosing the Page: Meta serves
  // Instagram under the Page either way.
  if (instagramMode === "page" || !instagram?.name) return asPage;
  return {
    name: instagram.name,
    // A linked account almost always has its own picture; the Page's is a
    // better fallback than an empty circle.
    avatar_url: instagram.avatar_url || asPage.avatar_url,
  };
}
