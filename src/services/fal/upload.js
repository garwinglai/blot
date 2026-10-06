import { getFalClient } from "./client";

/**
 * Upload a data URL (or Blob) to Fal storage and return its public URL. Fal
 * can't fetch a data URL, so routes that receive one (the canvas edit's
 * composite source and brush-marked copy) upload it here first.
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
  // The upload drops its socket now and then ("other side closed", EPIPE),
  // and a single drop fails the whole edit before the model ever runs. A fresh
  // try almost always lands.
  for (let attempt = 1; ; attempt++) {
    try {
      return await fal.storage.upload(blob);
    } catch (e) {
      if (attempt >= 3) throw e;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}
