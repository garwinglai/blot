/**
 * Facebook pages the user can advertise from. Mirrors fetchPageId's resolution
 * (promote_pages on the ad account, falling back to /me/accounts) but returns
 * the full list for the launch-review page picker instead of just the first.
 */
import { createMetaClient } from "@/services/integrations/meta";
import { normalizeAdAccountId } from "@/services/meta/utils";

/**
 * @param {string} accessToken
 * @param {string|null} adAccountId — when present, prefer pages promotable on
 *   this account (what actually works for ads); else fall back to all managed pages.
 * @returns {Promise<Array<{ id: string, name: string }>>}
 */
export async function listAdvertisablePages(accessToken, adAccountId = null) {
  if (!accessToken) return [];
  const client = createMetaClient(accessToken);

  if (adAccountId) {
    try {
      const res = await client.request(`/${normalizeAdAccountId(adAccountId)}/promote_pages`, {
        params: { fields: "id,name", limit: "200" },
      });
      const list = dedupe(res?.data);
      if (list.length) return list;
    } catch (e) {
      console.warn("[listAdvertisablePages] promote_pages failed:", e.message);
    }
  }

  try {
    const res = await client.request("/me/accounts", {
      params: { fields: "id,name", limit: "200" },
    });
    return dedupe(res?.data);
  } catch (e) {
    console.warn("[listAdvertisablePages] /me/accounts failed:", e.message);
    return [];
  }
}

function dedupe(rows) {
  const out = [];
  const seen = new Set();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r?.id || seen.has(r.id)) continue;
    seen.add(r.id);
    out.push({ id: r.id, name: r.name || `Page ${r.id}` });
  }
  return out;
}
