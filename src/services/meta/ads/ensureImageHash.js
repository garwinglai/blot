/**
 * Option B — durable Meta image hashes.
 *
 * Give each generated ad a Meta image_hash, uploaded ONCE and cached on
 * generated_ads.metadata.meta_image_hash, then reused by every consumer (the launch fixed +
 * DCO paths, and the creative refresh). A raw picture/asset URL is unreliable — Meta's image
 * downloader fails on signed/expiring/redirecting URLs ("Image Wasn't Downloaded" [3858258]) —
 * so we upload the bytes and reference the durable hash, which never expires.
 *
 * Lazy by design: uploads at FIRST push (the Meta token is guaranteed there; it may not be at
 * generation time, before the user connects Meta) and only for creatives that actually ship.
 * Once cached, the hash is reused forever — no re-download, no transient URL ever reaches Meta.
 *
 * Best-effort per ad: on failure the ad keeps its image_url and the creative builders fall back
 * to picture/url, so a single upload hiccup never blocks a launch. Mutates each ad's metadata in
 * place so the in-flight push reads the freshly-cached hash without a re-fetch.
 */

import { uploadAdImage, fetchImageBytes } from "./write";

export async function ensureMetaImageHashes(supabase, accessToken, adAccountId, generatedAds) {
  await Promise.all(
    (generatedAds || []).map(async (ad) => {
      if (!ad?.image_url || ad.metadata?.meta_image_hash) return;
      try {
        const hash = await uploadAdImage(accessToken, adAccountId, await fetchImageBytes(ad.image_url));
        const metadata = { ...(ad.metadata || {}), meta_image_hash: hash };
        await supabase.from("generated_ads").update({ metadata }).eq("id", ad.id);
        ad.metadata = metadata;
      } catch (err) {
        console.warn(`[ensureMetaImageHashes] upload failed for ${ad.id}, falling back to URL:`, err.message);
      }
    }),
  );
}
