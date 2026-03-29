/**
 * Refresh an expired Canva access token using the refresh token.
 * Updates the user_integrations row with new tokens.
 * Returns the new access token, or throws if refresh fails.
 */

const CANVA_TOKEN_URL = "https://api.canva.com/rest/v1/oauth/token";

function getBasicAuth() {
  const clientId = process.env.CANVA_CLIENT_ID;
  const clientSecret = process.env.CANVA_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("CANVA_CLIENT_ID and CANVA_CLIENT_SECRET must be configured");
  return Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
}

export async function refreshCanvaToken(supabase, integration) {
  if (!integration.refresh_token) {
    throw new Error("No refresh token available");
  }

  const res = await fetch(CANVA_TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${getBasicAuth()}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: integration.refresh_token,
    }).toString(),
  });

  const data = await res.json();
  if (!res.ok) {
    console.error("[Canva Refresh] Failed:", data);
    throw new Error(data.error_description || data.error || "Token refresh failed");
  }

  const expiresAt = new Date();
  expiresAt.setSeconds(expiresAt.getSeconds() + data.expires_in);

  await supabase
    .from("user_integrations")
    .update({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      token_expires_at: expiresAt.toISOString(),
    })
    .eq("id", integration.id);

  return data.access_token;
}
