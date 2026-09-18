/**
 * The composer hands images down as `productImages` objects ({ url, imageName,
 * assetId }), but a message renders them from a flat `metadata.image_urls`.
 *
 * ⚠️ TWO PLACES NEED THIS AND THEY MUST AGREE. The optimistic message built in
 * useChat and the pending bubble built in useChatOrchestration are the SAME
 * message a moment apart — a new chat shows the pending one while the
 * conversation is being created, then swaps to the optimistic one. If the two
 * derive their urls differently, the pictures appear, vanish, or arrive late.
 *
 * Order is preserved: it is the owner's pick order, and the numbering Blot is
 * given ("image N") counts against it.
 *
 * @param {Array<string|{url?: string}>} [images]
 * @returns {string[]}
 */
export function imageUrlsOf(images) {
  return (Array.isArray(images) ? images : [])
    .map((img) => (typeof img === "string" ? img : img?.url))
    .filter(Boolean);
}
