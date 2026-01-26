/**
 * Meta Graph API Client
 * Handles authentication and requests to Meta's Marketing API
 */

const META_API_VERSION = "v21.0";
const META_API_BASE = `https://graph.facebook.com/${META_API_VERSION}`;

/**
 * Create an authenticated Meta API client for a user
 * @param {string} accessToken - User's Meta access token
 */
export function createMetaClient(accessToken) {
  if (!accessToken) {
    throw new Error("Meta access token is required");
  }

  /**
   * Make an authenticated request to Meta Graph API
   */
  async function request(endpoint, options = {}) {
    const url = new URL(`${META_API_BASE}${endpoint}`);
    
    // Add access token to all requests
    url.searchParams.set("access_token", accessToken);
    
    // Add any additional query params
    if (options.params) {
      Object.entries(options.params).forEach(([key, value]) => {
        url.searchParams.set(key, value);
      });
    }

    const fetchOptions = {
      method: options.method || "GET",
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    };

    if (options.body && options.method !== "GET") {
      fetchOptions.body = JSON.stringify(options.body);
    }

    const response = await fetch(url.toString(), fetchOptions);
    const data = await response.json();

    if (data.error) {
      const error = new Error(data.error.message || "Meta API error");
      error.code = data.error.code;
      error.type = data.error.type;
      error.fbtrace_id = data.error.fbtrace_id;
      throw error;
    }

    return data;
  }

  return {
    request,
    
    /**
     * Get user's ad accounts
     */
    async getAdAccounts() {
      return request("/me/adaccounts", {
        params: {
          fields: "id,name,account_status,currency,timezone_name",
        },
      });
    },

    /**
     * Get user info
     */
    async getMe() {
      return request("/me", {
        params: {
          fields: "id,name,email",
        },
      });
    },

    /**
     * Verify token is still valid
     */
    async debugToken() {
      return request("/debug_token", {
        params: {
          input_token: accessToken,
        },
      });
    },
  };
}

/**
 * Exchange authorization code for access token
 * @param {string} code - Authorization code from OAuth callback
 */
export async function exchangeCodeForToken(code, baseUrl) {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  const redirectUri = `${baseUrl}/api/integrations/meta/callback`;

  if (!appId || !appSecret) {
    throw new Error("META_APP_ID and META_APP_SECRET must be configured");
  }

  const url = new URL(`${META_API_BASE}/oauth/access_token`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("code", code);

  const response = await fetch(url.toString());
  const data = await response.json();

  if (data.error) {
    throw new Error(data.error.message || "Failed to exchange code for token");
  }

  return {
    accessToken: data.access_token,
    tokenType: data.token_type,
    expiresIn: data.expires_in, // seconds until expiration
  };
}

/**
 * Exchange short-lived token for long-lived token (60 days)
 * @param {string} shortLivedToken - Short-lived access token
 */
export async function getLongLivedToken(shortLivedToken) {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;

  const url = new URL(`${META_API_BASE}/oauth/access_token`);
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("fb_exchange_token", shortLivedToken);

  const response = await fetch(url.toString());
  const data = await response.json();

  if (data.error) {
    throw new Error(data.error.message || "Failed to get long-lived token");
  }

  return {
    accessToken: data.access_token,
    tokenType: data.token_type,
    expiresIn: data.expires_in, // ~60 days in seconds
  };
}

/**
 * Build OAuth authorization URL
 * @param {string} state - CSRF state token
 */
export function buildAuthUrl(state) {
  const appId = process.env.META_APP_ID;
  // Use app URL for dynamic redirect (works for both local and production)
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const redirectUri = `${baseUrl}/api/integrations/meta/callback`;

  const scopes = [
    "ads_management",
    "ads_read",
    "business_management",
  ].join(",");

  const url = new URL("https://www.facebook.com/v21.0/dialog/oauth");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", scopes);
  url.searchParams.set("response_type", "code");

  return url.toString();
}
