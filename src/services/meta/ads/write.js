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
  // Point the SAME ad at a different creative. This is how Ads Manager edits an ad's copy:
  // the ad keeps its id, its history and its social proof, and Meta re-reviews it.
  if (updates.creativeId != null) body.creative = JSON.stringify({ creative_id: updates.creativeId });
  if (Object.keys(body).length === 0) return { success: true };
  await client.request(`/${adId}`, { method: "POST", body });
  return { success: true };
}

/**
 * Read one ad's creative in full, including the story spec its copy lives in.
 *
 * ⚠️ THE AD'S OWN `creative` FIELD IS A STUB. Asking for an ad returns { id } for its
 * creative unless the fields are named inside the brackets, and an edit built off a stub
 * would create a creative with nothing but the changed line in it.
 */
export async function getAdCreative(accessToken, adId) {
  const client = createMetaClient(accessToken);
  const ad = await client.request(`/${adId}`, {
    params: { fields: "id,name,account_id,creative{id,name,object_story_spec,asset_feed_spec,url_tags,degrees_of_freedom_spec}" },
  });
  // ⚠️ THE AD'S OWN ACCOUNT TRAVELS WITH IT. A replacement creative has to be created on the
  // account the ad lives on, and an owner running more than one account is not necessarily
  // looking at their default (see the multi-account model). Creating it on the wrong account
  // and attaching it here is rejected by Meta.
  return ad?.creative ? { ...ad.creative, account_id: ad.account_id || null } : null;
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
export function buildLinkAdSpec({ pageId, igUserId, imageUrl, imageHash, link, message, headline, description, ctaType, leadFormId, displayLink }) {
  // No link and no form: an awareness or engagement ad Meta runs on the ad itself. A link ad
  // needs a link, so it goes out as a photo post with the primary text as its caption.
  if (!link && !leadFormId) {
    return {
      page_id: pageId,
      ...(igUserId && { instagram_user_id: igUserId }),
      photo_data: { ...(imageHash ? { image_hash: imageHash } : { url: imageUrl }), ...(message && { caption: message }) },
    };
  }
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
      /**
       * The display link — the address PRINTED on the ad, while the click still goes to
       * `link`. Meta names it `caption` here.
       *
       * ⚠️ OMITTED WHEN EMPTY, NEVER SENT BLANK. Absent, Meta prints the destination's own
       * domain, which is the right answer for nearly every ad; an empty string is a caption
       * that says nothing and replaces a good default with a gap under the headline.
       */
      ...(displayLink && { caption: displayLink }),
      ...(callToAction && { call_to_action: callToAction }),
    },
  };
}

/**
 * The carousel object_story_spec. Cards ride `link_data.child_attachments[]`,
 * each { image_hash, link, name (headline), description, call_to_action }. The
 * shared primary text is `link_data.message`; the top-level `link` is the
 * default destination for any card that doesn't set its own.
 *
 * The caller resolves each card's durable `imageHash` (via uploadAdImage) and
 * its per-card link before calling — this stays a pure spec builder, mirroring
 * buildLinkAdSpec. Meta requires 2–10 cards; the caller enforces the count.
 *
 * `multiShareOptimized` defaults true (Meta reorders cards by predicted
 * performance — the recommended default); pass false to preserve the strategist's
 * exact card order when sequence carries the story.
 */
export function buildCarouselAdSpec({
  pageId,
  igUserId,
  link,
  message,
  ctaType,
  cards,
  multiShareOptimized = true,
  multiShareEndCard = true,
}) {
  const childAttachments = (cards || [])
    .filter((c) => c?.imageHash)
    .map((c) => {
      const cardLink = c.link || link;
      const cardCta = c.ctaType || ctaType;
      return {
        image_hash: c.imageHash,
        ...(cardLink && { link: cardLink }),
        ...(c.headline && { name: c.headline }),
        ...(c.description && { description: c.description }),
        ...(cardLink && cardCta && { call_to_action: { type: cardCta, value: { link: cardLink } } }),
      };
    });
  return {
    page_id: pageId,
    ...(igUserId && { instagram_user_id: igUserId }),
    link_data: {
      link: link || undefined,
      message,
      child_attachments: childAttachments,
      multi_share_optimized: multiShareOptimized,
      multi_share_end_card: multiShareEndCard,
    },
  };
}

/**
 * The video object_story_spec. A video creative rides `video_data` (not
 * link_data): `video_id` is the processed Meta video, and a thumbnail is
 * REQUIRED — Meta rejects a video creative with no `image_url`/`image_hash`.
 * video_data names its fields differently from link_data: `title` is the
 * headline, `link_description` is the supporting line, `message` the body.
 *
 * Pure spec builder (mirrors buildLinkAdSpec / buildCarouselAdSpec). The caller
 * resolves the processed videoId + thumbnail first. Instant-form lead ads carry
 * the form on the CTA, same as the link path.
 */
export function buildVideoAdSpec({ pageId, igUserId, videoId, imageUrl, imageHash, link, message, headline, description, ctaType, leadFormId }) {
  const callToAction = leadFormId
    ? { type: ctaType || "SIGN_UP", value: { lead_gen_form_id: leadFormId, ...(link && { link }) } }
    : (link && ctaType ? { type: ctaType, value: { link } } : null);
  return {
    page_id: pageId,
    ...(igUserId && { instagram_user_id: igUserId }),
    video_data: {
      video_id: videoId,
      ...(imageHash ? { image_hash: imageHash } : imageUrl ? { image_url: imageUrl } : {}),
      message,
      ...(headline && { title: headline }),
      ...(description && { link_description: description }),
      ...(callToAction && { call_to_action: callToAction }),
    },
  };
}

/**
 * Upload a video to the account's Meta video library and wait for it to finish
 * processing. Uses `file_url` (Meta fetches the hosted clip) — no multipart
 * upload. Meta processes asynchronously, so we poll `status.video_status` until
 * `ready`; a video creative built against a still-`processing` video fails. The
 * timeout is bounded so we stay inside the Vercel function ceiling.
 */
export async function uploadAdVideo(accessToken, adAccountId, videoUrl, { pollMs = 3000, timeoutMs = 240_000 } = {}) {
  const client = createMetaClient(accessToken);
  const accountId = normalizeAdAccountId(adAccountId);
  const res = await client.request(`/${accountId}/advideos`, { method: "POST", body: { file_url: videoUrl } });
  const videoId = res.id;
  if (!videoId) throw new Error("Video upload to Meta returned no id.");

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const info = await client.request(`/${videoId}`, { params: { fields: "status" } });
    const state = info?.status?.video_status;
    if (state === "ready") return { videoId };
    if (state === "error") throw new Error("Meta couldn't process this video.");
    await new Promise((r) => setTimeout(r, pollMs));
  }
  throw new Error("Meta video processing timed out. Try a shorter or smaller clip.");
}

/**
 * Meta auto-generates thumbnails once a video is processed. Return the preferred
 * one's Meta-hosted URI (reliable for Meta to fetch, unlike a signed URL), for
 * use as video_data.image_url. Null when none are available yet.
 */
export async function fetchVideoThumbnail(accessToken, videoId) {
  const client = createMetaClient(accessToken);
  const res = await client.request(`/${videoId}/thumbnails`, { params: { fields: "uri,is_preferred" } });
  const thumbs = res?.data || [];
  const preferred = thumbs.find((t) => t.is_preferred) || thumbs[0];
  return preferred?.uri || null;
}

/**
 * Add a video ad (new creative) to an EXISTING ad set — the video analog of
 * addCreativeToAdSet. Uploads + waits for the video, resolves a thumbnail, then
 * reuses buildVideoAdSpec + createCreative + createAd. Created PAUSED by default.
 */
export async function addVideoToAdSet(accessToken, adAccountId, params) {
  const { adSetId, videoUrl, thumbnailUrl, message, headline, description, link, ctaType, pageId, igUserId, name, status } = params;
  if (!adSetId) throw new Error("addVideoToAdSet requires adSetId");
  if (!videoUrl) throw new Error("addVideoToAdSet requires videoUrl");
  if (!pageId) throw new Error("addVideoToAdSet requires pageId");

  const { videoId } = await uploadAdVideo(accessToken, adAccountId, videoUrl);
  const imageUrl = thumbnailUrl || (await fetchVideoThumbnail(accessToken, videoId));
  const objectStorySpec = buildVideoAdSpec({ pageId, igUserId, videoId, imageUrl, link, message, headline, description, ctaType });
  const creative = await createCreative(accessToken, adAccountId, {
    name: name ? `${name} — video` : "Video creative",
    objectStorySpec,
  });
  const ad = await createAd(accessToken, adAccountId, {
    name: name || headline || "Video ad",
    adsetId: adSetId,
    creativeId: creative.id,
    status: status || "PAUSED",
  });
  return { adId: ad.id, creativeId: creative.id };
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

/**
 * Add a carousel ad (new creative) to an EXISTING ad set — the carousel analog
 * of addCreativeToAdSet. Uploads each card's image to a durable Meta hash IN
 * ORDER, then reuses buildCarouselAdSpec + createCreative + createAd. Created
 * PAUSED by default. Caller resolves pageId/igUserId/link/ctaType (per-card
 * link/ctaType optional on each card).
 */
export async function addCarouselToAdSet(accessToken, adAccountId, params) {
  const { adSetId, cards, message, link, ctaType, pageId, igUserId, name, status } = params;
  if (!adSetId) throw new Error("addCarouselToAdSet requires adSetId");
  if (!pageId) throw new Error("addCarouselToAdSet requires pageId");
  if (!Array.isArray(cards) || cards.length < 2) {
    throw new Error("addCarouselToAdSet requires at least 2 cards");
  }

  // Upload each card's image to a durable hash, preserving card order.
  const resolved = [];
  for (const c of cards) {
    if (!c?.imageUrl) throw new Error("each carousel card requires imageUrl");
    const imageHash = await uploadAdImage(accessToken, adAccountId, await fetchImageBytes(c.imageUrl));
    resolved.push({
      imageHash,
      headline: c.headline,
      description: c.description,
      link: c.link,
      ctaType: c.ctaType,
    });
  }

  const objectStorySpec = buildCarouselAdSpec({ pageId, igUserId, link, message, ctaType, cards: resolved });
  const creative = await createCreative(accessToken, adAccountId, {
    name: name ? `${name} — carousel` : "Carousel creative",
    objectStorySpec,
  });
  const ad = await createAd(accessToken, adAccountId, {
    name: name || "Carousel ad",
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
  /**
   * Which Advantage+ creative features this ad opts into.
   *
   * ⚠️ THE ROTATION LIVES HERE, NOT IN THE FEED SPEC. An ad can hold five bodies
   * and five titles and still serve one of each — Ads Manager shows it as
   * "Optimize text per person: Disabled" — because every one of Meta's 82
   * creative features defaults to OPT_OUT. Storing the wordings and rotating
   * them are two different things, and the first live push did only the first.
   */
  if (params.degreesOfFreedomSpec) {
    body.degrees_of_freedom_spec =
      typeof params.degreesOfFreedomSpec === "string"
        ? params.degreesOfFreedomSpec
        : JSON.stringify(params.degreesOfFreedomSpec);
  }
  /**
   * Tracking (UTMs). Meta merges this into whichever URL the person clicks, and
   * Ads Manager reads and writes it as Tracking → URL parameters. It has to be
   * a bare query string — see buildUrlTags, which is the only thing that should
   * be producing this value.
   */
  if (params.urlTags) body.url_tags = params.urlTags;
  if (params.linkUrl) body.link_url = params.linkUrl;
  if (params.imageHash) body.image_hash = params.imageHash;
  if (!body.object_story_spec && !body.asset_feed_spec) {
    throw new Error("createCreative requires objectStorySpec or assetFeedSpec");
  }
  const res = await client.request(`/${accountId}/adcreatives`, { method: "POST", body });
  return { id: res.id };
}
