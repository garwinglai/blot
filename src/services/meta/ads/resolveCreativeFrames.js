/**
 * Resolve a live Meta ad's creative down to the images you can actually LOOK at,
 * plus its real copy.
 *
 * A campaign-level ad fetch returns only a thumbnail (often 64x64) and frequently
 * null copy for post-backed / Advantage+ creatives. Anything that wants to judge the
 * creative — the analyzer's vision pass, or Blot looking at a running ad mid-chat —
 * needs the full frames instead of a postage stamp.
 *
 * Extracted from the analyzer so both readers resolve frames ONE way. Three cases:
 *   - TRUE carousel (link_data.child_attachments with >1 distinct card) → every card
 *   - single image → the first real URL we can find
 *   - hash-only (Advantage+ / flexible creatives reference frames by hash) → resolve
 *     through the account's adimages library
 * Best-effort by design: returns null when the creative can't be read, never throws.
 */

import { getCreative, getImagesByHashes } from "./read";

// The same image is served under many signed URLs; identity is the CDN path.
const baseOf = (u) => String(u).split("?")[0];

function dedupe(arr) {
  const seen = new Set();
  return arr.filter((u) => u && !seen.has(baseOf(u)) && seen.add(baseOf(u)));
}

/**
 * @param {string} accessToken
 * @param {Object} ad — { creativeId, accountId }
 * @param {Object} [options] — { maxFrames, creative }
 *   `creative` short-circuits the fetch when the caller already has the resolved
 *   creative (getAd resolves one on every call) — same result, one less Meta round trip.
 * @returns {Promise<{headline, title, body, cta, frames: string[]} | null>}
 */
export async function resolveCreativeFrames(accessToken, { creativeId, accountId } = {}, options = {}) {
  const maxFrames = options.maxFrames || 4;

  let rich = options.creative || null;
  if (!rich) {
    if (!creativeId) return null;
    rich = await getCreative(accessToken, creativeId).catch(() => null);
  }
  if (!rich) return null;

  const children = rich.objectStorySpec?.link_data?.child_attachments;
  const carouselPics = dedupe(Array.isArray(children) ? children.map((c) => c.picture).filter(Boolean) : []);

  let frames = [];
  if (carouselPics.length > 1) {
    frames = carouselPics;
  } else {
    // A flexible creative can carry several rotated asset_feed_spec images — that's
    // one ad, not a carousel. Send one image, not duplicates dressed up as frames.
    let single =
      rich.imageUrl ||
      rich.objectStorySpec?.link_data?.picture ||
      rich.assetFeedSpec?.images?.find((i) => i.url)?.url ||
      null;
    if (!single) {
      const hash = rich.imageHash || rich.assetFeedSpec?.images?.[0]?.hash || null;
      if (hash && accountId) {
        const map = await getImagesByHashes(accessToken, accountId, [hash]);
        single = map[hash] || null;
      }
    }
    if (single) frames = [single];
  }

  return {
    headline: rich.headline || null,
    title: rich.title || null,
    body: rich.body || null,
    cta: rich.callToActionDisplay || null,
    linkUrl: rich.linkUrl || null,
    // A video creative has no stills, so `frames` is empty by design. The poster frame
    // is still the only thing a reader can actually LOOK at, so hand it back separately
    // — labelled, never mixed into frames, so nobody mistakes it for the whole ad.
    videoId: rich.videoId || null,
    thumbnailUrl: rich.thumbnailUrl || null,
    frames: dedupe(frames).slice(0, maxFrames),
  };
}
