/**
 * Meta Marketing API — Ad set delta-poll fetcher.
 *
 * Returns ad sets whose `updated_time` is greater than a given Unix-seconds
 * bookmark. Filter prefix is `adset.updated_time` for ad-set-level reads.
 *
 * Why we poll this independently of campaigns: Meta's `updated_time` does
 * NOT reliably propagate child→parent (verified via Singer.io tap-facebook's
 * production behavior + Hevo/Fivetran docs). Editing an ad's creative may
 * not bump its parent ad set's or campaign's updated_time, so we must poll
 * each level separately to catch the full surface of changes.
 */

import { createMetaClient } from "@/services/integrations/meta";

export const ADSET_FINGERPRINT_FIELDS = [
  "id",
  "campaign_id",
  "status",
  "effective_status",
  "daily_budget",
  "lifetime_budget",
  "optimization_goal",
  "billing_event",
  "bid_amount",
  "bid_strategy",
  "start_time",
  "end_time",
  "pacing_type",
  "attribution_spec",
  "promoted_object",
  "updated_time",
].join(",");

/**
 * @param {string} accessToken
 * @param {string} adAccountId — `act_<id>` form
 * @param {number} sinceUnixSec
 * @returns {Promise<{ data: Array, paging: object | null }>}
 */
export async function fetchAdsetsUpdatedSince(accessToken, adAccountId, sinceUnixSec) {
  if (!accessToken) throw new Error("accessToken required");
  if (!adAccountId) throw new Error("adAccountId required");
  if (!Number.isFinite(sinceUnixSec)) throw new Error("sinceUnixSec must be a finite number");

  const client = createMetaClient(accessToken);
  const params = {
    fields: ADSET_FINGERPRINT_FIELDS,
    filtering: JSON.stringify([
      { field: "adset.updated_time", operator: "GREATER_THAN", value: Math.floor(sinceUnixSec) },
    ]),
    limit: 500,
  };
  const response = await client.request(`/${adAccountId}/adsets`, { params });
  return {
    data: response.data || [],
    paging: response.paging || null,
  };
}
