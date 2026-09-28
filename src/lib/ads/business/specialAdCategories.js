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

/** The values Meta takes today (NONE is the empty list). */
export const META_SPECIAL_AD_CATEGORIES = Object.freeze(["HOUSING", "EMPLOYMENT", "FINANCIAL_PRODUCTS_SERVICES", "ISSUES_ELECTIONS_POLITICS"]);

/** The three that restrict targeting: 18-65+, every gender, a 15-mile radius, no lookalikes, no detailed targeting. */
export const TARGETING_RESTRICTED = Object.freeze(["HOUSING", "EMPLOYMENT", "FINANCIAL_PRODUCTS_SERVICES"]);

/**
 * A stored list, in the values Meta takes today. Plans saved before 2025-01-14's change carry
 * CREDIT, which became FINANCIAL_PRODUCTS_SERVICES, and some carry ONLINE_GAMBLING_AND_GAMING,
 * which was never a category. One bad value fails the whole campaign create.
 */
export function normalizeSpecialAdCategories(list) {
  const mapped = (Array.isArray(list) ? list : []).map((c) => (c === "CREDIT" ? "FINANCIAL_PRODUCTS_SERVICES" : c));
  return [...new Set(mapped.filter((c) => META_SPECIAL_AD_CATEGORIES.includes(c)))];
}
