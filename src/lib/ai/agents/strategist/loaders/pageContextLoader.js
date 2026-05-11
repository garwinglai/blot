/**
 * Page context loader — extracts the page_context block from the request
 * payload. The chat client sends pageContext when the user has a side panel
 * open (campaigns, products, plan) so the strategist can ground its work
 * in what the user is currently viewing.
 *
 * Pure function — no I/O. Just shape normalization.
 *
 * Returns null when no relevant context is present.
 */

/**
 * @typedef {Object} PageCtx
 * @property {string | null} referring_product_id — when user is browsing a product
 * @property {string | null} referring_campaign_id — when user is on a campaign view
 */

const UUID_OR_ID = /^[\w-]+$/;

/**
 * @param {{ pageContext: any | null }} args
 * @returns {PageCtx | null}
 */
export function loadPageContext({ pageContext }) {
  if (!pageContext || typeof pageContext !== "object") return null;

  // Product reference: explicit `referring_product_id` (Path C convention)
  // or fall back to `productId` / panel=products + cid (Path A convention).
  const productCandidate =
    pageContext.referring_product_id || pageContext.productId ||
    (pageContext.panel === "products" ? pageContext.cid : null);
  const productId = typeof productCandidate === "string" && UUID_OR_ID.test(productCandidate)
    ? productCandidate
    : null;

  // Campaign reference: explicit campaignId (already validated upstream
  // when the panel opens — re-validate defensively).
  const campaignCandidate = pageContext.campaignId ||
    (pageContext.panel === "campaigns" ? pageContext.cid : null);
  const campaignId = typeof campaignCandidate === "string" && UUID_OR_ID.test(campaignCandidate)
    ? campaignCandidate
    : null;

  if (!productId && !campaignId) return null;

  return {
    referring_product_id: productId,
    referring_campaign_id: campaignId,
  };
}
