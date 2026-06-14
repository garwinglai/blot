/**
 * Instagram OAuth & Token Management
 *
 * Instagram Business accounts connect through Facebook Login on the SAME Meta
 * app as the Meta Ads integration (META_APP_ID / META_APP_SECRET). The flow:
 *   1. Facebook Login with instagram_basic + pages_show_list scopes
 *   2. /me/accounts returns the user's Facebook Pages, each of which may have a
 *      linked instagram_business_account
 *   3. We connect the Instagram account(s) reachable through those Pages
 *
 * State is carried in an HMAC-signed `state` param (Canva pattern) rather than
 * a cookie, so the OAuth callback can run statelessly via the admin client and
 * doesn't depend on the localhost vs 127.0.0.1 cookie domain matching.
 */

import crypto from "crypto";

const META_API_VERSION = "v25.0";
const META_API_BASE = `https://graph.facebook.com/${META_API_VERSION}`;

// Scopes to identify the linked IG account through Facebook Login + read post
// performance.
// - business_management is required to reach Pages owned by a Business
//   Portfolio (Business Manager), which /me/accounts does NOT return.
// - instagram_manage_insights powers view counts (the /{media}/insights edge).
//   It needs Advanced Access via App Review for public users, but works under
//   Standard Access for app admins/testers. View fetching degrades gracefully
//   when the permission isn't granted, so connect never breaks on it.
const SCOPES = [
  "instagram_basic",
  "instagram_manage_insights",
  "pages_show_list",
  "pages_read_engagement",
  "business_management",
].join(",");

function getRedirectUri(baseUrl) {
  const base = baseUrl || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${base}/api/integrations/instagram/callback`;
}

function getAppSecret() {
  const secret = process.env.META_APP_SECRET;
  if (!secret) throw new Error("META_APP_SECRET must be configured");
  return secret;
}

/**
 * Build the Facebook Login authorization URL for Instagram.
 */
export function buildInstagramAuthUrl(state) {
  const appId = process.env.META_APP_ID;
  if (!appId) throw new Error("META_APP_ID must be configured");

  const url = new URL(`https://www.facebook.com/${META_API_VERSION}/dialog/oauth`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", getRedirectUri());
  url.searchParams.set("state", state);
  url.searchParams.set("scope", SCOPES);
  url.searchParams.set("response_type", "code");
  return url.toString();
}

/**
 * Exchange the authorization code for a short-lived access token.
 */
export async function exchangeInstagramCode(code, baseUrl) {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) throw new Error("META_APP_ID and META_APP_SECRET must be configured");

  const url = new URL(`${META_API_BASE}/oauth/access_token`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("redirect_uri", getRedirectUri(baseUrl));
  url.searchParams.set("code", code);

  const response = await fetch(url.toString());
  const data = await response.json();
  if (data.error) throw new Error(data.error.message || "Failed to exchange code for token");

  return { accessToken: data.access_token, tokenType: data.token_type, expiresIn: data.expires_in };
}

/**
 * Exchange a short-lived token for a long-lived (60-day) token. Same endpoint
 * the Meta Ads integration uses — no redirect_uri needed.
 */
export async function getLongLivedInstagramToken(shortLivedToken) {
  const url = new URL(`${META_API_BASE}/oauth/access_token`);
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", process.env.META_APP_ID);
  url.searchParams.set("client_secret", process.env.META_APP_SECRET);
  url.searchParams.set("fb_exchange_token", shortLivedToken);

  const response = await fetch(url.toString());
  const data = await response.json();
  if (data.error) throw new Error(data.error.message || "Failed to get long-lived token");

  return { accessToken: data.access_token, tokenType: data.token_type, expiresIn: data.expires_in };
}

const PAGE_FIELDS =
  "id,name,instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count}";

async function graphGet(path, accessToken, params = {}) {
  const url = new URL(`${META_API_BASE}${path}`);
  url.searchParams.set("access_token", accessToken);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const res = await fetch(url.toString());
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || `Graph error on ${path}`);
  return data;
}

/**
 * Fetch the Instagram business accounts reachable through the user's Facebook
 * Pages. Returns the linked accounts plus the raw Page count, so the caller can
 * distinguish "no Page granted" from "Page granted but no linked IG account".
 *
 * Two sources are merged because they cover different ownership models:
 *   1. /me/accounts — Pages the user administers directly (classic page role).
 *   2. /me/businesses → owned_pages / client_pages — Pages owned/managed through
 *      a Business Portfolio (Business Manager). These are NOT returned by
 *      /me/accounts, which is the usual reason a freshly-selected Page comes
 *      back empty for advertisers who keep their Page inside a business.
 */
export async function fetchInstagramAccounts(accessToken) {
  const pagesById = new Map();
  const addPages = (arr) => {
    for (const p of arr || []) {
      if (p?.id && !pagesById.has(p.id)) pagesById.set(p.id, p);
    }
  };

  // Diagnostic: confirm which permissions the user actually granted.
  try {
    const debug = await graphGet("/debug_token", accessToken, { input_token: accessToken });
    console.log("[Instagram] granted scopes:", JSON.stringify(debug?.data?.scopes || debug?.data?.granular_scopes || []));
  } catch (e) {
    console.error("[Instagram] /debug_token failed:", e.message);
  }

  // 1. Directly-administered Pages.
  try {
    const me = await graphGet("/me/accounts", accessToken, { fields: PAGE_FIELDS, limit: "100" });
    addPages(me.data);
  } catch (e) {
    console.error("[Instagram] /me/accounts failed:", e.message);
  }

  // 2. Business-owned / client Pages (requires business_management).
  try {
    const biz = await graphGet("/me/businesses", accessToken, { fields: "id,name", limit: "100" });
    for (const b of biz.data || []) {
      for (const edge of ["owned_pages", "client_pages"]) {
        try {
          const res = await graphGet(`/${b.id}/${edge}`, accessToken, { fields: PAGE_FIELDS, limit: "100" });
          addPages(res.data);
        } catch {
          // A business may expose only one of the two edges — ignore per-edge errors.
        }
      }
    }
  } catch (e) {
    console.error("[Instagram] /me/businesses failed:", e.message);
  }

  const pages = [...pagesById.values()];
  console.log(
    "[Instagram] resolved",
    pages.length,
    "page(s):",
    JSON.stringify(
      pages.map((p) => ({ id: p.id, name: p.name, ig: p.instagram_business_account?.id || null })),
    ),
  );

  const accounts = pages
    .filter((page) => page.instagram_business_account?.id)
    .map((page) => ({
      page_id: page.id,
      page_name: page.name,
      instagram_account_id: page.instagram_business_account.id,
      username: page.instagram_business_account.username || null,
      name: page.instagram_business_account.name || null,
      profile_picture_url: page.instagram_business_account.profile_picture_url || null,
      followers_count: page.instagram_business_account.followers_count ?? null,
      media_count: page.instagram_business_account.media_count ?? null,
    }));

  return { accounts, pageCount: pages.length };
}

/**
 * Encode the user ID into a signed OAuth state param (HMAC over META_APP_SECRET).
 * Eliminates cookie dependency for the callback.
 */
export function encodeInstagramState(userId) {
  const data = JSON.stringify({ u: userId, t: Date.now() });
  const sig = crypto.createHmac("sha256", getAppSecret()).update(data).digest("base64url");
  return Buffer.from(data).toString("base64url") + "." + sig;
}

/**
 * Decode + verify a signed OAuth state param. Returns { userId } or null.
 */
export function decodeInstagramState(stateParam) {
  try {
    const [dataB64, sig] = (stateParam || "").split(".");
    if (!dataB64 || !sig) return null;
    const data = Buffer.from(dataB64, "base64url").toString();
    const expected = crypto.createHmac("sha256", getAppSecret()).update(data).digest("base64url");
    if (sig !== expected) return null;
    const parsed = JSON.parse(data);
    if (Date.now() - parsed.t > 600_000) return null;
    return { userId: parsed.u };
  } catch {
    return null;
  }
}
