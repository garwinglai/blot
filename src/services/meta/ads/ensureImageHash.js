/**
 * Option B — durable Meta image hashes.
 *
 * Give each launching ad a Meta image_hash so the push references the uploaded bytes, not a
 * URL. A raw picture/asset URL is unreliable — Meta's image downloader fails on
 * signed/expiring/redirecting URLs ("Image Wasn't Downloaded" [3858258]) — while a hash never
 * expires.
 *
 * Lazy by design: uploads at the push (the Meta token is guaranteed there; it may not be at
 * generation time, before the user connects Meta) and only for creatives that actually ship.
 *
 * ⚠️ NOT CACHED ACROSS LAUNCHES. It used to write the hash onto generated_ads, but those rows
 * were wiped and rebuilt on every push, so the cache never survived to the next one. The push
 * now builds its rows in memory (pushRows), so the hash lives on them for this push only.
 *
 * Best-effort per ad: on failure the ad keeps its image_url and the creative builders fall back
 * to picture/url, so a single upload hiccup never blocks a launch. Mutates each ad's metadata in
 * place so the in-flight push reads the fresh hash.
 */

import { uploadAdImage, fetchImageBytes } from "./write";

export async function ensureMetaImageHashes(accessToken, adAccountId, generatedAds) {
  await Promise.all(
    (generatedAds || []).map(async (ad) => {
      if (!ad?.image_url || ad.metadata?.meta_image_hash) return;
      try {
        const hash = await uploadAdImage(accessToken, adAccountId, await fetchImageBytes(ad.image_url));
        ad.metadata = { ...(ad.metadata || {}), meta_image_hash: hash };
      } catch (err) {
        console.warn(`[ensureMetaImageHashes] upload failed for ${ad.id}, falling back to URL:`, err.message);
      }
    }),
  );
}
