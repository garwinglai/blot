/**
 * Map brand industry to Meta special_ad_categories.
 * Required by Meta for credit, housing, employment, and political ads.
 * These categories restrict available targeting options on Meta.
 *
 * @see https://developers.facebook.com/docs/marketing-api/reference/ad-campaign-group#special_ad_categories
 * @param {{ industry?: string }} brandKit
 * @returns {string[]} Meta special_ad_categories array (empty = no restrictions)
 */
export function resolveSpecialAdCategories(brandKit) {
  const INDUSTRY_MAP = {
    real_estate: ["HOUSING"],
    property_management: ["HOUSING"],
    mortgage: ["HOUSING", "CREDIT"],
    lending: ["CREDIT"],
    banking: ["CREDIT"],
    insurance: ["CREDIT"],
    financial_services: ["CREDIT"],
    staffing: ["EMPLOYMENT"],
    recruiting: ["EMPLOYMENT"],
    hr_tech: ["EMPLOYMENT"],
  };
  const industry = (brandKit?.industry || "").toLowerCase().replace(/\s+/g, "_");
  return INDUSTRY_MAP[industry] || [];
}
