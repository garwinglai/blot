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
 * ## ⚠️ META KEEPS ONLY THE TEXT FROM THE FEED SPEC
 *
 * The first live push with this path landed the wordings and lost the ad's
 * destination and its button. Reading the creative back showed why: Meta had
 * stored `bodies`, `titles`, `descriptions`, `images` and `optimization_type`
 * and **silently dropped `link_urls`, `call_to_action_types` and `ad_formats`**.
 * Under DEGREES_OF_FREEDOM the feed spec supplies the TEXT and `link_data` IS
 * the ad — so the destination and the CTA have to live there, and anything the
 * feed spec says about them is decoration.
 *
 * The owner saw it as an unset Destination radio in Ads Manager, which is a
 * kinder symptom than it sounds: an ad with no button and no link is one nobody
 * can click.
 *
 * ## ⚠️ "OPTIMIZE TEXT PER PERSON" IS NOT THE ROTATION SWITCH
 *
 * It was briefly opted in here on the assumption that it was. Ads Manager
 * describes it plainly and the owner caught it:
 *
 *   "allow text to swap between fields, such as showing your headline as
 *    primary text"
 *
 * That moves copy BETWEEN SLOTS. Blot writes each slot to a different job and a
 * different length — a headline is a ~40-character scroll-stopper, a primary
 * text is a ~200-character hook, payoff, proof and ask. Promoting one into the
 * other's place shows a headline as the whole argument, or a body truncated at
 * 40 characters. That may still win on some ads; it is not free, and it is not
 * the same thing as choosing between wordings the owner approved.
 *
 * Rotation across the supplied bodies and titles is what the feed spec itself
 * does. This feature is extra, and whether to enrol is decided per ad from that
 * ad's own copy — lib/ads/creative/textPlacement.js, which the owner can
 * overrule from the plan's Text placement setting.
 *
 * ⚠️ AND NOT `text_generation`, WHICH SITS BESIDE IT IN THE SAME LIST. That one
 * has Meta WRITE new copy from the ad's own, and it is never enrolled here —
 * rewriting words the owner approved, unasked, is the thing the whole variant
 * pipeline exists to prevent.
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
 * Meta's "Optimize text per person": let it move copy between slots.
 *
 * ⚠️ AT MOST ONE FEATURE IS EVER ENROLLED. The creative carries 82 of them, all
 * defaulting to OPT_OUT, and many would edit the ad — `text_generation` writes
 * new copy, `image_touchups` and `add_text_overlay` change the picture. The owner
 * approved specific words in specific places. Nothing here may add to that list
 * without the same scrutiny.
 */
const textFeatures = (optimizeTextPerPerson) => ({
  creative_features_spec: {
    text_optimizations: { enroll_status: optimizeTextPerPerson ? "OPT_IN" : "OPT_OUT" },
  },
});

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
 * @param {boolean} [p.optimizeTextPerPerson] — let Meta show a headline as primary
 *   text and vice versa. OFF unless the plan decided otherwise: it moves copy
 *   between slots written for different jobs and lengths.
 * @returns {{ objectStorySpec, assetFeedSpec, degreesOfFreedomSpec } | null}
 */
export function buildTextRotationSpec({
  imageHash, imageUrl, pageId, instagramUserId,
  messages, headlines, descriptions, linkUrl, ctaType,
  optimizeTextPerPerson = false,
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
      // ⚠️ THE BUTTON LIVES HERE OR NOWHERE. Meta drops the feed spec's
      // call_to_action_types under DEGREES_OF_FREEDOM, so an ad that omits this
      // ships with no call to action at all — which is what happened on the
      // first live push. Sent EXACTLY as the plan chose it: META_CTAS is pruned
      // to what this field accepts, so what the owner approved in Blot is the
      // button on the ad, with no substitution in between.
      call_to_action: { type: ctaType, value: { link: linkUrl } },
    },
  };
  if (instagramUserId) objectStorySpec.instagram_user_id = instagramUserId;
  // `imageUrl` is accepted for signature compatibility with the other spec
  // builders and deliberately unused — see the hash note above.
  void imageUrl;
  return {
    objectStorySpec,
    assetFeedSpec,
    degreesOfFreedomSpec: textFeatures(optimizeTextPerPerson),
  };
}
