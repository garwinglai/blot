/**
 * Shipping several wordings of one ad's copy to Meta.
 *
 * Meta accepts up to 5 bodies, 5 titles and 5 descriptions on a single creative
 * and picks between them per impression, per person, for the life of the ad. It
 * is not an A/B test that crowns a winner and stops.
 *
 * ## ⚠️ THE FIELD THAT MAKES IT LEGAL: optimization_type
 *
 * A first attempt shipped without it and Meta rejected the whole launch:
 *
 *   Cannot Create Dynamic Creative ad In Non-Dynamic Creative Ad Set
 *
 * An `asset_feed_spec` carrying no `asset_customization_rules` reads to Meta as
 * a **Dynamic Creative** ad, whatever is in it — even one body and one title got
 * that error. Dynamic Creative needs `is_dynamic_creative` on the ad set, and
 * such an ad set holds **exactly one ad**, which would have forced Blot into an
 * ad set per angle.
 *
 * `optimization_type: "DEGREES_OF_FREEDOM"` is the other door. It is the
 * Advantage+ path, it needs no ad-set flag, and an ordinary ad set takes as many
 * of these ads as you like — so one ad per ANGLE, several wordings each, stays
 * exactly as it was.
 *
 * ⚠️ AND IT REQUIRES A CONCRETE `link_data` ON THE OBJECT STORY SPEC. Without one
 * Meta answers "The link field is required", which reads like a missing URL and
 * is really "give me a fallback ad to fall back to". `link_urls` inside the feed
 * spec does NOT satisfy it. That single detail cost three rounds of probing.
 *
 * ## Verified, not researched
 *
 * Every claim above was checked against a live ad account on 2026-08-19 by
 * creating real campaigns, ad sets, creatives and ads (all PAUSED, all deleted
 * afterwards) — because the first version of this file was built on documentation
 * and blog posts that said the opposite, and it failed the owner's launch. What
 * held:
 *
 *   feed spec + customization rules, 1 text   → normal ad set   ✓ (the crops path)
 *   feed spec + customization rules, 3 texts  → creative REJECTED
 *   feed spec, no rules, no optimization_type → normal ad set   ✗ Dynamic Creative
 *   feed spec, no rules, DEGREES_OF_FREEDOM   → normal ad set   ✓
 *   two such ads in ONE normal ad set                           ✓
 *   3 bodies / 3 titles / 2 descriptions read back from Meta    ✓
 *
 * ⚠️ THE ONE THING THAT DOES NOT COMPOSE: multiple wordings and per-placement
 * crops are mutually exclusive. Meta refuses the creative outright — "Multiple
 * bodies assets can not be applied to rule #0". The caller has to choose.
 *
 * ## What still must not happen
 *
 * ⚠️ THE PICTURE DOES NOT ROTATE. One image, one angle, several wordings. Pooling
 * images too would make "which angle won" unanswerable for the analyzer — see
 * lib/ads/creative/copyVariants.js.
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
 * A single-image creative whose COPY rotates.
 *
 * Returns null when there is nothing to rotate (one body and one title), so the
 * caller keeps the plain `object_story_spec` path — a feed spec with one of
 * everything is strictly more moving parts for identical delivery, and it is the
 * shape Meta reads as Dynamic Creative.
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
 * @returns {{ objectStorySpec: Object, assetFeedSpec: Object } | null}
 */
export function buildTextRotationSpec({
  imageHash, imageUrl, pageId, instagramUserId,
  messages, headlines, descriptions, linkUrl, ctaType,
}) {
  if (!pageId || !linkUrl) return null;
  // ⚠️ THE FALLBACK NEEDS A HASH, NOT A URL. link_data.image_hash is the only
  // form Meta accepts there, so an ad whose image has not been hashed yet cannot
  // take this path and falls back to a single wording rather than failing.
  if (!imageHash) return null;

  const bodies = textAssets(messages);
  const titles = textAssets(headlines);
  if (bodies.length === 0 || titles.length === 0) return null;
  if (bodies.length === 1 && titles.length === 1) return null;

  const assetFeedSpec = {
    images: [{ hash: imageHash }],
    bodies,
    titles,
    link_urls: [{ website_url: linkUrl }],
    call_to_action_types: [ctaType],
    ad_formats: ["SINGLE_IMAGE"],
    // ⚠️ WITHOUT THIS THE AD IS DYNAMIC CREATIVE AND THE LAUNCH FAILS. See header.
    optimization_type: "DEGREES_OF_FREEDOM",
  };
  const descs = textAssets(descriptions);
  if (descs.length) assetFeedSpec.descriptions = descs;

  const objectStorySpec = {
    page_id: pageId,
    // ⚠️ REQUIRED BY DEGREES_OF_FREEDOM, and the error for omitting it ("The link
    // field is required") points at the wrong thing entirely. It is the concrete
    // ad Meta falls back to; the lead wording, which is the one the owner approved.
    link_data: {
      link: linkUrl,
      image_hash: imageHash,
      message: bodies[0].text,
      name: titles[0].text,
      ...(descs.length ? { description: descs[0].text } : {}),
      // ⚠️ NO call_to_action HERE, DELIBERATELY. link_data.call_to_action.type
      // takes a NARROWER enum than asset_feed_spec.call_to_action_types — a
      // perfectly valid GET_STARTED is rejected inside link_data — and the feed
      // spec already carries the button. Adding one broke a verified-working
      // shape; the probe that passed never had it.
    },
  };
  if (instagramUserId) objectStorySpec.instagram_user_id = instagramUserId;
  // `imageUrl` is accepted for signature compatibility with the other spec
  // builders and deliberately unused — see the hash note above.
  void imageUrl;
  return { objectStorySpec, assetFeedSpec };
}
