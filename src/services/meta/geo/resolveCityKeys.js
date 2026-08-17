/**
 * Resolve city names → Meta city keys via the adgeolocation search endpoint.
 *
 * ⚠️ WHY THIS EXISTS. Blot could target a radius, a state, or a country — and
 * nothing in between. That gap broke the entire local-service category: a florist
 * serving metro Atlanta had to either hand over a street address to centre a
 * radius on, or blanket the whole state of Georgia. Live on 2026-08-16 an Atlanta
 * event studio was asked for its address six times and never got a campaign built,
 * because "Atlanta" was not a thing the planner could express.
 *
 * Meta has supported city targeting the whole time. `geo_locations.cities` takes
 * an opaque key (2430536 for Atlanta, Georgia), so this looks the key up live
 * rather than hardcoding magic numbers that drift and can't be cited — the same
 * reasoning, and the same endpoint, as resolveRegionKeys for states.
 *
 * A city needs NO coordinates, which is the point: it is the one local shape that
 * works for a business that has never saved an address.
 *
 * Docs: https://developers.facebook.com/docs/marketing-api/audiences/reference/targeting-search#geo
 */

import { createMetaClient } from "@/services/integrations/meta";
import { US_STATE_NAMES } from "./resolveRegionKeys";

/** Geo lookup is public reference data — see searchCities for the reasoning. */
function appAccessToken() {
  const id = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID;
  const secret = process.env.META_APP_SECRET;
  return id && secret ? `${id}|${secret}` : null;
}

/**
 * Normalize a plan_data city entry.
 * Accepts "Atlanta", { name: "Atlanta", region: "GA" }, or an already-resolved
 * { key: "2420379" } (which short-circuits the lookup).
 */
function normalizeCityEntry(c) {
  if (typeof c === "string") return { name: c.trim() };
  if (c && typeof c === "object") {
    if (c.key) return { key: String(c.key), name: c.name || "" };
    if (c.name) {
      return {
        name: String(c.name).trim(),
        region: c.region ? String(c.region).trim() : "",
        country: c.country ? String(c.country).trim().toUpperCase() : "US",
      };
    }
  }
  return {};
}

/**
 * Pick the best row for a requested city.
 *
 * ⚠️ CITY NAMES ARE NOT UNIQUE and the wrong pick spends real money in the wrong
 * place — there is a Portland in Oregon and one in Maine, a Columbus in Ohio and
 * one in Georgia. So when the caller knows the region we require it to match
 * before accepting a row, and we return nothing rather than guess. An unresolved
 * city becomes a review blocker the owner can see and fix; a confidently wrong
 * city is a budget quietly spent 2,500 miles away.
 */
export function pickCity(rows, { name, region, country }) {
  const wanted = name.toLowerCase();
  const inCountry = rows.filter((r) => !country || r.country_code === country);
  const exact = inCountry.filter((r) => (r.name || "").toLowerCase() === wanted);
  const pool = exact.length ? exact : inCountry;

  if (region) {
    // ⚠️ MAP THE CODE, DON'T PREFIX-MATCH IT. Meta returns full state names
    // ("Georgia") while callers hold postal codes ("GA"), and the obvious bridge —
    // does the name start with the code — is simply false: Georgia starts "ge",
    // Texas "te", New York "ne", Kansas "ka". It passes for California and Ohio
    // by coincidence, which is what made it look right. Live on 2026-08-17 every
    // Atlanta + GA lookup came back unresolved because of it, so the city Blot had
    // correctly inferred would have been rejected at review as unrecognised.
    const raw = region.trim();
    const want = new Set([
      raw.toLowerCase(),
      (US_STATE_NAMES[raw.toUpperCase()] || "").toLowerCase(),
    ].filter(Boolean));
    const byRegion = pool.find((r) =>
      want.has((r.region || "").toLowerCase())
      || (r.region_id != null && String(r.region_id) === raw),
    );
    // Region was specified and nothing matched it — refuse rather than pick the
    // wrong Portland.
    return byRegion || null;
  }
  return pool[0] || null;
}

/**
 * Resolve an array of plan_data city entries to Meta city keys.
 *
 * @param {string} accessToken
 * @param {Array<string|{name?:string,region?:string,country?:string,key?:string}>} cities
 * @returns {Promise<{ resolved: Map<string,{key:string,name:string,region:string}>, unresolved: string[] }>}
 *   resolved is keyed by the requested city name (lowercased); unresolved lists
 *   the names that could not be matched.
 */
export async function resolveCityKeys(accessToken, cities) {
  const resolved = new Map();
  const unresolved = [];
  if (!Array.isArray(cities) || cities.length === 0) return { resolved, unresolved };
  // Falls back to the app token so this works at REVIEW time, before the user has
  // necessarily connected an ad account — which is the whole point of validating
  // here rather than discovering a typo at launch.
  const token = accessToken || appAccessToken();
  if (!token) {
    return { resolved, unresolved: cities.map((c) => normalizeCityEntry(c).name).filter(Boolean) };
  }

  const client = createMetaClient(token);
  const entries = cities.map(normalizeCityEntry).filter((e) => e.name && !e.key);

  for (const entry of entries) {
    const { name, region = "", country = "US" } = entry;
    try {
      const res = await client.request("/search", {
        params: {
          type: "adgeolocation",
          location_types: JSON.stringify(["city"]),
          country_code: country,
          q: name,
          limit: "25",
        },
      });
      const rows = Array.isArray(res?.data) ? res.data : [];
      const match = pickCity(rows, { name, region, country });
      if (match?.key) {
        resolved.set(name.toLowerCase(), {
          key: String(match.key),
          name: match.name || name,
          region: match.region || region,
        });
      } else {
        unresolved.push(name);
      }
    } catch (err) {
      console.warn(`[resolveCityKeys] lookup failed for ${name}:`, err.message);
      unresolved.push(name);
    }
  }
  return { resolved, unresolved };
}
