import { getFalClient } from "./client";

/**
 * Upload a data URL (or Blob) to Fal storage and return its public URL. The
 * Canvas studio's Brush produces a mask as a client-side data URL; Fal can't
 * fetch a data URL passed as mask_url, so the edit route uploads it here first.
 *
 * @param {string|Blob} dataUrlOrBlob
 * @returns {Promise<string>} Fal storage URL
 */
export async function uploadToFal(dataUrlOrBlob) {
  const fal = getFalClient();
  const blob =
    typeof dataUrlOrBlob === "string"
      ? await (await fetch(dataUrlOrBlob)).blob()
      : dataUrlOrBlob;
  return fal.storage.upload(blob);
}
