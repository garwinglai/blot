/**
 * Surface attached image URLs to the LLM as plain-text annotations.
 *
 * The model can't see binary uploads — it only reads text. So when a user drops
 * image(s) into chat, we append a "[User attached ...: <url>]" line to the
 * message (and to prior user turns in history) so the LLM has a URL it can pass
 * to image tools (edit_image, edit_image with action remove_background, ...) and to vision.
 *
 * Shared by both chat entry paths (streamHandler + runBlot) so the annotation
 * format stays identical. Pure functions — no IO.
 */

/**
 * Annotate the current user message with its attached image URLs.
 *
 * Leads with the selection NUMBER ("image 1", "image 2", ...) so the user can
 * reference an image by the same number they can see. imageUrls is built in the
 * composer's pick order, persisted in that order as metadata.image_urls, and
 * rendered in that order on the user's own message bubble (UserMessageImages),
 * so position i+1 is exactly the badge they are looking at. Sorting or deduping
 * that array anywhere along the way makes the two sides count differently.
 * Keeps "(@name)" alongside it when present so "@MyProduct" references still
 * resolve. Both reference schemes work off one annotation.
 *
 * @param {string} content
 * @param {string[]} imageUrls — in the composer's pick order (badge order)
 * @param {Array<{url: string, imageName?: string}>} [productImages]
 * @returns {string} content, with an appended annotation if images are present
 */
/**
 * Storage path of a (possibly signed) image URL — the stable identity across
 * re-signing, since signed-URL tokens rotate but the path doesn't. Use it to
 * dedup or match the same image across turns. Falls back to the raw string for
 * non-URLs. Shared by the creative seed resolver and the image-edit context
 * resolver so the "same image?" check isn't reimplemented.
 */
export function storagePathKey(u) {
  try {
    return new URL(u).pathname;
  } catch {
    return u || null;
  }
}

export function annotateMessageWithImages(content, imageUrls, productImages = []) {
  if (!imageUrls?.length) return content;
  let sawAssetId = false;
  let sawReference = false;
  const list = imageUrls
    .map((url, i) => {
      const product = (productImages || []).find((p) => p.url === url);
      // ⚠️ THE NUMBER AND THE NAME ARE DIFFERENT HANDLES AND BOTH ARE NEEDED.
      // The number matches the badge on the bubble the owner is looking at right
      // now, so "make image 2 warmer" lands. The name is what still means this
      // picture ten turns later, when the numbering has restarted several times
      // over — it is the handle the manifest lists. Carrying both is what lets
      // one annotation serve "image 2" and "the logo one".
      const namePart = product?.imageName ? ` "${product.imageName}"` : "";
      // A competitor ad dragged in from Research is stored WITHOUT a library row
      // (see /api/chat/reference-upload), so it has no asset_id to name — say so
      // explicitly. Otherwise the missing [asset <id>] reads as an oversight and
      // the model either invents one or, worse, leaves the reference unmapped.
      if (product?.isReference) {
        sawReference = true;
        return `image ${i + 1}${namePart} [REFERENCE AD from Research — no asset id, map it with source: "reference"]: ${url}`;
      }
      // Surface the library asset_id so campaign build can BIND this exact image
      // to a specific ad (asset_mapping). Uploads carry their asset_id through;
      // @-product references may not, so it's best-effort.
      const idPart = product?.assetId ? ` [asset ${product.assetId}]` : "";
      if (product?.assetId) sawAssetId = true;
      return `image ${i + 1}${namePart}${idPart}: ${url}`;
    })
    .join(", ");
  const hints = [];
  if (sawAssetId) {
    hints.push('The [asset <id>] is how you bind an image to a specific ad when building a campaign — put it in asset_mapping with a `use` (drop_in / replicate / like_this / seed).');
  }
  if (sawReference) {
    hints.push('A REFERENCE AD has no asset id by design — bind it with an asset_mapping entry of source: "reference", asset_id: null, and the `use` the user asked for (replicate to keep its exact layout, like_this to restage in its style). Leaving it out means that ad builds from scratch and the user gets something they did not ask for.');
  }
  const bindHint = hints.length ? ` ${hints.join(" ")}` : "";
  return `${content}\n\n[User attached ${imageUrls.length} image(s). The numbers match the thumbnails on the user's own message, so "image N" means the one labeled "image N" here; the quoted name is what this picture is called for the rest of the conversation: ${list}.${bindHint}]`;
}

/**
 * Enrich conversation history: append image URLs to prior user messages that
 * had images attached, so multi-turn edits ("now make it warmer") can still
 * reference the earlier image. Returns plain { role, content } messages.
 *
 * @param {Array<{role: string, content: string, metadata?: {image_urls?: string[]}}>} history
 * @returns {Array<{role: string, content: string}>}
 */
export function enrichHistoryWithImages(history) {
  return (history || []).map((msg) => {
    if (msg.role !== "user" || !msg.metadata?.image_urls?.length) {
      return { role: msg.role, content: msg.content };
    }
    // Which of these were competitor/reference ads from Research. This is the
    // ONLY place the role survives to a later turn, and it has to: the user
    // shares the reference on one turn and says "build it" on another, so by
    // build time the reference exists only in history. Unmarked, it reads as
    // just another image and the build silently generates from scratch.
    const refs = new Set(msg.metadata.reference_image_urls || []);
    const sawReference = msg.metadata.image_urls.some((url) => refs.has(url));
    /**
     * ⚠️ NAMED, NOT NUMBERED. "image 1" restarts on every message, so numbering
     * history made "the first one I sent" point at whichever message the model
     * happened to read last. The name is stable for the whole conversation and
     * is what the manifest lists, so the two agree.
     */
    const names = Array.isArray(msg.metadata.image_names) ? msg.metadata.image_names : [];
    const imageList = msg.metadata.image_urls
      .map((url, i) => {
        const name = names[i] ? `"${names[i]}"` : `image ${i + 1}`;
        return `${name}${refs.has(url) ? " [REFERENCE AD from Research]" : ""}: ${url}`;
      })
      .join(", ");
    const refHint = sawReference
      ? ' A REFERENCE AD has no library asset id by design. To use one when building a campaign, add an asset_mapping entry with source: "reference" and asset_id: null.'
      : "";
    return { role: msg.role, content: `${msg.content}\n\n[Images attached to this message: ${imageList}.${refHint}]` };
  });
}

/**
 * Find the URL of the most recently generated image in the conversation, so a
 * follow-up like "upscale this" or "now make it warmer" can act on it.
 * Generated images live on assistant messages' metadata.generated_images with
 * durable URLs. Walks history newest-first.
 *
 * @param {Array<{role: string, metadata?: {generated_images?: Array<{url?: string}>}}>} history
 * @returns {string|null}
 */
export function findLatestGeneratedImageUrl(history) {
  for (let i = (history?.length || 0) - 1; i >= 0; i--) {
    const msg = history[i];
    const imgs = msg?.metadata?.generated_images;
    if (msg?.role === "assistant" && Array.isArray(imgs) && imgs.length) {
      const last = imgs[imgs.length - 1];
      if (last?.url) return last.url;
    }
  }
  return null;
}

/**
 * Surface URLs the LLM can pass to image tools but otherwise can't see: the
 * fetchable URLs of #-mentioned library assets, and the last image Blot
 * generated this conversation. Without this, "#-mention an asset and upscale
 * it" or "make the one you just made warmer" have no URL to act on.
 *
 * @param {string} content
 * @param {Object} refs
 * @param {Array<{label?: string, url: string}>} [refs.assets] — #-mentioned assets with URLs
 * @param {Array<{label?: string, url: string}>} [refs.products] — @-mentioned products' images. These are PRODUCT REFERENCE images (for editing/placing the product), NOT creatives the user is supplying.
 * @param {string|null} [refs.latestGeneratedUrl]
 * @returns {string}
 */
export function annotateReferenceableImages(content, { assets = [], products = [], latestGeneratedUrl = null } = {}) {
  const lines = [];
  for (const p of products) {
    if (p?.url) lines.push(`@${p.label || "product"} (product reference image, not a user creative): ${p.url}`);
  }
  for (const a of assets) {
    if (a?.url) lines.push(`#${a.label || "asset"}: ${a.url}`);
  }
  if (latestGeneratedUrl) {
    lines.push(`the ad you just made — the latest creative shown in chat: ${latestGeneratedUrl}`);
  }
  if (!lines.length) return content;
  // When a creative exists, a bare reference ("the ad", "it", "this", "that
  // one") or an edit with no named source means THAT generated creative — not
  // the source/row image the user built it from. Source images are only the
  // target when the user explicitly points at one (#-asset, @-product, or a
  // numbered "image N"). This resolves the common "remove the cat from the ad"
  // case, where Blot would otherwise edit the uploaded reference instead.
  const editTargetRule = latestGeneratedUrl
    ? ` When the user says "the ad", "it", "this", "that one", or asks for an edit without naming a source, operate on the ad they just made (above) — NOT a source/row image. Use a #-asset, @-product, or numbered "image N" only when they explicitly point at it.`
    : "";
  return (
    `${content}\n\n[Image URLs you can pass to image tools (edit_image, ` +
    `edit_image with action remove_background, edit_image with action upscale, make_ads, edit_image with action compose, ` +
    `make_ads with action copy_reference): ${lines.join(", ")}.${editTargetRule}]`
  );
}
