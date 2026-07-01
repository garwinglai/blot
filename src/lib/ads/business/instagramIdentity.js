/**
 * Resolve which Instagram identity an ad push should run under.
 *
 * Meta requires an Instagram identity to serve on IG placements. Three sources,
 * in order of preference:
 *   1. The IG account captured by the Meta Ads connection (embedded signup reads
 *      the Page's linked instagram_business_account → metadata.instagram_id).
 *   2. The separate research "instagram" integration — BUT only when it's linked
 *      to the SAME Facebook Page the ads run from (otherwise it isn't a valid
 *      identity for this ad account, and we ask the user to link it to the Page).
 *   3. None — the business has no real IG. The caller can fall back to a
 *      Page-Backed Instagram Account (created at push time) so IG ads still run
 *      using the Facebook Page's name/photo.
 *
 * Pure + dependency-free: the pre-launch warning and the push both call this so
 * they always agree on what's available. PBIA creation is a live API call and
 * lives in the push, not here.
 *
 * @param {Object} params
 * @param {Object} [params.metaMetadata]        user_integrations.metadata for platform="meta"
 * @param {Object} [params.instagramIntegration] the platform="instagram" row (research integration), or null
 * @param {string} [params.pageId]              the Facebook Page id the ads run from
 * @returns {{ identityId: string|null, source: 'meta_integration'|'instagram_integration'|null, status: 'ok'|'no_ig'|'ig_wrong_page' }}
 */
export function resolveInstagramIdentity({ metaMetadata, instagramIntegration, pageId } = {}) {
  const meta = metaMetadata || {};

  // 1. Real IG captured at Meta-connect time.
  if (meta.instagram_id) {
    return { identityId: String(meta.instagram_id), source: "meta_integration", status: "ok" };
  }

  // 2. The research IG integration — usable only if linked to the ads Page.
  const igMeta = instagramIntegration?.metadata || null;
  if (igMeta) {
    const adsPageId = pageId ? String(pageId) : null;
    // Check the primary account and every account in all_accounts for one whose
    // linked Page matches the ads Page.
    const candidates = [
      { instagram_account_id: igMeta.instagram_account_id, page_id: igMeta.page_id },
      ...(Array.isArray(igMeta.all_accounts) ? igMeta.all_accounts : []),
    ];
    const match = candidates.find(
      (c) => c?.instagram_account_id && adsPageId && String(c.page_id) === adsPageId,
    );
    if (match) {
      return { identityId: String(match.instagram_account_id), source: "instagram_integration", status: "ok" };
    }
    // Connected, but none of its accounts are linked to the ads Page.
    if (igMeta.instagram_account_id) {
      return { identityId: null, source: null, status: "ig_wrong_page" };
    }
  }

  // 3. No Instagram identity available.
  return { identityId: null, source: null, status: "no_ig" };
}
