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
