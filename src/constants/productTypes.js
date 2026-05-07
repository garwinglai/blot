/**
 * Single source of truth for product type enum values + display labels.
 *
 * The `products.product_type` column is intentionally an enum, not Shopify's
 * free-text product_type field — it gates which plan-generation paths the
 * product is eligible for (see lib/ads/business/prefillPlanFields.js v5
 * eligibility check).
 *
 * Today: physical_product + digital_product run through v5 sales plans.
 * service + subscription render the IntakeProductBlockedCard "coming soon"
 * card during intake — a v5 path for them isn't built yet.
 */

export const PRODUCT_TYPE_OPTIONS = [
  { value: "physical_product", label: "Physical" },
  { value: "digital_product", label: "Digital" },
  { value: "service", label: "Service" },
  { value: "subscription", label: "Subscription" },
];

export const VALID_PRODUCT_TYPES = new Set(PRODUCT_TYPE_OPTIONS.map((o) => o.value));

export const V5_ELIGIBLE_PRODUCT_TYPES = new Set(["physical_product", "digital_product"]);

/**
 * Normalize a stored value to a known enum or null. Defends against legacy
 * data — products imported from Shopify before the enum gate landed have
 * Shopify's free-text productType (e.g. "Snowboards", "Apparel") in the
 * column. Treating those as null forces the user to set a real enum value
 * before continuing through intake.
 */
export function normalizeProductType(value) {
  if (typeof value !== "string") return null;
  return VALID_PRODUCT_TYPES.has(value) ? value : null;
}

/**
 * Expected product types per industry-derived business_model. Used to detect
 * mismatches between what the user's brand kit says they are (industry → SaaS
 * vs Apparel vs Legal) and what they're actually selling on this campaign
 * (product_type they picked at intake).
 *
 * `mixed` is intentionally not included — those industries cover both digital
 * and physical paths, so anything is acceptable.
 *
 * `creator` and `nonprofit` aren't included because they don't currently route
 * into the v5 sales path — if the user's product_type is service/subscription
 * they hit the coming-soon card; if it's physical/digital we trust their pick.
 */
const EXPECTED_PRODUCT_TYPES_BY_MODEL = {
  product: new Set(["physical_product", "digital_product"]),
  service: new Set(["service"]),
  saas: new Set(["digital_product", "subscription"]),
};

/**
 * Detect a mismatch between the industry-derived business_model and the user's
 * picked product_type. Returns null when there's no conflict (or when the
 * model has no expected types defined). Returns a structured object when
 * there is one, so the caller can render a "we noticed..." card with both
 * pieces of information.
 *
 * @param {Object} args
 * @param {string|null} args.businessModel - inferBusinessModel(brandKit) result
 * @param {string|null} args.productType - normalized product_type enum value
 * @returns {{ businessModel: string, expected: string[], picked: string }|null}
 */
/**
 * When the user acknowledges a conflict as intentional, we trust their picked
 * product_type over the industry-derived business_model going forward. This
 * helper maps the product_type to the business_model that best describes what
 * they're actually selling on this campaign — so downstream code (viability
 * check, plan generator) treats the campaign correctly.
 *
 * physical/digital both map to "product" — the v5 sales path treats them the
 * same way (CPM × CTR × CVR funnel; AOV × margin contribution math).
 * service stays as "service". subscription routes to "saas" because recurring
 * signup-driven revenue matches SaaS economics more than e-com.
 */
export function deriveBusinessModelFromProductType(productType) {
  const picked = normalizeProductType(productType);
  if (picked === "physical_product" || picked === "digital_product") return "product";
  if (picked === "service") return "service";
  if (picked === "subscription") return "saas";
  return null;
}

export function detectIndustryProductConflict({ businessModel, productType }) {
  const picked = normalizeProductType(productType);
  if (!businessModel || !picked) return null;
  const expected = EXPECTED_PRODUCT_TYPES_BY_MODEL[businessModel];
  if (!expected) return null;
  if (expected.has(picked)) return null;
  return {
    businessModel,
    expected: [...expected],
    picked,
  };
}
