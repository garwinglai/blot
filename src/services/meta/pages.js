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

/**
 * The Instagram account a Page's ads run from — its id AND its @username.
 *
 * ⚠️ ONE PLACE KNOWS THESE FIELDS. The push needs the id (placement asset
 * customization is rejected without it, subcode 1772103) and the settings page
 * needs the username, so asking Meta twice with two different field lists is how
 * they drift. `instagram_business_account` is the modern link and
 * `connected_instagram_account` the older one; a Page can have either.
 *
 * Returns null when the Page has no linked account, which is not an error: the
 * ads then run under the Page's own name on Instagram.
 */
export async function fetchPageInstagram(accessToken, pageId) {
  if (!accessToken || !pageId) return null;
  const client = createMetaClient(accessToken);
  try {
    const res = await client.request(`/${pageId}`, {
      params: { fields: "instagram_business_account{id,username},connected_instagram_account{id,username}" },
    });
    const ig = res?.instagram_business_account || res?.connected_instagram_account || null;
    return ig?.id ? { id: String(ig.id), username: ig.username || null } : null;
  } catch (e) {
    console.warn("[fetchPageInstagram] failed:", e.message);
    return null;
  }
}

/**
 * Resolve a PAGE access token — required to create/list Instant Forms
 * (leadgen_forms are owned by the Page, not the ad account). Prefer the token
 * captured at connect time (metadata.page_access_token); else derive one from
 * the user/system token via the Page node. Returns null when the user doesn't
 * manage the page (caller surfaces a "reconnect the page" message).
 *
 * @param {string} userAccessToken
 * @param {string} pageId
 * @param {string|null} storedPageToken — metadata.page_access_token, if any
 * @returns {Promise<string|null>}
 */
export async function resolvePageAccessToken(userAccessToken, pageId, storedPageToken = null) {
  if (storedPageToken) return storedPageToken;
  if (!userAccessToken || !pageId) return null;
  const client = createMetaClient(userAccessToken);
  try {
    const res = await client.request(`/${pageId}`, { params: { fields: "access_token" } });
    return res?.access_token || null;
  } catch (e) {
    console.warn("[resolvePageAccessToken] page token fetch failed:", e.message);
    return null;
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
