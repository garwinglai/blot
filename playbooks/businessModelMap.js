/**
 * Business model map — maps 21 industries to 6 business models.
 * Single source of truth for goal recommendations, intake UX, and plan prefill.
 */

export const BUSINESS_MODELS = {
  product: "product",
  service: "service",
  mixed: "mixed",
  saas: "saas",
  creator: "creator",
  nonprofit: "nonprofit",
};

const INDUSTRY_TO_MODEL = {
  "Food & Beverage": "product",
  "Retail & E-commerce": "product",
  "Beauty & Personal Care": "product",
  "Home & Living": "product",
  "Fashion & Apparel": "product",
  "Kids & Baby": "product",
  "Pets & Animals": "product",
  "Professional Services": "service",
  "Real Estate": "service",
  "Education": "service",
  "Finance & Insurance": "service",
  "Legal Services": "service",
  "Home Services": "service",
  "Travel & Hospitality": "service",
  "Restaurants & Food Service": "service",
  "Automotive": "service",
  "Health & Wellness": "mixed",
  "Fitness & Sports": "mixed",
  "Technology & SaaS": "saas",
  "Entertainment & Media": "creator",
  "Nonprofit": "nonprofit",
};

/**
 * Infer business model from brand kit data.
 * Priority: industry match → business_type keyword → product images → "service" fallback.
 * @param {Object} [brandKit]
 * @returns {string} One of BUSINESS_MODELS values
 */
export function inferBusinessModel(brandKit) {
  if (!brandKit) return "service";

  const industry = brandKit.industry || "";
  if (INDUSTRY_TO_MODEL[industry]) return INDUSTRY_TO_MODEL[industry];

  const type = (brandKit.business_type || "").toLowerCase();
  if (type.includes("ecommerce") || type.includes("e-commerce") || type.includes("retail")) return "product";
  if (type.includes("saas") || type.includes("software")) return "saas";
  if (type.includes("nonprofit") || type.includes("non-profit") || type.includes("charity")) return "nonprofit";

  const hasProducts = brandKit.has_product_images || (brandKit.assets || []).some((a) => a.asset_category === "product");
  if (hasProducts) return "product";

  return "service";
}
