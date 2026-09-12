/**
 * Build the core targeting structure for an ad set based on its role and
 * available audience IDs. Produces the Meta-API-shaped `targeting` fields
 * that push.js will serialize directly.
 */

import { websiteAudienceSentinel } from "@/lib/ads/business/retentionAudience";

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
    geo_locations: requireGeo(geo),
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
export function buildRetentionTargeting({ geo, audiences, pixelId = null }) {
  if (audiences?.past_customers_audience_id) {
    return {
      geo_locations: requireGeo(geo),
      custom_audiences: [{
        id: audiences.past_customers_audience_id,
        name: `${audiences.list_name || "Customers"} — Past Customers`,
        role: "past_customers",
      }],
      excluded_custom_audiences: [],
    };
  }

  /**
   * ## ⚠️ THE PEOPLE WHO VISITED, WHEN NOBODY UPLOADED A LIST
   *
   * This used to throw, so the only retention audience Blot could build was an uploaded
   * customer list — and Meta wants ~1,000 rows at a ~40% match before one is usable.
   * Almost nobody has that, so `buildAudienceAdSets` never added its second ad set and
   * Blot had no retargeting at all, while `getOrCreateWebsiteAudience` sat in the Meta
   * services with zero callers and every one of these owners had a pixel with traffic.
   *
   * ⚠️ A SENTINEL, NOT AN ID, BECAUSE CREATING IT WRITES TO THEIR AD ACCOUNT. The plan
   * declares what it wants, the owner approves the plan, and the PUSH creates the
   * audience. See retentionAudience.js and resolveUnresolvedAudiences.
   */
  if (pixelId) {
    return {
      geo_locations: requireGeo(geo),
      custom_audiences: [websiteAudienceSentinel({ pixelId })],
      excluded_custom_audiences: [],
    };
  }

  // ⚠️ STILL THROWS WITH NEITHER. A retention ad set with nobody in it is not a degraded
  // campaign, it is an ad set that cannot deliver — the caller must not have asked.
  throw new Error("Retention ad set requires past_customers_audience_id or a pixel");
}

/**
 * normalizeGeo, but it THROWS on an unresolved geo instead of returning null.
 *
 * ⚠️ THE LAST LINE OF DEFENCE, and it exists because the failure is silent and
 * expensive. A local business whose location was never settled must never reach
 * Meta: the old default turned "I don't know where" into `countries: ["US"]`, so
 * a florist serving one city would have bought impressions in all fifty states
 * and nothing in the plan would have looked wrong.
 *
 * The review checkpoint (runPreLaunchChecks) is what the owner actually sees and
 * fixes. This is the backstop under it — if a code path ever skips that check, the
 * push fails loudly rather than spending the budget in the wrong place.
 */
function requireGeo(geo) {
  const normalized = normalizeGeo(geo);
  if (!normalized) {
    throw new Error(
      "Campaign location was never resolved — it needs an address or a city before it can run.",
    );
  }
  return normalized;
}

/**
 * Normalize intake geo (which can be in several shapes from the form) into
 * Meta's API format: { countries[], regions[], cities[], custom_locations[] }.
 *
 * Returns NULL for an unresolved location — see the `unresolved` case below.
 * Callers that build real targeting must use requireGeo, which throws instead.
 */
export function normalizeGeo(geo) {
  // ⚠️ NOT A DEFAULT — a legacy shim. Plans written by the current planner always
  // carry a decided geo (build_campaign bounces on an omitted scope), so this only
  // catches rows predating that. New "I don't know" states use type "unresolved",
  // which returns null rather than quietly buying the whole country.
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
    // City targeting needs no coordinates, which is why it exists: it is the one
    // local shape available to a business that has never saved an address.
    //
    // ⚠️ A NAME WITHOUT A KEY IS VALID HERE. This first demanded a resolved Meta
    // key and returned null without one — but at PLAN time a city legitimately has
    // only a name, because keys are resolved against Meta at push. So every
    // Blot-planned city normalized to null, translateAdSet fell through to the
    // model's own targeting, and a campaign Blot announced as "across Atlanta"
    // quietly went out targeting the whole state of Georgia (live, 2026-08-17).
    // A silent substitution, inside the function written to stop silent
    // substitutions. Keys are push's job; carrying the name is this one's.
    case "cities": {
      const cities = (Array.isArray(geo.cities) ? geo.cities : []).filter((c) => c?.key || c?.name);
      if (!cities.length) return null;
      return {
        countries: [],
        regions: [],
        cities: cities.map((c) => ({
          ...(c.key ? { key: String(c.key) } : {}),
          ...(c.name ? { name: c.name, region: c.region || "", country: c.country || "US" } : {}),
          ...(c.radius != null ? { radius: c.radius, distance_unit: c.distance_unit || "mile" } : {}),
        })),
        custom_locations: [],
      };
    }
    // ⚠️ NULL IS THE POINT. Blot could not work out where this business operates
    // and must not invent it. The plan still builds and the creative still
    // renders — only the launch is blocked, by runPreLaunchChecks, which asks the
    // owner for an address or a city. See project_local_geo_needs_street_address.
    case "unresolved":
      return null;
    default:
      return {
        countries: [geo.country || "US"],
        regions: [],
        custom_locations: [],
      };
  }
}
