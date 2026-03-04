/**
 * Meta Pixel Detection Service
 * Detects pixel status for an ad account to drive strategy decisions.
 */

import { createMetaClient } from "@/services/integrations";

const ACTIVE_THRESHOLD_HOURS = 48;
const STALE_THRESHOLD_HOURS = 168; // 7 days

/**
 * Detect pixel status for a Meta ad account.
 * @param {string} accessToken - Meta long-lived access token
 * @param {string} adAccountId - Ad account ID (e.g., "act_123456")
 * @returns {Promise<"active"|"cold_start"|"stale"|"missing">}
 */
export async function detectPixelStatus(accessToken, adAccountId) {
  try {
    const client = createMetaClient(accessToken);
    const response = await client.request(`/${adAccountId}/adspixels`, {
      params: { fields: "name,id,last_fired_time,creation_time" },
    });

    const pixels = response.data || [];
    if (pixels.length === 0) return "missing";

    // Filter pixels with last_fired_time, sort by most recent
    const firedPixels = pixels
      .filter((p) => p.last_fired_time)
      .sort((a, b) => new Date(b.last_fired_time) - new Date(a.last_fired_time));

    if (firedPixels.length === 0) return "cold_start";

    const hoursSinceLastFire =
      (Date.now() - new Date(firedPixels[0].last_fired_time).getTime()) / (1000 * 60 * 60);

    if (hoursSinceLastFire <= ACTIVE_THRESHOLD_HOURS) return "active";
    if (hoursSinceLastFire <= STALE_THRESHOLD_HOURS) return "stale";
    return "cold_start";
  } catch (err) {
    console.error("[Pixel Detection] Failed:", err.message);
    return "missing";
  }
}
