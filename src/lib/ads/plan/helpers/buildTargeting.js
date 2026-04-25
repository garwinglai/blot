/**
 * Build the core targeting structure for an ad set based on its role and
 * available audience IDs. Produces the Meta-API-shaped `targeting` fields
 * that push.js will serialize directly.
 */

/**
 * @typedef {Object} CustomerListAudiences
 * @property {string|null} past_customers_audience_id
 * @property {string|null} value_based_audience_id
 * @property {string|null} lookalike_audience_id
 * @property {"value_based"|"standard"|null} lookalike_source
 * @property {string[]} lookalike_countries
 * @property {string|null} list_name — for display in plan brief
 */

/**
 * Build targeting for a prospecting ad set.
 * - Geo: user's intake geo
 * - custom_audiences: lookalike as signal (if exists)
 * - excluded_custom_audiences: past customers (always, when present)
 *
 * @param {Object} params
 * @param {Object} params.geo
 * @param {CustomerListAudiences|null} params.audiences
 * @returns {Object} partial targeting (geo + custom + excluded)
 */
export function buildProspectingTargeting({ geo, audiences }) {
  const custom_audiences = [];
  const excluded_custom_audiences = [];

  if (audiences?.lookalike_audience_id) {
    custom_audiences.push({
      id: audiences.lookalike_audience_id,
      name: `${audiences.list_name || "Customers"} — 1% Lookalike`,
      role: "lookalike_1pct",
    });
  }
  if (audiences?.past_customers_audience_id) {
    excluded_custom_audiences.push({
      id: audiences.past_customers_audience_id,
      name: `${audiences.list_name || "Customers"} — Past Customers`,
      role: "past_customers",
    });
  }

  return {
    geo_locations: normalizeGeo(geo),
    custom_audiences,
    excluded_custom_audiences,
  };
}

/**
 * Build targeting for a retention ad set. Direct-targets past customers.
 * No exclusion — we WANT to reach them.
 *
 * @param {Object} params
 * @param {Object} params.geo
 * @param {CustomerListAudiences} params.audiences
 * @returns {Object} partial targeting
 */
export function buildRetentionTargeting({ geo, audiences }) {
  if (!audiences?.past_customers_audience_id) {
    throw new Error("Retention ad set requires past_customers_audience_id");
  }
  return {
    geo_locations: normalizeGeo(geo),
    custom_audiences: [{
      id: audiences.past_customers_audience_id,
      name: `${audiences.list_name || "Customers"} — Past Customers`,
      role: "past_customers",
    }],
    excluded_custom_audiences: [],
  };
}

/**
 * Normalize intake geo (which can be in several shapes from the form) into
 * Meta's API format: { countries[], regions[], custom_locations[] }.
 */
export function normalizeGeo(geo) {
  if (!geo) return { countries: ["US"], regions: [], custom_locations: [] };

  // Already-normalized shape passes through
  if (Array.isArray(geo.countries) && geo.countries.length > 0 && !geo.type) {
    return {
      countries: geo.countries,
      regions: Array.isArray(geo.regions) ? geo.regions : [],
      custom_locations: Array.isArray(geo.custom_locations) ? geo.custom_locations : [],
    };
  }

  // Typed shape from intake (geo.type variants)
  switch (geo.type) {
    case "nationwide":
      return {
        countries: Array.isArray(geo.countries) && geo.countries.length
          ? geo.countries
          : [geo.country || "US"],
        regions: [],
        custom_locations: [],
      };
    case "states":
      return {
        countries: [], // Meta infers country from region keys
        regions: Array.isArray(geo.regions) ? geo.regions : [],
        custom_locations: [],
      };
    case "custom_locations":
      return {
        countries: [],
        regions: [],
        custom_locations: Array.isArray(geo.custom_locations) ? geo.custom_locations : [],
      };
    default:
      return {
        countries: [geo.country || "US"],
        regions: [],
        custom_locations: [],
      };
  }
}
