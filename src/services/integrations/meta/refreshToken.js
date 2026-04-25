/**
 * Reusable Meta token refresh logic.
 * Extracted from getMetaIntegration — works with any Supabase client (admin or server).
 */

import { getLongLivedToken } from "./oauth";

const REFRESH_THRESHOLD_DAYS = 7;

/**
 * Refresh Meta access token if expiring within 7 days.
 * Mutates integration object with new token if refreshed.
 * @param {object} supabase - Any Supabase client (admin or server)
 * @param {object} integration - user_integrations row (needs id, access_token, token_expires_at)
 * @returns {Promise<{ integration: object, refreshStatus: "refreshed"|"failed"|"not_needed"|"expired" }>}
 */
export async function refreshMetaTokenIfNeeded(supabase, integration) {
  if (!integration.token_expires_at) {
    return { integration, refreshStatus: "not_needed" };
  }

  const expiresAt = new Date(integration.token_expires_at);
  const daysUntilExpiry = (expiresAt - new Date()) / (1000 * 60 * 60 * 24);

  if (daysUntilExpiry <= 0) {
    return { integration, refreshStatus: "expired" };
  }

  if (daysUntilExpiry > REFRESH_THRESHOLD_DAYS) {
    return { integration, refreshStatus: "not_needed" };
  }

  try {
    const { accessToken, expiresIn } = await getLongLivedToken(integration.access_token);
    const newExpiresAt = new Date();
    newExpiresAt.setSeconds(newExpiresAt.getSeconds() + expiresIn);

    await supabase
      .from("user_integrations")
      .update({ access_token: accessToken, token_expires_at: newExpiresAt.toISOString() })
      .eq("id", integration.id);

    integration.access_token = accessToken;
    integration.token_expires_at = newExpiresAt.toISOString();
    return { integration, refreshStatus: "refreshed" };
  } catch (err) {
    console.warn("[refreshMetaToken] Refresh failed:", err.message);
    return { integration, refreshStatus: "failed" };
  }
}
