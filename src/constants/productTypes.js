/**
 * Single source of truth for product type enum values + display labels.
 *
 * The `products.product_type` column is intentionally an enum, not Shopify's
 * free-text product_type field.
 *
 * It selects the funnel a plan is built against, via resolveFunnelTaxonomyId:
 * physical_product and digital_product run the ecom checkout funnel, service and
 * subscription run the signup funnel.
 */

export const PRODUCT_TYPE_OPTIONS = [
  { value: "physical_product", label: "Physical" },
  { value: "digital_product", label: "Digital" },
  { value: "service", label: "Service" },
  { value: "subscription", label: "Subscription" },
];

export const VALID_PRODUCT_TYPES = new Set(PRODUCT_TYPE_OPTIONS.map((o) => o.value));

/**
 * Normalize a stored value to a known enum or null. Some rows hold Shopify's
 * free-text productType (e.g. "Snowboards", "Apparel"). Treating those as null
 * forces the user to set a real enum value before continuing through intake.
 */
export function normalizeProductType(value) {
  if (typeof value !== "string") return null;
  return VALID_PRODUCT_TYPES.has(value) ? value : null;
}

