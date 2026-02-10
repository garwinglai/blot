/**
 * Meta API — Publish creatives from v2 pipeline.
 *
 * Bridges the v2 pipeline's CreativeResult to Meta Marketing API:
 *   1. Upload image to Meta → get image_hash
 *   2. Create ad creative with the image
 *   3. Create an ad within an existing ad set
 *   4. Store the mapping in Supabase
 *
 * Uses existing services/meta/ functions — no direct API calls here.
 */

import { createCreative, createAd } from "@/services/meta/ads/write";
import { normalizeAdAccountId } from "@/services/meta/utils";
import { createMetaClient } from "@/services/integrations/meta";

/**
 * Upload an image URL to a Meta ad account and get its hash.
 *
 * @param {string} accessToken
 * @param {string} adAccountId
 * @param {string} imageUrl — public URL of the generated ad image
 * @returns {Promise<string>} image hash
 */
async function uploadImageToMeta(accessToken, adAccountId, imageUrl) {
  const client = createMetaClient(accessToken);
  const accountId = normalizeAdAccountId(adAccountId);

  const res = await client.request(`/${accountId}/adimages`, {
    method: "POST",
    body: { url: imageUrl },
  });

  // Response shape: { images: { "filename": { hash: "...", ... } } }
  const images = res?.images;
  if (images) {
    const firstKey = Object.keys(images)[0];
    if (firstKey && images[firstKey].hash) {
      return images[firstKey].hash;
    }
  }

  throw new Error("Failed to extract image hash from Meta upload response");
}

/**
 * Publish a v2 creative to Meta.
 *
 * @param {Object} opts
 * @param {string} opts.accessToken
 * @param {string} opts.adAccountId
 * @param {string} opts.adSetId — the ad set to attach the ad to
 * @param {string} opts.pageId — Facebook page ID
 * @param {string} opts.imageUrl — public URL of the generated image
 * @param {string} opts.headline — ad headline (for link ads)
 * @param {string} opts.body — ad body text
 * @param {string} opts.linkUrl — destination URL
 * @param {string} opts.callToAction — e.g. "SHOP_NOW", "LEARN_MORE"
 * @param {string} [opts.name] — ad name in Meta
 * @param {Object} supabase
 * @param {string} generatedAdId — our generated_ads row ID
 * @returns {Promise<{ adCreativeId: string, adId: string }>}
 */
export async function publishCreativeToMeta({
  accessToken,
  adAccountId,
  adSetId,
  pageId,
  imageUrl,
  headline,
  body: bodyText,
  linkUrl,
  callToAction = "LEARN_MORE",
  name,
}, supabase, generatedAdId) {

  console.log(`[Meta Publish] Uploading image for ad ${generatedAdId}...`);

  // 1. Upload image to Meta
  const imageHash = await uploadImageToMeta(accessToken, adAccountId, imageUrl);
  console.log(`[Meta Publish] Image hash: ${imageHash}`);

  // 2. Create ad creative
  const creative = await createCreative(accessToken, adAccountId, {
    name: name || `Blot v2 — ${generatedAdId.slice(0, 8)}`,
    objectStorySpec: {
      page_id: pageId,
      link_data: {
        image_hash: imageHash,
        link: linkUrl,
        message: bodyText || "",
        name: headline || "",
        call_to_action: {
          type: callToAction,
          value: { link: linkUrl },
        },
      },
    },
  });

  console.log(`[Meta Publish] Creative: ${creative.id}`);

  // 3. Create ad
  const ad = await createAd(accessToken, adAccountId, {
    name: name || `Blot v2 — ${generatedAdId.slice(0, 8)}`,
    adsetId: adSetId,
    creativeId: creative.id,
    status: "PAUSED", // Always start paused — user activates
  });

  console.log(`[Meta Publish] Ad: ${ad.id}`);

  // 4. Store mapping in Supabase
  if (supabase && generatedAdId) {
    await supabase
      .from("generated_ads")
      .update({
        metadata: {
          meta_image_hash: imageHash,
          meta_creative_id: creative.id,
          meta_ad_id: ad.id,
          meta_adset_id: adSetId,
          published_at: new Date().toISOString(),
        },
        status: "exported",
      })
      .eq("id", generatedAdId);
  }

  return {
    adCreativeId: creative.id,
    adId: ad.id,
    imageHash,
  };
}
