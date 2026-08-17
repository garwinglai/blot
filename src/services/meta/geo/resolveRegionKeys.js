/**
 * Resolve US state codes → Meta region keys via the adgeolocation search
 * endpoint — the authoritative source of region keys.
 *
 * Meta's geo_locations.regions targeting requires opaque numeric region KEYS
 * (e.g. California = "3847"), not state codes or names. Those keys are Meta's
 * own identifiers; rather than hardcode 51 magic numbers (which can drift and
 * can't be cited), we look each one up live from Meta's
 * /search?type=adgeolocation endpoint and match on the canonical state name.
 *
 * The only static data here is the public US state code → name map, used solely
 * to build the search query string — never the region key itself.
 *
 * Docs: https://developers.facebook.com/docs/marketing-api/audiences/reference/targeting-search#geo
 */

import { createMetaClient } from "@/services/integrations/meta";

// Public knowledge — state code → canonical name. Used only to query Meta.
// Exported so city resolution matches states the same way rather than guessing:
// a prefix test looks reasonable and is wrong ("Georgia" does not start with
// "GA"), which silently unresolved every Atlanta lookup until it was caught live.
export const US_STATE_NAMES = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri",
  MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio",
  OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont",
  VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  DC: "Washington, District of Columbia",
};

/**
 * Normalize a plan_data region entry to a bare state code.
 * Accepts "CA", { code: "CA" }, or an already-resolved { key: "3847" }.
 * Returns { code } or { key } (key short-circuits resolution).
 */
function normalizeRegionEntry(r) {
  if (typeof r === "string") return { code: r.toUpperCase() };
  if (r && typeof r === "object") {
    if (r.key) return { key: String(r.key) };
    if (r.code) return { code: String(r.code).toUpperCase() };
  }
  return {};
}

/**
 * Resolve an array of plan_data region entries to Meta region keys.
 *
 * @param {string} accessToken
 * @param {Array<string|{code?:string,key?:string}>} regions
 * @returns {Promise<{ resolved: Map<string,{key:string,name:string}>, unresolved: string[] }>}
 *   resolved is keyed by uppercase state code; unresolved lists codes we couldn't match.
 */
export async function resolveUsStateRegionKeys(accessToken, regions) {
  const resolved = new Map();
  const unresolved = [];
  if (!Array.isArray(regions) || regions.length === 0) return { resolved, unresolved };
  if (!accessToken) {
    return { resolved, unresolved: regions.map((r) => normalizeRegionEntry(r).code).filter(Boolean) };
  }

  const client = createMetaClient(accessToken);
  // Unique codes that still need resolution (skip entries already carrying a key).
  const codes = [...new Set(
    regions.map(normalizeRegionEntry).filter((e) => e.code && !e.key).map((e) => e.code),
  )];

  for (const code of codes) {
    const name = US_STATE_NAMES[code] || code;
    try {
      const res = await client.request("/search", {
        params: {
          type: "adgeolocation",
          location_types: JSON.stringify(["region"]),
          country_code: "US",
          q: name,
          limit: "25",
        },
      });
      const rows = Array.isArray(res?.data) ? res.data : [];
      // Prefer an exact US name match; fall back to the first US region returned.
      const match =
        rows.find((d) => d.country_code === "US" && (d.name || "").toLowerCase() === name.toLowerCase()) ||
        rows.find((d) => d.country_code === "US");
      if (match?.key) resolved.set(code, { key: String(match.key), name: match.name || name });
      else unresolved.push(code);
    } catch (err) {
      console.warn(`[resolveUsStateRegionKeys] lookup failed for ${code}:`, err.message);
      unresolved.push(code);
    }
  }
  return { resolved, unresolved };
}
