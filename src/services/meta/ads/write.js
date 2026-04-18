/**
 * Meta Marketing API - Ad write operations (internal)
 */

import { createMetaClient } from "@/services/integrations/meta";
import { getAds, getAdsByCampaign } from "./read";
import { normalizeAdAccountId } from "@/services/meta/utils";

export async function createAd(accessToken, adAccountId, params) {
  const client = createMetaClient(accessToken);
  const accountId = normalizeAdAccountId(adAccountId);
  const body = {
    name: params.name,
    adset_id: params.adsetId,
    status: params.status || "PAUSED",
  };
  if (params.creativeId) {
    body.creative = JSON.stringify({ creative_id: params.creativeId });
  } else if (params.creative && typeof params.creative === "object") {
    body.creative = JSON.stringify(params.creative);
  } else {
    throw new Error("createAd requires creativeId or creative object");
  }
  const res = await client.request(`/${accountId}/ads`, { method: "POST", body });
  return { id: res.id };
}

export async function updateAd(accessToken, adId, updates) {
  const client = createMetaClient(accessToken);
  const body = {};
  if (updates.name != null) body.name = updates.name;
  if (updates.status != null) body.status = updates.status;
  if (Object.keys(body).length === 0) return { success: true };
  await client.request(`/${adId}`, { method: "POST", body });
  return { success: true };
}

export async function copyAd(accessToken, adId, params = {}) {
  const client = createMetaClient(accessToken);
  const body = {};
  if (params.adsetId) body.adset_id = params.adsetId;
  if (params.statusOption) body.status_option = params.statusOption;
  if (params.renamePrefix != null) body.rename_prefix = params.renamePrefix;
  if (params.renameSuffix != null) body.rename_suffix = params.renameSuffix;
  const res = await client.request(`/${adId}/copies`, { method: "POST", body });
  return { copiedAdId: res.copied_ad_id };
}

export async function archiveAd(accessToken, adId) {
  return updateAd(accessToken, adId, { status: "ARCHIVED" });
}

export async function bulkUpdateAds(accessToken, adIds, updates) {
  if (!adIds?.length) return { successCount: 0, failureCount: 0, results: [] };
  const settled = await Promise.allSettled(
    adIds.map((id) => updateAd(accessToken, id, updates).then(() => ({ id, success: true })))
  );
  const results = settled.map((p, i) => {
    if (p.status === "fulfilled") return { id: adIds[i], success: p.value.success };
    return { id: adIds[i], success: false, error: p.reason?.message || String(p.reason) };
  });
  const successCount = results.filter((r) => r.success).length;
  return { successCount, failureCount: results.length - successCount, results };
}

export async function bulkUpdateAdsByAdSet(accessToken, adsetId, updates) {
  const ads = await getAds(accessToken, adsetId, { includeInsights: false });
  const ids = (ads || []).map((a) => a.id).filter(Boolean);
  return bulkUpdateAds(accessToken, ids, updates);
}

export async function bulkUpdateAdsByCampaign(accessToken, campaignId, updates) {
  const ads = await getAdsByCampaign(accessToken, campaignId, { includeInsights: false });
  const ids = (ads || []).map((a) => a.id).filter(Boolean);
  return bulkUpdateAds(accessToken, ids, updates);
}

export async function createCreative(accessToken, adAccountId, params) {
  const client = createMetaClient(accessToken);
  const accountId = normalizeAdAccountId(adAccountId);
  const body = {};
  if (params.name) body.name = params.name;
  if (params.objectStorySpec) {
    body.object_story_spec =
      typeof params.objectStorySpec === "string"
        ? params.objectStorySpec
        : JSON.stringify(params.objectStorySpec);
  }
  // DCO: asset_feed_spec with component arrays (images, headlines, descriptions, CTAs)
  if (params.assetFeedSpec) {
    body.asset_feed_spec =
      typeof params.assetFeedSpec === "string"
        ? params.assetFeedSpec
        : JSON.stringify(params.assetFeedSpec);
  }
  if (params.linkUrl) body.link_url = params.linkUrl;
  if (params.imageHash) body.image_hash = params.imageHash;
  if (!body.object_story_spec && !body.asset_feed_spec) {
    throw new Error("createCreative requires objectStorySpec or assetFeedSpec");
  }
  const res = await client.request(`/${accountId}/adcreatives`, { method: "POST", body });
  return { id: res.id };
}
