/**
 * Meta Marketing API — Campaign delta-poll fetcher.
 *
 * Returns campaigns whose `updated_time` is greater than a given Unix-seconds
 * bookmark. Used by the strategist's idle-gap delta detector to identify
 * what's changed in the user's Meta account since our last cache stamp.
 *
 * Verified against Meta Marketing API:
 *   - Filter operator GREATER_THAN works on campaign.updated_time
 *   - Value must be Unix seconds (integer)
 *   - Returns 200 OK + empty `data` when nothing changed since the bookmark
 *
 * Fingerprint-only fetch — minimal field set just to detect change. Full
 * refetch (with insights) happens separately when the diff says we should.
 *
 * Source: master research (Singer.io tap-facebook, facebook-nodejs-business-sdk
 * issue #274) + Meta Marketing API filtering docs.
 */

import { createMetaClient } from "@/services/integrations/meta";

/**
 * Fingerprint fields per master plan §CPA-overhaul. Hash these into a
 * per-campaign signature; mismatch against cache = structural change.
 */
export const CAMPAIGN_FINGERPRINT_FIELDS = [
  "id",
  "status",
  "effective_status",
  "objective",
  "daily_budget",
  "lifetime_budget",
  "budget_remaining",
  "special_ad_categories",
  "bid_strategy",
  "is_skadnetwork_attribution",
  // Note: `is_adset_budget_sharing_enabled` is not exposed on /campaigns reads
  // (only on writes) — derive CBO/ABO state from daily_budget vs ad-set
  // daily_budgets when needed.
  "updated_time",
].join(",");

/**
 * @param {string} accessToken
 * @param {string} adAccountId — `act_<id>` form
 * @param {number} sinceUnixSec — Unix seconds; campaigns with updated_time
 *   strictly greater than this are returned
 * @returns {Promise<{ data: Array, paging: object | null }>}
 */
export async function fetchCampaignsUpdatedSince(accessToken, adAccountId, sinceUnixSec) {
  if (!accessToken) throw new Error("accessToken required");
  if (!adAccountId) throw new Error("adAccountId required");
  if (!Number.isFinite(sinceUnixSec)) throw new Error("sinceUnixSec must be a finite number");

  const client = createMetaClient(accessToken);
  const params = {
    fields: CAMPAIGN_FINGERPRINT_FIELDS,
    filtering: JSON.stringify([
      { field: "campaign.updated_time", operator: "GREATER_THAN", value: Math.floor(sinceUnixSec) },
    ]),
    limit: 500,
  };
  const response = await client.request(`/${adAccountId}/campaigns`, { params });
  return {
    data: response.data || [],
    paging: response.paging || null,
  };
}
