/**
 * What counts as a picture of the thing being sold.
 *
 * ⚠️ THIS USED TO BE THE SINGLE STRING "product", WRITTEN TWICE — once in
 * buildBrandKit's hasProductImages and once in formatBrandContext's count — and it
 * was the last gate that kept software out. A SaaS's product shot is a screenshot
 * of its interface, so under the old test a software business always reported
 * "no product images", the shot menu was built as if it had nothing real to
 * photograph, and the brand context never told Blot a real picture existed.
 *
 * ⚠️ ONE LIST, TWO READERS, AND THEY MUST NOT DRIFT. When the flag said yes and
 * the count said zero, the brand context read "Product images: 0 available"
 * directly under a line asserting product-centric creative — which is worse than
 * either answer alone.
 *
 * "lifestyle" is deliberately NOT here. A product in a room is a scene the ad can
 * use, but it is not the isolated subject an identity lock can be built from, and
 * treating it as one is how a lock ends up pinned to a coffee table.
 */
export const PRODUCT_ASSET_CATEGORIES = ["product", "screenshot"];

/** @param {{asset_category?: string}} asset */
export function isProductAsset(asset) {
  return PRODUCT_ASSET_CATEGORIES.includes(asset?.asset_category);
}

/** @param {Array<{asset_category?: string}>} [assets] */
export function countProductAssets(assets) {
  return (assets || []).filter(isProductAsset).length;
}
