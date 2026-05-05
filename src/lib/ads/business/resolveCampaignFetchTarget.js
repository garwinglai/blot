/**
 * Resolve which ID to use for live Meta API fetches given a route param that
 * could be either:
 *
 *   - A Blot UUID (campaigns table primary key) — could be a true draft (no
 *     meta_campaign_id stored) OR a pushed campaign opened via the DB row
 *     (CampaignsPanel sets the UUID as the click target).
 *   - A Meta numeric ID (string of digits) — when a deep link or external
 *     surface passes the Meta ID directly.
 *
 * The classic bug this resolution avoids: treating "is a UUID" as equivalent
 * to "is a draft" wrongly skipped Meta API fetches for pushed campaigns
 * clicked via their UUID. The fix: a UUID is only a draft when the DB row
 * has no meta_campaign_id. If it has one, resolve UUID → meta_campaign_id
 * and let the live Meta fetch run through the resolved ID.
 *
 * Pure function — no React, no SWR. Deterministic given (campaignId, dbRecord).
 *
 * @param {string} campaignId          — route param, either UUID or Meta numeric ID
 * @param {Object|null} dbRecord       — campaigns table row when one was found by UUID lookup;
 *                                        null when still loading or when input wasn't a UUID
 * @returns {{
 *   isUuid: boolean,           — true when campaignId is in UUID format
 *   metaIdForFetch: string|null, — what to pass to useMetaCampaign / useCampaignHealth.
 *                                  null = skip the Meta fetch (true draft, or UUID+dbRecord still loading)
 *   isDraft: boolean,          — true ONLY when campaign is a UUID with no Meta ID stored.
 *                                  Drives the wizard view vs the live Meta detail view.
 * }}
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function resolveCampaignFetchTarget(campaignId, dbRecord) {
  const isUuid = typeof campaignId === "string" && UUID_RE.test(campaignId);
  if (!isUuid) {
    // Direct Meta numeric ID path — pass through, never a draft.
    return {
      isUuid: false,
      metaIdForFetch: campaignId || null,
      isDraft: false,
    };
  }

  const storedMetaId = dbRecord?.meta_campaign_id || null;
  return {
    isUuid: true,
    metaIdForFetch: storedMetaId,
    // True draft = UUID present, but no Meta ID stored on the DB row. Note
    // that a UUID with `dbRecord === null` (still loading) reads as a draft
    // here — the caller is responsible for gating on a separate isLoading
    // signal so the UI doesn't briefly flash the wizard view before the
    // dbCampaigns SWR query resolves.
    isDraft: !storedMetaId,
  };
}
