/**
 * Surface attached image URLs to the LLM as plain-text annotations.
 *
 * The model can't see binary uploads — it only reads text. So when a user drops
 * image(s) into chat, we append a "[User attached ...: <url>]" line to the
 * message (and to prior user turns in history) so the LLM has a URL it can pass
 * to image tools (edit_image, remove_background, ...) and to vision.
 *
 * Shared by both chat entry paths (streamHandler + runBlot) so the annotation
 * format stays identical. Pure functions — no IO.
 */

/**
 * Annotate the current user message with its attached image URLs.
 * Uses the @product name from productImages when available so the LLM can
 * match "edit @MyProduct" to the right image.
 *
 * @param {string} content
 * @param {string[]} imageUrls
 * @param {Array<{url: string, imageName?: string}>} [productImages]
 * @returns {string} content, with an appended annotation if images are present
 */
export function annotateMessageWithImages(content, imageUrls, productImages = []) {
  if (!imageUrls?.length) return content;
  const list = imageUrls
    .map((url, i) => {
      const product = (productImages || []).find((p) => p.url === url);
      const label = product?.imageName ? `@${product.imageName}` : `image_${i + 1}`;
      return `${label}: ${url}`;
    })
    .join(", ");
  return `${content}\n\n[User attached ${imageUrls.length} image(s): ${list}]`;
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
    const imageList = msg.metadata.image_urls
      .map((url, i) => `image_${i + 1}: ${url}`)
      .join(", ");
    return { role: msg.role, content: `${msg.content}\n\n[Images attached to this message: ${imageList}]` };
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
  if (latestGeneratedUrl) lines.push(`most recently generated image: ${latestGeneratedUrl}`);
  if (!lines.length) return content;
  return (
    `${content}\n\n[Image URLs you can pass to image tools (edit_image, ` +
    `remove_background, upscale_image, generate_ad, compose_images, ` +
    `replicate_ad): ${lines.join(", ")}]`
  );
}
