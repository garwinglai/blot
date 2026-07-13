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

/**
 * The single-image link-ad object_story_spec. One builder so the launch path and the
 * creative-refresh executor construct the creative identically. Takes an image_hash (durable,
 * preferred) or a picture URL (what the launch path passes). CTA only rides when there's a link.
 */
export function buildLinkAdSpec({ pageId, igUserId, imageUrl, imageHash, link, message, headline, description, ctaType, leadFormId }) {
  // Instant Form lead ads carry the form on the CTA (value.lead_gen_form_id)
  // instead of an external link. Meta still needs a `link` on link_data (it
  // uses the Page as the destination), so keep it — the CTA is what routes the
  // user into the in-ad form. Website ads keep the plain { link } CTA.
  const callToAction = leadFormId
    ? { type: ctaType || "SIGN_UP", value: { lead_gen_form_id: leadFormId, ...(link && { link }) } }
    : (link && ctaType ? { type: ctaType, value: { link } } : null);
  return {
    page_id: pageId,
    ...(igUserId && { instagram_user_id: igUserId }),
    link_data: {
      ...(imageHash ? { image_hash: imageHash } : { picture: imageUrl }),
      link: link || undefined,
      message,
      name: headline,
      ...(description && { description }),
      ...(callToAction && { call_to_action: callToAction }),
    },
  };
}

/** Download an image to bytes for upload. */
export async function fetchImageBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't download the creative image (HTTP ${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Upload image bytes to the account's Meta image library → a durable image_hash. Verified
 * necessary: a raw picture URL is unreliable (Meta's downloader fails on signed/expiring/
 * redirecting URLs), so we upload the bytes and reference the hash, which never expires.
 */
export async function uploadAdImage(accessToken, adAccountId, imageBytes) {
  const client = createMetaClient(accessToken);
  const accountId = normalizeAdAccountId(adAccountId);
  const res = await client.request(`/${accountId}/adimages`, {
    method: "POST",
    body: { bytes: Buffer.from(imageBytes).toString("base64") },
  });
  const hash = res.images ? Object.values(res.images)[0]?.hash : null;
  if (!hash) throw new Error("Image upload to Meta returned no hash.");
  return hash;
}

/**
 * Add a fresh ad (new creative) to an EXISTING ad set — the creative-refresh executor.
 * Uploads the image to Meta (durable hash), then reuses buildLinkAdSpec + createCreative +
 * createAd (the same primitives the launch path runs). Proven Meta territory; created PAUSED
 * by default. The caller resolves pageId/igUserId/link/ctaType (e.g. via fetchPageId + the ad
 * set's existing ad) so this stays a low-level write with no cross-layer imports.
 */
export async function addCreativeToAdSet(accessToken, adAccountId, params) {
  const { adSetId, imageUrl, message, headline, description, link, ctaType, pageId, igUserId, name, status } = params;
  if (!adSetId) throw new Error("addCreativeToAdSet requires adSetId");
  if (!imageUrl) throw new Error("addCreativeToAdSet requires imageUrl");
  if (!pageId) throw new Error("addCreativeToAdSet requires pageId");

  const imageHash = await uploadAdImage(accessToken, adAccountId, await fetchImageBytes(imageUrl));
  const objectStorySpec = buildLinkAdSpec({ pageId, igUserId, imageHash, link, message, headline, description, ctaType });
  const creative = await createCreative(accessToken, adAccountId, {
    name: name ? `${name} — creative` : "Refresh creative",
    objectStorySpec,
  });
  const ad = await createAd(accessToken, adAccountId, {
    name: name || headline || "Refresh ad",
    adsetId: adSetId,
    creativeId: creative.id,
    status: status || "PAUSED",
  });
  return { adId: ad.id, creativeId: creative.id };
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
