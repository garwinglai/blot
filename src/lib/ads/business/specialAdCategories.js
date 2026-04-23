/**
 * Resolve Meta special_ad_categories for a campaign.
 * Thin adapter over industriesMeta.resolveMetaSpecialCategories — the mapping
 * source of truth. Kept as a separate file so call sites that only need this
 * function don't pull the entire industry catalog into their import graph.
 *
 * @see https://developers.facebook.com/docs/marketing-api/special-ad-category
 * @param {{ industry?: string }|null} brandKit - Brand kit (reads .industry)
 * @param {string|null} [subNicheId] - plan_data.sub_niche (from intake, for
 *   the 5 ambiguous industries that need a follow-up to pin the category)
 * @returns {string[]} Meta special_ad_categories array (empty = no restrictions)
 */

import { resolveMetaSpecialCategories } from "@/playbooks/industriesMeta";

export function resolveSpecialAdCategories(brandKit, subNicheId = null) {
  return resolveMetaSpecialCategories(brandKit?.industry || null, subNicheId);
}
