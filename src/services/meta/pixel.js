/**
 * Meta Pixel Detection & Sharing Service
 * Detects pixel status and shares pixels to Blot's Business Manager.
 */

import { createMetaClient } from "@/services/integrations";

const ACTIVE_THRESHOLD_HOURS = 48;
const STALE_THRESHOLD_HOURS = 168; // 7 days

/**
 * Fetch all pixels for an ad account.
 * @returns {Promise<Array<{id, name, last_fired_time}>>}
 */
export async function getPixelsForAdAccount(accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  const response = await client.request(`/${adAccountId}/adspixels`, {
    params: { fields: "name,id,last_fired_time,creation_time" },
  });
  return (response.data || []).map((p) => ({
    id: p.id,
    name: p.name,
    last_fired_time: p.last_fired_time || null,
  }));
}

/**
 * Compute pixel status from last_fired_time.
 */
export function computePixelStatus(lastFiredTime) {
  if (!lastFiredTime) return "cold_start";
  const hours = (Date.now() - new Date(lastFiredTime).getTime()) / (1000 * 60 * 60);
  if (hours <= ACTIVE_THRESHOLD_HOURS) return "active";
  if (hours <= STALE_THRESHOLD_HOURS) return "stale";
  return "cold_start";
}

/**
 * Detect pixel status for a Meta ad account.
 * @returns {Promise<"active"|"cold_start"|"stale"|"missing">}
 */
export async function detectPixelStatus(accessToken, adAccountId) {
  try {
    const pixels = await getPixelsForAdAccount(accessToken, adAccountId);
    if (pixels.length === 0) return "missing";

    const firedPixels = pixels
      .filter((p) => p.last_fired_time)
      .sort((a, b) => new Date(b.last_fired_time) - new Date(a.last_fired_time));

    if (firedPixels.length === 0) return "cold_start";
    return computePixelStatus(firedPixels[0].last_fired_time);
  } catch (err) {
    console.error("[Pixel Detection] Failed:", err.message);
    return "missing";
  }
}

/**
 * Share a pixel to Blot's Business Manager.
 * No-op if META_BLOT_BUSINESS_ID is not configured.
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function sharePixelToBlot(accessToken, pixelId) {
  const blotBusinessId = process.env.META_BLOT_BUSINESS_ID;
  if (!blotBusinessId) return { success: false, error: "META_BLOT_BUSINESS_ID not configured" };

  try {
    const client = createMetaClient(accessToken);
    await client.request(`/${pixelId}/agencies`, {
      method: "POST",
      body: {
        business: blotBusinessId,
        permitted_tasks: JSON.stringify(["ANALYZE", "ADVERTISE"]),
      },
    });
    return { success: true };
  } catch (err) {
    console.error("[Pixel Sharing] Failed:", err.message);
    return { success: false, error: err.message };
  }
}
