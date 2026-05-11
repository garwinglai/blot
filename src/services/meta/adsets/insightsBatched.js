/**
 * Meta Marketing API — Batched ad-set-level insights.
 *
 * One call returns insights for ALL ad sets in an ad account. Used by the
 * strategist's relevance matcher (AI Call A) to enrich ad sets with their
 * performance numbers without N+1 per-ad-set fetches.
 *
 * Endpoint: /{ad_account_id}/insights?level=adset
 *   - Returns one row per ad set with the requested fields
 *   - Default date_preset is `lifetime` (we explicitly pass `maximum`)
 *   - Returns `[]` (not error) when an ad set has no spend
 *
 * Field set is intentionally tight — we only need what AI Call A reasons
 * about: spend, impressions, link_clicks, conversions, CPM, CTR, CVR, CPA.
 */

import { createMetaClient } from "@/services/integrations/meta";

const ADSET_INSIGHTS_BATCH_FIELDS = [
  "adset_id",
  "campaign_id",
  "spend",
  "impressions",
  "reach",
  "frequency",
  "clicks",
  "inline_link_clicks",
  "ctr",
  "inline_link_click_ctr",
  "cpm",
  "cpc",
  "cost_per_inline_link_click",
  "actions",
  "cost_per_action_type",
  "purchase_roas",
].join(",");

/**
 * Fetch ad-set-level insights for an entire ad account in a single call.
 *
 * @param {string} accessToken
 * @param {string} adAccountId — `act_<id>` form
 * @param {Object} [options]
 * @param {string} [options.datePreset="maximum"] - Meta date_preset value
 * @param {{since: string, until: string}} [options.timeRange] - YYYY-MM-DD;
 *   takes precedence over datePreset when supplied
 * @returns {Promise<Array>} - Raw insights rows (caller indexes by adset_id)
 */
export async function fetchAdsetInsightsBatched(accessToken, adAccountId, options = {}) {
  if (!accessToken) throw new Error("accessToken required");
  if (!adAccountId) throw new Error("adAccountId required");

  const client = createMetaClient(accessToken);
  const params = {
    level: "adset",
    fields: ADSET_INSIGHTS_BATCH_FIELDS,
    limit: 1000, // hard ceiling — pagination if needed
  };
  if (options.timeRange) {
    params.time_range = JSON.stringify({
      since: options.timeRange.since,
      until: options.timeRange.until,
    });
  } else {
    params.date_preset = options.datePreset || "maximum";
  }
  const response = await client.request(`/${adAccountId}/insights`, { params });
  return response.data || [];
}
