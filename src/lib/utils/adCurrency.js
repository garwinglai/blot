/**
 * The ad account's billing currency, alone in a file with no server imports.
 *
 * ⚠️ IT LIVES HERE BECAUSE OF WHAT IMPORTING IT USED TO DRAG ALONG. This is a pure
 * one-line read off an integration row, and it sat in `getMetaIntegration.js` beside
 * `getMetaIntegration()` and `handleMetaError()` — both of which need `getAuthUser()`,
 * which needs `next/headers`. A module is imported whole, so any client component whose
 * chain reached this function pulled the Supabase server client into the browser bundle
 * and failed the build:
 *
 *   LearningNote.jsx ("use client")
 *     -> lib/ads/plan/readPlanLearning.js
 *        -> lib/ads/business/priceCampaign.js
 *           -> lib/ads/business/marketProfile.js   <- wanted only getAdCurrency
 *              -> lib/utils/getMetaIntegration.js
 *                 -> lib/utils/withAuth.js -> services/database/server.js -> next/headers
 *
 * Nine client components broke through that one edge, live 2026-09-23. `marketProfile`
 * is business arithmetic and has no business reaching auth; the fix is the boundary,
 * not a re-route around it. `getMetaIntegration.js` re-exports this so its server-side
 * callers — which take `getMetaIntegration` in the same import anyway — are unchanged.
 */

/**
 * The ad account's billing currency — the unit of EVERY Meta number (spend,
 * budgets, CPA, CPM, spend caps). Captured at connect time by the embedded
 * signup / OAuth callback / account-select routes.
 *
 * Defaults to USD, which is what every formatter assumed before there was a
 * choice, so an integration row predating this reads exactly as it used to.
 *
 * ⚠️ NOT the store currency. A German shop can bill Meta in EUR while its
 * Shopify catalog is priced in USD; product money resolves separately, via
 * getStoreCurrency in @/lib/db/businessEconomics.
 *
 * @param {object|null} integration - A user_integrations row (getMetaIntegration
 *   returns the whole row, so this is always available at its call sites).
 * @returns {string} ISO 4217 code.
 */
export function getAdCurrency(integration) {
  return integration?.metadata?.ad_account_currency || "USD";
}
