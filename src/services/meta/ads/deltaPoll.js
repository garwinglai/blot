/**
 * Meta Marketing API — Ad delta-poll fetcher.
 *
 * Returns ads whose `updated_time` is greater than a given Unix-seconds
 * bookmark. Filter prefix is `ad.updated_time` for ad-level reads.
 *
 * Creative subfields requested for fingerprinting: when a creative is swapped
 * (new image / new video / new copy), Meta assigns a new creative_id. The
 * parent ad's updated_time bumps and the new creative.id mismatches the cache.
 * That's the structural change we want to catch — not the day-to-day spend.
 */

import { createMetaClient } from "@/services/integrations/meta";

export const AD_FINGERPRINT_FIELDS = [
  "id",
  "adset_id",
  "campaign_id",
  "status",
  "effective_status",
  // Creative subfields kept tight — id alone is enough for change-detection
  // (any swap creates a new creative_id). image_hash + video_id give us a
  // deeper diff signal in case Meta reuses an id with new media (rare but
  // observed in some asset_feed_spec cases).
  "creative{id,image_hash,video_id}",
  "updated_time",
].join(",");

/**
 * @param {string} accessToken
 * @param {string} adAccountId — `act_<id>` form
 * @param {number} sinceUnixSec
 * @returns {Promise<{ data: Array, paging: object | null }>}
 */
export async function fetchAdsUpdatedSince(accessToken, adAccountId, sinceUnixSec) {
  if (!accessToken) throw new Error("accessToken required");
  if (!adAccountId) throw new Error("adAccountId required");
  if (!Number.isFinite(sinceUnixSec)) throw new Error("sinceUnixSec must be a finite number");

  const client = createMetaClient(accessToken);
  const params = {
    fields: AD_FINGERPRINT_FIELDS,
    filtering: JSON.stringify([
      { field: "ad.updated_time", operator: "GREATER_THAN", value: Math.floor(sinceUnixSec) },
    ]),
    limit: 500,
  };
  const response = await client.request(`/${adAccountId}/ads`, { params });
  return {
    data: response.data || [],
    paging: response.paging || null,
  };
}
