/**
 * Meta OAuth & Token Management
 * Handles authentication flow for Meta/Facebook integration
 */

const META_API_VERSION = "v25.0";
const META_API_BASE = `https://graph.facebook.com/${META_API_VERSION}`;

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
      const error = new Error(data.error.message || "Meta API error");
      error.code = data.error.code;
      error.subcode = data.error.error_subcode;
      throw error;
    }
    return data;
  }

  return {
    request,
    getAdAccounts: () => request("/me/adaccounts", { params: { fields: "id,name,account_status,currency,timezone_name" } }),
    getMe: () => request("/me", { params: { fields: "id,name,email" } }),
    debugToken: () => request("/debug_token", { params: { input_token: accessToken } }),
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
  const scopes = ["ads_management", "ads_read", "business_management", "pages_read_engagement", "pages_show_list"].join(",");

  const url = new URL("https://www.facebook.com/v25.0/dialog/oauth");
  url.searchParams.set("client_id", process.env.META_APP_ID);
  url.searchParams.set("redirect_uri", `${baseUrl}/api/integrations/meta/callback`);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", scopes);
  url.searchParams.set("response_type", "code");

  return url.toString();
}
