/**
 * Business model map — industry → 6 business models (product|service|mixed|saas|creator|nonprofit).
 *
 * Source of truth is industriesMeta.js. This file exposes the model inference
 * function that the rest of the codebase already uses (inferBusinessModel).
 *
 * Model feeds downstream decisions: ASC eligibility (product|mixed), creative
 * format defaults, default optimization event, benchmark partition (via
 * deriveProductType in resolveBenchmarks.js).
 */

import { getBusinessModelForIndustry } from "./industriesMeta";

export const BUSINESS_MODELS = {
  product: "product",
  service: "service",
  mixed: "mixed",
  saas: "saas",
  creator: "creator",
  nonprofit: "nonprofit",
};

/**
 * Infer business model from brand kit data.
 * Priority: industry match → product images present → "service" fallback.
 * @param {Object} [brandKit]
 * @returns {string} One of BUSINESS_MODELS values
 */
export function inferBusinessModel(brandKit) {
  if (!brandKit) return "service";

  const fromIndustry = getBusinessModelForIndustry(brandKit.industry);
  if (fromIndustry) return fromIndustry;

  const hasProducts = brandKit.has_product_images || (brandKit.assets || []).some((a) => a.asset_category === "product");
  if (hasProducts) return "product";

  return "service";
}
