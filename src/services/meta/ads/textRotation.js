/**
 * Shipping several wordings of one ad's copy to Meta.
 *
 * Meta accepts up to 5 bodies, 5 titles and 5 descriptions on a single creative
 * via `asset_feed_spec`, and picks between them per impression for the life of
 * the ad. `object_story_spec` — the shape the fixed push has always used —
 * carries exactly one of each, so an ad built that way can only ever say its
 * copy one way.
 *
 * ⚠️ THE PICTURE DOES NOT ROTATE HERE, AND THAT IS THE WHOLE POINT. One image,
 * one angle, several wordings. Pooling images too is Dynamic Creative, and it
 * would make "which angle won" unanswerable for the analyzer — see
 * lib/ads/creative/copyVariants.js for the full reasoning.
 *
 * ## ⚠️⚠️ DORMANT, AND META IS WHY
 *
 * Shipped 2026-08-19, and the first real launch failed on it:
 *
 *   Cannot Create Dynamic Creative ad In Non-Dynamic Creative Ad Set:
 *   Dynamic Creative ads can only be created under Dynamic Creative Ad Sets.
 *
 * More than ONE body or title in an asset_feed_spec IS Dynamic Creative to
 * Meta, and it requires `is_dynamic_creative: true` on the ad set. The research
 * that preceded this file got that wrong, misled by placement customization —
 * which ships an asset_feed_spec to a perfectly ordinary ad set and works,
 * because it carries exactly one of each text. Its own header says so. One is
 * the whole difference.
 *
 * And the flag is not free: **a Dynamic Creative ad set may contain exactly one
 * ad**. Blot runs one ad per ANGLE inside one ad set, so turning it on means one
 * ad set per angle — three budgets fighting for three separate learning phases
 * on a campaign that already struggles to exit one. Meta is forcing a choice:
 *
 *   many angles in one ad set, one wording each   ← what Blot does
 *   one ad per ad set, many wordings              ← Dynamic Creative
 *
 * So this stays built, tested and OFF, behind an explicit flag rather than an
 * accident of how many strings a caller passed. The wordings are still written,
 * still shown, and still the owner's to choose between — only the automatic
 * rotation is gone.
 *
 * Pure — takes resolved values, returns the spec. No network.
 */

/** Meta's cap per text field on asset_feed_spec. */
const MAX_TEXTS = 5;

/**
 * Coerce a string or an array of strings into Meta's `[{ text }]` asset shape,
 * trimmed, de-duplicated and capped. Returns [] when there is nothing to send.
 */
export function textAssets(value) {
  const list = Array.isArray(value) ? value : [value];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push({ text });
    if (out.length >= MAX_TEXTS) break;
  }
  return out;
}

/**
 * A single-image creative that rotates its copy.
 *
 * Returns null when there is nothing to rotate (one body and one title), so the
 * caller keeps using the plain `object_story_spec` path — an asset_feed_spec
 * with one of everything is strictly more moving parts for identical delivery.
 *
 * @param {Object} p
 * @param {string} [p.imageHash]  Durable Meta image hash. Preferred over the URL.
 * @param {string} [p.imageUrl]   Fallback when no hash has been cached yet.
 * @param {string} p.pageId
 * @param {string} [p.instagramUserId] Gives IG placements an identity. Harmless when null.
 * @param {string[]} p.messages   Primary texts, the approved one first.
 * @param {string[]} p.headlines  Headlines, the approved one first.
 * @param {string|string[]} [p.descriptions]
 * @param {string} p.linkUrl      Destination, UTMs already appended.
 * @param {string} p.ctaType
 * @param {boolean} p.adSetIsDynamicCreative — the ad set carries is_dynamic_creative.
 *   REQUIRED and never inferred: Meta rejects a multi-text creative on an ordinary ad
 *   set outright, and an ad set that has it holds exactly one ad.
 * @returns {{ objectStorySpec: Object, assetFeedSpec: Object } | null}
 */
export function buildTextRotationSpec({
  imageHash, imageUrl, pageId, instagramUserId,
  messages, headlines, descriptions, linkUrl, ctaType,
  adSetIsDynamicCreative = false,
}) {
  // ⚠️ THE GATE IS THE AD SET, NOT THE COUNT. Deciding from "did the caller pass
  // more than one string" is exactly how the failed launch happened: the copy
  // arrived as an array and the spec quietly became a Dynamic Creative ad
  // underneath an ad set that could not hold one.
  if (!adSetIsDynamicCreative) return null;
  if (!pageId || (!imageHash && !imageUrl)) return null;

  const bodies = textAssets(messages);
  const titles = textAssets(headlines);
  if (bodies.length === 0 || titles.length === 0) return null;
  if (bodies.length === 1 && titles.length === 1) return null;

  const assetFeedSpec = {
    images: [imageHash ? { hash: imageHash } : { url: imageUrl }],
    bodies,
    titles,
    link_urls: [{ website_url: linkUrl }],
    call_to_action_types: [ctaType],
    ad_formats: ["SINGLE_IMAGE"],
  };
  const descs = textAssets(descriptions);
  if (descs.length) assetFeedSpec.descriptions = descs;

  const objectStorySpec = { page_id: pageId };
  if (instagramUserId) objectStorySpec.instagram_user_id = instagramUserId;
  return { objectStorySpec, assetFeedSpec };
}
