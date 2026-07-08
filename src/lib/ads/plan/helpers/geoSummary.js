/**
 * Human-readable geo labels for the plan brief's Region row.
 *
 * plan_data carries geo as machine shapes (country codes, state codes, lat/lng
 * radius). These helpers turn that into a plain-English label ("Within 25 mi of
 * your business", "California, Texas", "United States"). The label is ALWAYS
 * derived from the targeting — the single source of truth — never stored on the
 * plan. A stored copy drifts on edits and drops on emit, so we don't keep one.
 */

// Display names for the countries the Ad-region picker offers. Codes we don't
// recognize fall back to the raw code, so this never blocks display.
const COUNTRY_NAMES = {
  US: "United States", CA: "Canada", GB: "United Kingdom", AU: "Australia",
  NZ: "New Zealand", IE: "Ireland", DE: "Germany", FR: "France", ES: "Spain",
  IT: "Italy", NL: "Netherlands", MX: "Mexico", BR: "Brazil", JP: "Japan",
  SG: "Singapore",
};

function countryName(code) {
  return COUNTRY_NAMES[code] || code;
}

function regionLabel(r) {
  if (typeof r === "string") return r;
  if (r && typeof r === "object") return r.name || r.code || r.key || null;
  return null;
}

/**
 * Derive a label from a normalized geo object ({ countries, regions,
 * custom_locations }). Returns null when there's nothing to show.
 */
export function deriveGeoSummary(geo) {
  if (!geo || typeof geo !== "object") return null;
  if (Array.isArray(geo.custom_locations) && geo.custom_locations.length) {
    const cl = geo.custom_locations[0];
    const unit = cl.distance_unit === "kilometer" ? "km" : "mi";
    return `Within ${cl.radius} ${unit} of your business`;
  }
  if (Array.isArray(geo.regions) && geo.regions.length) {
    const names = geo.regions.map(regionLabel).filter(Boolean);
    if (names.length) return names.length <= 3 ? names.join(", ") : `${names.length} states`;
  }
  if (Array.isArray(geo.countries) && geo.countries.length) {
    if (geo.countries.length === 1 && geo.countries[0] === "US") return "United States";
    const names = geo.countries.map(countryName);
    return names.length <= 3 ? names.join(", ") : `${names.length} countries`;
  }
  return null;
}

/**
 * The plan's geo label — derived from the first ad set's targeting (flat
 * countries/regions/custom_locations shape). Falls back to "United States" so
 * the row is never blank — matching normalizeGeo's default.
 */
export function formatGeoSummary(planData) {
  if (!planData) return "United States";

  const adSets = [];
  if (Array.isArray(planData.ad_sets)) adSets.push(...planData.ad_sets);
  if (Array.isArray(planData.audience?.ad_sets)) adSets.push(...planData.audience.ad_sets);
  if (Array.isArray(planData.campaigns)) {
    for (const c of planData.campaigns) {
      if (Array.isArray(c.ad_sets)) adSets.push(...c.ad_sets);
    }
  }
  for (const a of adSets) {
    const t = a?.targeting || {};
    // Support both the flat shape (push.js / llmPlanToPlanData) and the nested
    // geo_locations shape (manual brief edits via buildRegionUpdate).
    const geo = t.geo_locations
      ? t.geo_locations
      : { countries: t.countries, regions: t.regions, custom_locations: t.custom_locations };
    const label = deriveGeoSummary(geo);
    if (label) return label;
  }
  return "United States";
}

/**
 * The specific address a local-radius plan is centered on — the structured
 * `local_address` the Region editor persists on each ad set (see
 * planEditTransforms). Returns the street line (or a city/state fallback), or
 * null when the plan isn't a local radius / has no stored address. Used as the
 * quieter sub-line under the brief's "Within N mi of your business" row.
 */
export function formatLocalAddressLabel(planData) {
  if (!planData) return null;
  const adSets = [];
  if (Array.isArray(planData.ad_sets)) adSets.push(...planData.ad_sets);
  if (Array.isArray(planData.audience?.ad_sets)) adSets.push(...planData.audience.ad_sets);
  if (Array.isArray(planData.campaigns)) {
    for (const c of planData.campaigns) {
      if (Array.isArray(c.ad_sets)) adSets.push(...c.ad_sets);
    }
  }
  for (const a of adSets) {
    const addr = a?.targeting?.local_address;
    if (addr && (addr.line1 || addr.city)) {
      return addr.line1 || [addr.city, addr.region, addr.postal_code].filter(Boolean).join(", ");
    }
  }
  return null;
}
