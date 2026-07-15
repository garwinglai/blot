/**
 * Meta ad-locale (language) search.
 *
 * Wraps the Graph API `/search?type=adlocale` endpoint — the same list Ads
 * Manager's "Languages" box uses. Meta locale keys are opaque numbers (and
 * disambiguated variants like "English (All)" vs "English (US)"), so the user
 * picks the exact one and we store its key + name. Returns only what the picker
 * and push need: { key, name }.
 */

import { createMetaClient } from "@/services/integrations/meta";

/**
 * Search Meta's ad-locale (language) list.
 * @param {string} accessToken
 * @param {string} query — free-text language query (e.g. "english")
 * @param {{ limit?: number }} [opts]
 * @returns {Promise<Array<{ key:number, name:string }>>}
 */
export async function searchAdLocales(accessToken, query, { limit = 25 } = {}) {
  const q = (query || "").trim();
  if (!q || !accessToken) return [];
  const client = createMetaClient(accessToken);
  const res = await client.request("/search", {
    params: { type: "adlocale", q, limit: String(limit) },
  });
  const rows = Array.isArray(res?.data) ? res.data : [];
  return rows
    .filter((r) => r?.key != null && r?.name)
    .map((r) => ({ key: Number(r.key), name: String(r.name) }));
}
