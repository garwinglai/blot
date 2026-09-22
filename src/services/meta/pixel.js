/**
 * Meta Pixel Detection & Sharing Service
 * Detects pixel status and shares pixels to Blot's Business Manager.
 */

import { createMetaClient } from "@/services/integrations";

const ACTIVE_THRESHOLD_HOURS = 48;
const STALE_THRESHOLD_HOURS = 168; // 7 days

/**
 * Fetch all pixels for an ad account.
 *
 * IMPORTANT: this edge returns only pixels ASSIGNED to this ad account, not
 * every pixel the user's business owns. A pixel created in Events Manager is
 * owned by the business and stays invisible here until it's assigned to the
 * account. There is no wider lookup available to us: the business-level edges
 * (/{business}/owned_pixels, /{business}/client_pixels) and reading a pixel
 * directly by id both require business_management, which is Standard-access
 * only — live-mode users never carry it. So the UI has to explain the gap
 * instead of us papering over it. See MissingPixelHint.
 *
 * @returns {Promise<Array<{id, name, last_fired_time}>>}
 */
export async function getPixelsForAdAccount(accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  const pixels = [];
  let after = null;

  // Page through. The default page size is 25 — a business with more pixels
  // than that would silently lose the tail.
  do {
    const params = { fields: "name,id,last_fired_time,creation_time", limit: 100 };
    if (after) params.after = after;
    const response = await client.request(`/${adAccountId}/adspixels`, { params });
    for (const p of response.data || []) {
      pixels.push({ id: p.id, name: p.name, last_fired_time: p.last_fired_time || null });
    }
    after = response.paging?.next ? response.paging?.cursors?.after : null;
  } while (after && pixels.length < 500);

  return pixels;
}

/**
 * Compute pixel status from last_fired_time.
 *
 * `now` is injectable so a caller that has already fixed a clock passes the same one in.
 * describePixel does, and without this its status and its "fired today" line were read off
 * two different clocks — the words and the status could say different things.
 */
export function computePixelStatus(lastFiredTime, now = Date.now()) {
  if (!lastFiredTime) return "cold_start";
  const hours = (now - new Date(lastFiredTime).getTime()) / (1000 * 60 * 60);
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
