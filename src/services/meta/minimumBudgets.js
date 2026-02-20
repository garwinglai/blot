/**
 * Meta Minimum Budgets API
 * Fetches account-specific minimums (vary by currency, optimization type).
 * @see https://developers.facebook.com/docs/marketing-api/reference/minimum-budget/
 */

import { createMetaClient } from "@/services/integrations/meta";
import { normalizeAdAccountId } from "./utils";

/**
 * Fetch minimum daily budgets for an ad account.
 * Returns values in account currency (e.g. cents for USD).
 * @param {string} accessToken
 * @param {string} adAccountId - act_XXX format
 * @returns {Promise<{ min_daily_budget_low_freq, min_daily_budget_high_freq, min_daily_budget_imp, min_daily_budget_video_views, currency }|null>}
 */
export async function getMinimumBudgets(accessToken, adAccountId) {
  if (!accessToken || !adAccountId) return null;
  const client = createMetaClient(accessToken);
  const id = normalizeAdAccountId(adAccountId);
  try {
    const data = await client.request(`/${id}/minimumbudgets`);
    return data;
  } catch (err) {
    console.warn("[Meta] Failed to fetch minimum budgets:", err.message);
    return null;
  }
}

/**
 * Map campaign objective to Meta minimum budget field.
 * OUTCOME_LEADS/SALES = conversions (low_freq); TRAFFIC = clicks (high_freq); AWARENESS = imp.
 */
export const OBJECTIVE_TO_MIN_FIELD = {
  OUTCOME_LEADS: "min_daily_budget_low_freq",
  OUTCOME_SALES: "min_daily_budget_low_freq",
  OUTCOME_TRAFFIC: "min_daily_budget_high_freq",
  OUTCOME_ENGAGEMENT: "min_daily_budget_high_freq",
  OUTCOME_AWARENESS: "min_daily_budget_imp",
};
