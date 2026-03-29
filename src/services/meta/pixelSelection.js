/**
 * Pixel Detection + Auto-Share Helper
 * Shared logic used by callback, select-accounts, and select-pixel routes.
 */

import { getPixelsForAdAccount, computePixelStatus, sharePixelToBlot } from "./pixel";

/**
 * Detect pixels on an ad account, auto-select if single, attempt sharing.
 * @returns {Promise<{pixelStatus, pixelId, pixelName, pixelShared, needsPixelSelection, availablePixels}>}
 */
export async function detectAndSharePixel(accessToken, adAccountId) {
  try {
    const pixels = await getPixelsForAdAccount(accessToken, adAccountId);

    if (pixels.length === 0) {
      return { pixelStatus: "missing", pixelId: null, pixelName: null, pixelShared: false, needsPixelSelection: false, availablePixels: [] };
    }

    if (pixels.length === 1) {
      return await selectAndShare(accessToken, pixels[0]);
    }

    // Multiple pixels — pick the best status from the most recently fired
    const sorted = [...pixels].sort((a, b) =>
      new Date(b.last_fired_time || 0) - new Date(a.last_fired_time || 0)
    );
    const bestStatus = computePixelStatus(sorted[0].last_fired_time);

    return {
      pixelStatus: bestStatus,
      pixelId: null,
      pixelName: null,
      pixelShared: false,
      needsPixelSelection: true,
      availablePixels: pixels,
    };
  } catch (err) {
    console.error("[Pixel Selection] Failed:", err.message);
    return { pixelStatus: "missing", pixelId: null, pixelName: null, pixelShared: false, needsPixelSelection: false, availablePixels: [] };
  }
}

/**
 * Select a specific pixel and attempt to share it to Blot.
 */
export async function selectAndShare(accessToken, pixel) {
  const status = computePixelStatus(pixel.last_fired_time);
  const shareResult = await sharePixelToBlot(accessToken, pixel.id);

  return {
    pixelStatus: status,
    pixelId: pixel.id,
    pixelName: pixel.name,
    pixelShared: shareResult.success,
    needsPixelSelection: false,
    availablePixels: [],
  };
}
