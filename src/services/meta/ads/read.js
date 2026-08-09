/**
 * Meta Marketing API - Ad read operations (internal)
 */

import { createMetaClient } from "@/services/integrations/meta";
import { AD_READ_STATUSES } from "../statusFilters";
import { AD_FIELDS, CREATIVE_FIELDS, AD_INSIGHTS_FIELDS } from "./fields";
import { transformAd, extractCreativeDetails } from "./transform";

export async function getAds(accessToken, adsetId, options = {}) {
  const client = createMetaClient(accessToken);
  // Archived ads included unless the caller narrows it (see statusFilters.js).
  const params = {
    fields: AD_FIELDS,
    effective_status: JSON.stringify(options.status || AD_READ_STATUSES),
  };

  const response = await client.request(`/${adsetId}/ads`, { params });
  const ads = response.data || [];

  if (options.includeInsights !== false) {
    const adsWithInsights = await Promise.all(
      ads.map(async (ad) => {
        try {
          const insights = await getAdInsights(accessToken, ad.id, {
            datePreset: options.datePreset,
            timeRange: options.timeRange,
          });
          return transformAd(ad, insights);
        } catch (err) {
          console.warn(`[Meta] Failed to fetch insights for ad:`, err.message);
          return transformAd(ad, null);
        }
      })
    );
    return adsWithInsights;
  }
  return ads.map((ad) => transformAd(ad, null));
}

export async function getAdsByCampaign(accessToken, campaignId, options = {}) {
  const client = createMetaClient(accessToken);
  const params = {
    fields: AD_FIELDS,
    effective_status: JSON.stringify(options.status || AD_READ_STATUSES),
  };

  const response = await client.request(`/${campaignId}/ads`, { params });
  const ads = response.data || [];

  if (options.includeInsights !== false) {
    const adsWithInsights = await Promise.all(
      ads.map(async (ad) => {
        try {
          const insights = await getAdInsights(accessToken, ad.id, {
            datePreset: options.datePreset,
            timeRange: options.timeRange,
          });
          return transformAd(ad, insights);
        } catch (err) {
          console.warn(`[Meta] Failed to fetch insights for ad:`, err.message);
          return transformAd(ad, null);
        }
      })
    );
    return adsWithInsights;
  }
  return ads.map((ad) => transformAd(ad, null));
}

export async function getAdsByAccount(accessToken, adAccountId, options = {}) {
  const client = createMetaClient(accessToken);
  const params = {
    fields: AD_FIELDS,
    effective_status: JSON.stringify(options.status || AD_READ_STATUSES),
  };
  const response = await client.request(`/${adAccountId}/ads`, { params });
  return (response.data || []).map((ad) => transformAd(ad, null));
}

export async function getAd(accessToken, adId) {
  const client = createMetaClient(accessToken);
  const ad = await client.request(`/${adId}`, { params: { fields: AD_FIELDS } });
  const insights = await getAdInsights(accessToken, adId);
  let creativeDetails = null;
  if (ad.creative?.id) {
    creativeDetails = await getCreative(accessToken, ad.creative.id);
  }
  return transformAd(ad, insights, creativeDetails);
}

export async function getAdInsights(accessToken, adId, options = {}) {
  const client = createMetaClient(accessToken);
  try {
    const params = { fields: AD_INSIGHTS_FIELDS };
    if (options.timeRange) {
      params.time_range = JSON.stringify({
        since: options.timeRange.since,
        until: options.timeRange.until,
      });
    } else {
      params.date_preset = options.datePreset || "maximum";
    }
    const response = await client.request(`/${adId}/insights`, { params });
    return response.data?.[0] || null;
  } catch (err) {
    if (err.code === 100) return null;
    throw err;
  }
}

export async function getCreative(accessToken, creativeId) {
  const client = createMetaClient(accessToken);
  try {
    const creative = await client.request(`/${creativeId}`, {
      params: { fields: CREATIVE_FIELDS },
    });
    return extractCreativeDetails(creative);
  } catch (err) {
    console.warn(`[Meta] Failed to fetch creative:`, err.message);
    return null;
  }
}

/**
 * Resolve image hashes to full-resolution URLs via the account's adimages library,
 * in ONE call. Advantage+ / carousel creatives reference their frames by hash (not
 * URL), so this recovers real images instead of the 64x64 thumbnail — and a carousel
 * needs all of its frames at once. Returns { [hash]: url }. Best-effort: {} on failure.
 */
export async function getImagesByHashes(accessToken, accountId, hashes = []) {
  const list = [...new Set((hashes || []).filter(Boolean))];
  if (!accountId || !list.length) return {};
  const client = createMetaClient(accessToken);
  const act = String(accountId).startsWith("act_") ? accountId : `act_${accountId}`;
  try {
    const res = await client.request(`/${act}/adimages`, {
      params: { hashes: JSON.stringify(list), fields: "hash,url,permalink_url" },
    });
    const map = {};
    for (const img of res.data || []) {
      if (img.hash) map[img.hash] = img.url || img.permalink_url || null;
    }
    return map;
  } catch (err) {
    console.warn("[Meta] adimages hash lookup failed:", err.message);
    return {};
  }
}

export async function getAdPreviews(accessToken, creativeId, formats = ["DESKTOP_FEED_STANDARD", "MOBILE_FEED_STANDARD", "INSTAGRAM_STANDARD"]) {
  const client = createMetaClient(accessToken);
  try {
    const previews = await Promise.all(
      formats.map(async (format) => {
        try {
          const response = await client.request(`/${creativeId}/previews`, {
            params: { ad_format: format },
          });
          return { format, body: response.data?.[0]?.body || null };
        } catch {
          return { format, body: null };
        }
      })
    );
    return previews.filter((p) => p.body !== null);
  } catch (err) {
    console.warn(`[Meta] Failed to fetch previews:`, err.message);
    return [];
  }
}
