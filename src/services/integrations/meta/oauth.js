/**
 * Meta OAuth & Token Management
 * Handles authentication flow for Meta/Facebook integration
 */

const META_API_VERSION = "v25.0";
const META_API_BASE = `https://graph.facebook.com/${META_API_VERSION}`;

/**
 * Filter /me/adaccounts to accounts our app can actually act on.
 *
 * Meta's `/me/adaccounts` returns every account the user can see on Facebook,
 * regardless of what they granted our app in the OAuth consent screen. The
 * `tasks` field on each account edge is Meta's source of truth for what OUR
 * app is permitted to do (ADVERTISE / MANAGE / ANALYZE / etc.).
 *
 * Lenient policy:
 *   - If `tasks` is missing (personal ad accounts, non-Business-Manager
 *     accounts, older API versions), KEEP the account. Better to show an
 *     unfilterable account than to hide every account and strand the user.
 *   - If `tasks` is an array (Meta spoke up), require at least one usable
 *     task. Empty array = Meta confirmed no permission → drop.
 *
 * @param {Array<{ id: string, tasks?: string[] }>} accounts raw /me/adaccounts edges
 * @returns {Array} accounts we can use
 */
/**
 * Extract the set of Business Manager IDs the user granted our app in the
 * most recent OAuth consent screen, from a /debug_token response.
 *
 * Meta's granular consent model for ad-account access is BUSINESS-level, not
 * per-account. When a user picks "share business X" in the consent screen,
 * Meta returns:
 *   granular_scopes: [
 *     { scope: "ads_management" },                                // blanket, no target_ids
 *     { scope: "ads_read" },                                      // blanket
 *     { scope: "business_management", target_ids: ["<BIZ_ID>"] }, // the granted business(es)
 *   ]
 *
 * So to know which ad accounts the user ACTUALLY granted, we cross-reference
 * each ad account's `business.id` against this set. Accounts owned by a
 * non-granted business are hidden from the callback.
 *
 * Returns null when:
 *   - granular_scopes is absent (older API, full-access app)
 *   - business_management scope isn't in granular_scopes
 *   - business_management is present without target_ids (blanket grant)
 * In all of these cases the caller should fall through to the lenient
 * tasks-based filter.
 *
 * @param {Object} debugTokenResponse raw /debug_token data
 * @returns {Set<string> | null} set of granted Business Manager IDs, or null
 */
export function extractGrantedBusinessIds(debugTokenResponse) {
  const granular = debugTokenResponse?.data?.granular_scopes;
  if (!Array.isArray(granular) || granular.length === 0) return null;
  const biz = granular.find((g) => g?.scope === "business_management");
  if (!biz) return null;
  if (!Array.isArray(biz.target_ids) || biz.target_ids.length === 0) return null;
  return new Set(biz.target_ids.map(String));
}

export function filterAccessibleAdAccounts(accounts) {
  if (!Array.isArray(accounts)) return [];
  const USABLE_TASKS = new Set(["ADVERTISE", "MANAGE"]);
  return accounts.filter((a) => {
    if (!a) return false;
    // No tasks signal at all → lenient: keep it.
    if (!Array.isArray(a.tasks)) return true;
    // Tasks present but empty, or missing ADVERTISE/MANAGE → drop.
    return a.tasks.some((t) => USABLE_TASKS.has(t));
  });
}

/**
 * Ad account fields every caller needs. `business{id,name}` is deliberately
 * NOT here: reading it requires the business_management permission, which a
 * live (non-app-role) user's token only carries once the app has Advanced
 * Access for it. Requesting it unconditionally turns a missing permission
 * into a hard #100 that fails the whole connect.
 */
const AD_ACCOUNT_FIELDS = "id,name,account_status,currency,timezone_name,tasks";

/**
 * True when Meta rejected the request purely because the token lacks
 * business_management. That's a degraded-but-usable state (we lose the
 * business-level grant filter), not a connection failure.
 */
function isMissingBusinessPermission(err) {
  if (err?.code !== 100) return false;
  const text = `${err?.metaError?.message || ""} ${err?.message || ""}`;
  return /business_management/i.test(text);
}

/**
 * Create an authenticated Meta API client
 */
export function createMetaClient(accessToken) {
  if (!accessToken) throw new Error("Meta access token is required");

  async function request(endpoint, options = {}) {
    const url = new URL(`${META_API_BASE}${endpoint}`);
    url.searchParams.set("access_token", accessToken);

    if (options.params) {
      Object.entries(options.params).forEach(([key, value]) => {
        url.searchParams.set(key, value);
      });
    }

    const fetchOptions = {
      method: options.method || "GET",
      headers: { ...options.headers },
    };

    // Meta Graph API POST endpoints expect form-encoded data
    if (options.body && fetchOptions.method !== "GET") {
      const formBody = new URLSearchParams();
      for (const [key, value] of Object.entries(options.body)) {
        if (value != null) formBody.append(key, typeof value === "object" ? JSON.stringify(value) : String(value));
      }
      fetchOptions.headers["Content-Type"] = "application/x-www-form-urlencoded";
      fetchOptions.body = formBody.toString();
    }

    const response = await fetch(url.toString(), fetchOptions);

    const data = await response.json();
    if (data.error) {
      console.error("[Meta API Error Detail]:", JSON.stringify(data.error));
      // Prefer the user-facing message over the generic "Invalid parameter".
      // Meta's `error_user_msg` is the actual cause (e.g. "Your daily budget
      // must be greater than $0"); fall back to the generic message.
      const userTitle = data.error.error_user_title;
      const userMsg = data.error.error_user_msg;
      const friendly = userTitle && userMsg ? `${userTitle}: ${userMsg}` : userMsg || data.error.message || "Meta API error";
      const error = new Error(friendly);
      error.code = data.error.code;
      error.subcode = data.error.error_subcode;
      error.metaError = data.error;
      throw error;
    }
    return data;
  }

  return {
    request,
    // `tasks` = role-based permission Meta returns for what our APP can do on
    //           each account (ADVERTISE / MANAGE / ANALYZE / etc.).
    // `business{id,name}` = which Business Manager owns the account. Cross-
    //                       referencing this against granular_scopes'
    //                       business_management.target_ids is how we filter
    //                       to accounts the user actually granted in OAuth.
    //                       Personal ad accounts return null business, and
    //                       tokens without business_management can't read the
    //                       field at all — both fall through to the tasks
    //                       filter downstream.
    getAdAccounts: async () => {
      try {
        return await request("/me/adaccounts", {
          params: { fields: `${AD_ACCOUNT_FIELDS},business{id,name}` },
        });
      } catch (err) {
        if (!isMissingBusinessPermission(err)) throw err;
        // No business_management on this token. Drop the business field and
        // retry — the tasks-based filter downstream still works, and the user
        // gets connected instead of a 500.
        console.warn("[Meta] business_management not granted — retrying /me/adaccounts without the business field");
        return request("/me/adaccounts", { params: { fields: AD_ACCOUNT_FIELDS } });
      }
    },
    getMe: () => request("/me", { params: { fields: "id,name,email" } }),
    // /debug_token authenticates with the APP token, not the token being
    // inspected. Passing the user/system-user token here fails with
    // "(#100) You must provide an app access token..." for every caller who
    // isn't an app owner or developer, which is every real customer.
    // Async so a missing-config throw surfaces as a rejected promise; callers
    // guard this with `.catch(() => null)` and a sync throw would slip past it.
    debugToken: async () => {
      const appId = process.env.META_APP_ID;
      const appSecret = process.env.META_APP_SECRET;
      if (!appId || !appSecret) throw new Error("META_APP_ID and META_APP_SECRET must be configured");
      return request("/debug_token", {
        params: { input_token: accessToken, access_token: `${appId}|${appSecret}` },
      });
    },
    getPages: () => request("/me/accounts", {
      params: {
        fields: "id,name,access_token,category,instagram_business_account{id,username,name}",
        limit: 100,
      },
    }),
    getAdAccountPixels: (adAccountId) => request(`/${adAccountId}/adspixels`, {
      params: { fields: "id,name,last_fired_time,is_unavailable" },
    }),
  };
}

/**
 * Exchange authorization code for access token
 */
export async function exchangeCodeForToken(code, baseUrl) {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) throw new Error("META_APP_ID and META_APP_SECRET must be configured");

  const url = new URL(`${META_API_BASE}/oauth/access_token`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("redirect_uri", `${baseUrl}/api/integrations/meta/callback`);
  url.searchParams.set("code", code);

  const response = await fetch(url.toString());
  const data = await response.json();
  if (data.error) throw new Error(data.error.message || "Failed to exchange code for token");

  return { accessToken: data.access_token, tokenType: data.token_type, expiresIn: data.expires_in };
}

/**
 * Exchange Embedded Signup code for a (System User, Never Expire) access token.
 * Embedded Signup with override_default_response_type=true does not perform a
 * real redirect, so redirect_uri must be omitted from the exchange.
 */
export async function exchangeEmbeddedSignupCode(code) {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) throw new Error("META_APP_ID and META_APP_SECRET must be configured");

  const url = new URL(`${META_API_BASE}/oauth/access_token`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("code", code);

  const response = await fetch(url.toString());
  const data = await response.json();
  if (data.error) throw new Error(data.error.message || "Failed to exchange embedded-signup code");

  return { accessToken: data.access_token, tokenType: data.token_type, expiresIn: data.expires_in };
}

/**
 * Exchange short-lived token for long-lived token (60 days)
 */
export async function getLongLivedToken(shortLivedToken) {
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

/**
 * Build OAuth authorization URL
 */
export function buildAuthUrl(state) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  // pages_manage_ads → create the Instant Form (leadgen_forms) at push;
  // leads_retrieval → read the leads that form collects. Both are required for
  // lead campaigns. The primary connect path (embedded signup) grants these via
  // the Login for Business configuration in the Meta dashboard, NOT here — this
  // scope list only drives the redirect-OAuth fallback.
  const scopes = [
    "ads_management", "ads_read", "business_management",
    "pages_read_engagement", "pages_show_list", "pages_manage_ads", "leads_retrieval",
  ].join(",");

  const url = new URL("https://www.facebook.com/v25.0/dialog/oauth");
  url.searchParams.set("client_id", process.env.META_APP_ID);
  url.searchParams.set("redirect_uri", `${baseUrl}/api/integrations/meta/callback`);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", scopes);
  url.searchParams.set("response_type", "code");

  return url.toString();
}
