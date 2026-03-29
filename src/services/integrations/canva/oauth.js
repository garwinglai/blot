/**
 * Canva OAuth & Token Management
 * Handles OAuth 2.0 + PKCE flow for Canva integration
 */

import crypto from "crypto";

const CANVA_AUTH_URL = "https://www.canva.com/api/oauth/authorize";
const CANVA_TOKEN_URL = "https://api.canva.com/rest/v1/oauth/token";
const CANVA_REVOKE_URL = "https://api.canva.com/rest/v1/oauth/revoke";

const SCOPES = "asset:read asset:write design:content:read design:content:write design:meta:read brandtemplate:meta:read brandtemplate:content:read profile:read";

function getBasicAuth() {
  const clientId = process.env.CANVA_CLIENT_ID;
  const clientSecret = process.env.CANVA_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("CANVA_CLIENT_ID and CANVA_CLIENT_SECRET must be configured");
  return Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
}

/**
 * Generate PKCE code_verifier and code_challenge (S256)
 */
export function generatePKCE() {
  const verifier = crypto.randomBytes(96).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { codeVerifier: verifier, codeChallenge: challenge };
}

function getRedirectUri() {
  if (process.env.CANVA_REDIRECT_URI) return process.env.CANVA_REDIRECT_URI;
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${baseUrl}/api/integrations/canva/callback`;
}

/**
 * Build Canva OAuth authorization URL
 */
export function buildCanvaAuthUrl(state, codeChallenge) {
  if (!process.env.CANVA_CLIENT_ID) throw new Error("CANVA_CLIENT_ID must be configured");
  const redirectUri = encodeURIComponent(getRedirectUri());
  const scope = SCOPES.replace(/ /g, "%20");
  return `${CANVA_AUTH_URL}?code_challenge_method=s256&response_type=code&client_id=${process.env.CANVA_CLIENT_ID}&redirect_uri=${redirectUri}&scope=${scope}&code_challenge=${codeChallenge}&state=${state}`;
}

/**
 * Exchange authorization code for access + refresh tokens
 */
export async function exchangeCanvaCode(code, codeVerifier) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    code_verifier: codeVerifier,
    redirect_uri: getRedirectUri(),
  });

  const res = await fetch(CANVA_TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${getBasicAuth()}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description || data.error || "Failed to exchange code");

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
    scope: data.scope,
  };
}

/**
 * Encode PKCE verifier + user ID into a signed OAuth state parameter.
 * Eliminates cookie dependency (localhost vs 127.0.0.1 mismatch).
 */
export function encodeOAuthState(codeVerifier, userId) {
  const data = JSON.stringify({ v: codeVerifier, u: userId, t: Date.now() });
  const sig = crypto.createHmac("sha256", process.env.CANVA_CLIENT_SECRET).update(data).digest("base64url");
  return Buffer.from(data).toString("base64url") + "." + sig;
}

/**
 * Decode and verify a signed OAuth state parameter.
 * Returns { codeVerifier, userId } or null if invalid/expired.
 */
export function decodeOAuthState(stateParam) {
  try {
    const [dataB64, sig] = stateParam.split(".");
    if (!dataB64 || !sig) return null;
    const data = Buffer.from(dataB64, "base64url").toString();
    const expected = crypto.createHmac("sha256", process.env.CANVA_CLIENT_SECRET).update(data).digest("base64url");
    if (sig !== expected) return null;
    const parsed = JSON.parse(data);
    if (Date.now() - parsed.t > 600_000) return null;
    return { codeVerifier: parsed.v, userId: parsed.u };
  } catch {
    return null;
  }
}

/**
 * Revoke a Canva token (best-effort)
 */
export async function revokeCanvaToken(token) {
  try {
    await fetch(CANVA_REVOKE_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${getBasicAuth()}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ token }).toString(),
    });
  } catch (err) {
    console.error("[Canva] Failed to revoke token:", err);
  }
}
