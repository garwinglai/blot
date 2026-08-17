/**
 * City typeahead for the Region picker.
 *
 * Same endpoint as resolveCityKeys, different job: that one takes a name Blot
 * already decided on and demands an exact, unambiguous match; this one hands a
 * human several candidates and lets them choose. Ambiguity is a problem for the
 * resolver and a feature here — showing both Portlands, each labelled with its
 * state, is precisely how the person picks the right one.
 *
 * Read-only. Returns [] for a blank query rather than searching for nothing.
 */

import { createMetaClient } from "@/services/integrations/meta";

/**
 * The app's own token, for when the user hasn't connected an ad account.
 *
 * ⚠️ THIS IS WHAT MAKES CITY SUGGESTIONS WORK FROM SESSION ONE. Geo lookup is
 * public reference data, not account data, and Meta serves it to an app token —
 * verified live 2026-08-17, returning all five Atlantas with their keys. Without
 * this the field degrades to freehand typing for exactly the users most likely to
 * need it (new, no Meta connected yet), and a typo would survive all the way to
 * launch before anything noticed.
 *
 * It also means we never need a second geo provider: suggestions come from Meta's
 * own vocabulary, carrying the very keys push will use, so there is nothing to
 * map between systems and no way for the two to disagree.
 */
function appAccessToken() {
  const id = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID;
  const secret = process.env.META_APP_SECRET;
  return id && secret ? `${id}|${secret}` : null;
}

/**
 * @param {string|null} accessToken — the user's token; falls back to the app token
 * @param {string} q — what the user has typed so far
 * @param {string} [country] — ISO code to scope the search, default US
 * @returns {Promise<Array<{key:string,name:string,region:string,country:string,label:string}>>}
 */
export async function searchCities(accessToken, q, country = "US") {
  const query = (q || "").trim();
  const token = accessToken || appAccessToken();
  if (!query || !token) return [];

  const client = createMetaClient(token);
  const res = await client.request("/search", {
    params: {
      type: "adgeolocation",
      location_types: JSON.stringify(["city"]),
      country_code: country,
      q: query,
      limit: "15",
    },
  });

  const rows = Array.isArray(res?.data) ? res.data : [];
  return rows
    .filter((r) => r.key && r.name)
    .map((r) => ({
      key: String(r.key),
      name: r.name,
      region: r.region || "",
      country: r.country_code || country,
      // The region is what disambiguates, so it belongs in the visible label —
      // "Portland" alone is not a choice anyone can make correctly.
      label: [r.name, r.region].filter(Boolean).join(", "),
    }));
}
