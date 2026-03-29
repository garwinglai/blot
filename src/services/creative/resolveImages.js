/**
 * Extract categorized image references from a brand kit.
 * @param {Object|null} brandKit - Brand kit object with assets and logo_url
 * @returns {{ productImages: Array, logo: string|null, lifestyleImages: Array }}
 */
export function resolveImages(brandKit) {
  if (!brandKit) {
    return { productImages: [], logo: null, lifestyleImages: [] };
  }

  const assets = brandKit.assets || [];

  const productImages = assets
    .filter((a) => a.asset_category === "product")
    .map((a) => ({
      id: a.id,
      url: a.source_url,
      name: a.file_name,
    }));

  const lifestyleImages = assets
    .filter((a) => a.asset_category === "lifestyle")
    .map((a) => ({
      id: a.id,
      url: a.source_url,
      name: a.file_name,
    }));

  const logo = brandKit.logo_url || null;

  return { productImages, logo, lifestyleImages };
}
