/**
 * Resolve the per-plan AOV override at plan-generation time.
 *
 * Encapsulates the gates that decide whether the user's intake-time pick of
 * a past Meta Sales campaign should actually drive break-even math:
 *
 *   1. The user opted in (`overrideRequest.optIn === true`)
 *   2. They picked a campaign id (`overrideRequest.campaignId`)
 *   3. The new plan is Sales (purchase action_values exist only on Sales)
 *   4. The Meta integration row has an access_token
 *   5. The fresh fetch returns a positive AOV with sample >= 20
 *      (matches the global Shopify cascade threshold — see aovCascade.js)
 *
 * Any failure → null is returned and the plan falls back to the product
 * unit price for AOV. Caller doesn't need to differentiate failure modes.
 *
 * Why a helper: keeps `bulkIntakeController.js` thin and lets us unit-test
 * the gate logic without mocking the full controller (which is large and
 * has many other side-effects).
 *
 * @param {Object} params
 * @param {Object|null} params.overrideRequest — `coreAnswers.historical_data?.aovOverride`
 *   shape: { optIn: boolean, campaignId: string, campaignName?: string }
 * @param {Object|null} params.integration — `user_integrations` row, must
 *   have `access_token` for the fetch to fire.
 * @param {string} params.objective — Meta objective enum (e.g. "OUTCOME_SALES")
 * @param {(token: string, campaignId: string, windowDays: number) => Promise} params.computeCampaignAov
 *   Injected for testability; production callers pass the real
 *   `@/services/meta/aovFromActionValues` export.
 * @param {number} [params.minSample=20] — sample-size floor below which the
 *   override is suppressed. Default matches global cascade.
 * @param {number} [params.windowDays=90] — lookback window for the AOV fetch.
 * @returns {Promise<Object|null>} Override payload ready for buildSalesPlan,
 *   or null when any gate fails.
 */
export async function resolveAovOverrideForPlan({
  overrideRequest,
  integration,
  objective,
  computeCampaignAov,
  minSample = 20,
  windowDays = 90,
}) {
  if (!overrideRequest?.optIn || !overrideRequest?.campaignId) return null;
  if (objective !== "OUTCOME_SALES") return null;
  if (!integration?.access_token) return null;

  let result;
  try {
    result = await computeCampaignAov(integration.access_token, overrideRequest.campaignId, windowDays);
  } catch {
    // computeCampaignAov already returns null on most failures; this catch
    // is a defense-in-depth so a thrown error never poisons plan generation.
    return null;
  }

  if (!result || result.cents <= 0) return null;
  if (result.sample < minSample) return null;

  return {
    cents: result.cents,
    sample: result.sample,
    window_days: result.window_days,
    synced_at: result.synced_at,
    campaign_id: overrideRequest.campaignId,
    campaign_name: overrideRequest.campaignName || overrideRequest.campaignId,
  };
}
