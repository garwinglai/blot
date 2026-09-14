/**
 * Business model map — industry → 6 business models (product|service|mixed|saas|creator|nonprofit).
 *
 * Source of truth is industriesMeta.js. The inferred model feeds downstream
 * decisions, including the benchmark partition (deriveProductType in resolveBenchmarks.js).
 */

import { getBusinessModelForIndustry } from "./industriesMeta";

/**
 * Infer business model from brand kit data.
 * Priority: industry match → product images present → "service" fallback.
 * @param {Object} [brandKit]
 * @returns {string} product|service|mixed|saas|creator|nonprofit
 */
export function inferBusinessModel(brandKit) {
  if (!brandKit) return "service";

  const fromIndustry = getBusinessModelForIndustry(brandKit.industry);
  if (fromIndustry) return fromIndustry;

  const hasProducts = brandKit.has_product_images || (brandKit.assets || []).some((a) => a.asset_category === "product");
  if (hasProducts) return "product";

  return "service";
}
