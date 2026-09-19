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
 * ⚠️ ONE PLACE KNOWS THESE FIELDS. The push needs the id (placement asset
 * customization is rejected without it, subcode 1772103) and the settings page
 * needs the username, so asking Meta twice with two different field lists is how
 * they drift. `instagram_business_account` is the modern link and
 * `connected_instagram_account` the older one; a Page can have either.
 */
const INSTAGRAM_FIELDS =
  "instagram_business_account{id,username,profile_picture_url},connected_instagram_account{id,username,profile_picture_url}";

/** Either link, normalized. Null means the Page has no Instagram, not an error. */
function pickInstagram(pageNode) {
  const ig = pageNode?.instagram_business_account || pageNode?.connected_instagram_account || null;
  return ig?.id
    ? { id: String(ig.id), username: ig.username || null, picture_url: ig.profile_picture_url || null }
    : null;
}

/**
 * How a Page appears ON an ad: the name and profile picture Meta draws in the
 * header, plus the Instagram account that stands in its place on Instagram.
 *
 * ⚠️ THE PREVIEW IS THE REASON THIS EXISTS. The ad preview drew the BRAND KIT's
 * business name and logo, which are whatever the owner typed at onboarding —
 * while Meta draws the Page's. A brand kit reading "Nomo Haus" over a Page
 * called "NomoHaus Official", or a logo that is not the Page's profile picture,
 * made the one surface built to show an owner their ad show an advertiser that
 * would never appear on it.
 *
 * Display fields only. ⚠️ Never add the Page access token here — this answers a
 * client route, and fetchPageCredentials (which does carry the token) is for the
 * server alone.
 */
export async function fetchPageProfile(accessToken, pageId) {
  if (!accessToken || !pageId) return null;
  const client = createMetaClient(accessToken);
  try {
    const res = await client.request(`/${pageId}`, {
      params: { fields: `id,name,picture{url},${INSTAGRAM_FIELDS}` },
    });
    return {
      id: String(pageId),
      name: res?.name || null,
      picture_url: res?.picture?.data?.url || null,
      instagram: pickInstagram(res),
    };
  } catch (e) {
    console.warn("[fetchPageProfile] failed:", e.message);
    return null;
  }
}

/**
 * The Instagram account a Page's ads run from — its id AND its @username.
 *
 * Returns null when the Page has no linked account, which is not an error: the
 * ads then run under the Page's own name on Instagram.
 */
export async function fetchPageInstagram(accessToken, pageId) {
  if (!accessToken || !pageId) return null;
  const client = createMetaClient(accessToken);
  try {
    const res = await client.request(`/${pageId}`, { params: { fields: INSTAGRAM_FIELDS } });
    return pickInstagram(res);
  } catch (e) {
    console.warn("[fetchPageInstagram] failed:", e.message);
    return null;
  }
}

/**
 * Everything about a Page that BELONGS TO THAT PAGE: its name, the token that
 * acts as it, and the Instagram account its ads run from. One Graph call.
 *
 * ⚠️ THESE TRAVEL TOGETHER OR THEY GO STALE, AND STALE HERE MEANS THE WRONG
 * BRAND. They are stored flat on the integration row beside `page_id`, which is
 * only a pointer — repointing it alone left every row holding the previous
 * Page's token and Instagram account, so Instant Forms were created on one Page
 * while the ads ran from another. Anything that changes the Page reads all of it
 * here and writes all of it.
 *
 * Returns null when the Page can't be read, which the caller must treat as
 * "clear what you have" rather than "keep what you have".
 */
export async function fetchPageCredentials(userAccessToken, pageId) {
  if (!userAccessToken || !pageId) return null;
  const client = createMetaClient(userAccessToken);
  try {
    const res = await client.request(`/${pageId}`, {
      params: { fields: `name,access_token,${INSTAGRAM_FIELDS}` },
    });
    const ig = pickInstagram(res);
    return {
      page_id: String(pageId),
      page_name: res?.name || null,
      page_access_token: res?.access_token || null,
      instagram_id: ig?.id || null,
      instagram_username: ig?.username || null,
    };
  } catch (e) {
    console.warn("[fetchPageCredentials] failed:", e.message);
    return null;
  }
}

/**
 * Resolve a PAGE access token — required to create/list Instant Forms
 * (leadgen_forms are owned by the Page, not the ad account). Prefers the token
 * captured at connect time; else derives one from the user/system token via the
 * Page node. Returns null when the user doesn't manage the page (caller
 * surfaces a "reconnect the page" message).
 *
 * ⚠️ THE STORED TOKEN IS ONLY USED FOR THE PAGE IT BELONGS TO. It used to be
 * returned before `pageId` was even read, so asking for a second Page handed
 * back the first Page's token — and Instant Forms were then created on the wrong
 * Page while the ad set promoted the right one. `storedPageId` is that token's
 * owner; no owner means no shortcut, and we derive.
 *
 * @param {string} userAccessToken
 * @param {string} pageId — the Page the token has to act as
 * @param {{ storedPageToken?: string|null, storedPageId?: string|null }} [stored]
 * @returns {Promise<string|null>}
 */
export async function resolvePageAccessToken(userAccessToken, pageId, stored = {}) {
  const { storedPageToken = null, storedPageId = null } = stored;
  if (storedPageToken && storedPageId && String(storedPageId) === String(pageId)) {
    return storedPageToken;
  }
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
