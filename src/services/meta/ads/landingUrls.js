/**
 * Meta Marketing API — Per-ad landing-URL extraction for relevance matching.
 *
 * Returns a slim summary per ad in an account: { id, adset_id, landing_url,
 * headline, body_snippet }. Drives AI Call A (relevance matcher) — landing
 * URL is the strongest product-match signal in past Meta data.
 *
 * Verified: link_url / title / body are NOT reliably top-level on AdCreative.
 * They live nested inside `object_story_spec.link_data.{link, message, name}`
 * (link_data ads) or `asset_feed_spec.link_urls[]` (DCO / asset-feed ads).
 * The transform falls back through both. Source: facebook-nodejs-business-sdk
 * issue #274; observed in production ad accounts.
 *
 * Used to build the "top ad per ad set" map: for the relevance matcher, we
 * pick the first ad per ad set (most ads in an ad set point to the same
 * product, so first is fine for landing URL purposes).
 */

import { createMetaClient } from "@/services/integrations/meta";
import { AD_READ_STATUSES } from "../statusFilters";

const AD_LANDING_FIELDS = [
  "id",
  "adset_id",
  "campaign_id",
  "name",
  "status",
  "effective_status",
  "creative{id,name,object_story_spec,asset_feed_spec,link_url,title,body,image_hash,video_id,thumbnail_url}",
  "updated_time",
].join(",");

const BODY_SNIPPET_LENGTH = 200;

function extractLandingFromCreative(creative) {
  if (!creative) return { landing_url: null, headline: null, body: null };

  // Prefer object_story_spec.link_data when present — that's where modern
  // link-data ads carry the canonical link/headline/body.
  const linkData = creative.object_story_spec?.link_data;
  if (linkData) {
    const callToActionLink = linkData.call_to_action?.value?.link || null;
    return {
      landing_url: linkData.link || callToActionLink || creative.link_url || null,
      headline: linkData.name || creative.title || null,
      body: linkData.message || creative.body || null,
    };
  }

  // Video data ads — landing URL lives on call_to_action.value.link.
  const videoData = creative.object_story_spec?.video_data;
  if (videoData) {
    return {
      landing_url: videoData.call_to_action?.value?.link || creative.link_url || null,
      headline: videoData.title || creative.title || null,
      body: videoData.message || creative.body || null,
    };
  }

  // Asset feed spec (DCO / Advantage+ creative). Landing URLs live on
  // `link_urls[]` — array of website_url variants. Pick the first.
  const assetFeed = creative.asset_feed_spec;
  if (assetFeed) {
    const firstLink = Array.isArray(assetFeed.link_urls) && assetFeed.link_urls.length > 0
      ? (assetFeed.link_urls[0]?.website_url || null)
      : null;
    const firstTitle = Array.isArray(assetFeed.titles) && assetFeed.titles.length > 0
      ? (assetFeed.titles[0]?.text || null)
      : null;
    const firstBody = Array.isArray(assetFeed.bodies) && assetFeed.bodies.length > 0
      ? (assetFeed.bodies[0]?.text || null)
      : null;
    return {
      landing_url: firstLink || creative.link_url || null,
      headline: firstTitle || creative.title || null,
      body: firstBody || creative.body || null,
    };
  }

  // Last resort — top-level fields. Often null on modern creatives but kept
  // for backward compat with older ad creatives.
  return {
    landing_url: creative.link_url || null,
    headline: creative.title || null,
    body: creative.body || null,
  };
}

function bodySnippet(body) {
  if (!body || typeof body !== "string") return null;
  const trimmed = body.trim();
  if (trimmed.length <= BODY_SNIPPET_LENGTH) return trimmed;
  return trimmed.slice(0, BODY_SNIPPET_LENGTH).trim() + "…";
}

/**
 * Fetch all ads in an ad account with their landing URLs + headline + body
 * snippet. Returns a flat array; caller can index by adset_id.
 *
 * @param {string} accessToken
 * @param {string} adAccountId — `act_<id>` form
 * @param {Object} [options]
 * @param {string[]} [options.effectiveStatus] - narrow to specific statuses
 *   (e.g. ["ACTIVE","PAUSED"]). Omitted = the shared read default, which covers the
 *   live account and leaves archived ads out (services/meta/statusFilters.js).
 * @returns {Promise<Array<{ id, adset_id, campaign_id, status, effective_status,
 *   landing_url, headline, body_snippet, creative_id, image_hash, video_id,
 *   updated_time }>>}
 */
export async function fetchAdLandingsByAccount(accessToken, adAccountId, options = {}) {
  if (!accessToken) throw new Error("accessToken required");
  if (!adAccountId) throw new Error("adAccountId required");

  const client = createMetaClient(accessToken);
  const params = { fields: AD_LANDING_FIELDS, limit: 500 };
  params.effective_status = JSON.stringify(
    Array.isArray(options.effectiveStatus) ? options.effectiveStatus : AD_READ_STATUSES,
  );
  const response = await client.request(`/${adAccountId}/ads`, { params });
  const ads = response.data || [];

  return ads.map((ad) => {
    const { landing_url, headline, body } = extractLandingFromCreative(ad.creative);
    return {
      id: ad.id,
      adset_id: ad.adset_id,
      campaign_id: ad.campaign_id,
      name: ad.name || null,
      status: ad.status || null,
      effective_status: ad.effective_status || null,
      landing_url,
      headline,
      body_snippet: bodySnippet(body),
      creative_id: ad.creative?.id || null,
      image_hash: ad.creative?.image_hash || null,
      video_id: ad.creative?.video_id || null,
      updated_time: ad.updated_time || null,
    };
  });
}

// Exported for unit testing of the creative extraction logic.
export const __test__ = { extractLandingFromCreative, bodySnippet };
