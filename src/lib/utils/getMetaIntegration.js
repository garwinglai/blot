/**
 * Get Meta integration for authenticated user
 * Shared utility for Meta API routes
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { getLongLivedToken, expiresAtIso, isTokenExpired } from "@/services/integrations";
import { touchLastSynced } from "@/lib/utils/touchLastSynced";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { defaultAdAccountRow } from "@/lib/ads/meta/defaultAdAccount";

/**
 * The ad account's billing currency — the unit of EVERY Meta number (spend,
 * budgets, CPA, CPM, spend caps). Captured at connect time by the embedded
 * signup / OAuth callback / account-select routes.
 *
 * Defaults to USD, which is what every formatter assumed before there was a
 * choice, so an integration row predating this reads exactly as it used to.
 *
 * ⚠️ NOT the store currency. A German shop can bill Meta in EUR while its
 * Shopify catalog is priced in USD; product money resolves separately, via
 * getStoreCurrency in @/lib/db/businessEconomics.
 *
 * @param {object|null} integration - A user_integrations row (getMetaIntegration
 *   returns the whole row, so this is always available at its call sites).
 * @returns {string} ISO 4217 code.
 */
export function getAdCurrency(integration) {
  return integration?.metadata?.ad_account_currency || "USD";
}

/**
 * Get the user's Meta integration with validation
 *
 * ⚠️ WITH NO ACCOUNT NAMED, THIS IS THE OWNER'S DEFAULT ACCOUNT. It used to be
 * `integrations[0]` off an unordered query, so an owner with two businesses got a
 * different account from one request to the next, and the chat tools, the analyst
 * and the UI routes that call this with no argument disagreed with each other.
 * See defaultAdAccount.js.
 *
 * @param {string} adAccountId - Optional specific ad account ID to use. When given,
 *   only that account is returned: a caller that asked for one account must never
 *   be handed another account's data.
 * @returns {Object} { user, integration, supabase, error, status }
 */
export async function getMetaIntegration(adAccountId = null) {
  const { user, error: authError, supabase } = await getAuthUser();

  if (authError || !user) {
    return {
      user: null,
      integration: null,
      supabase: null,
      error: "Unauthorized",
      status: 401,
    };
  }

  // Ordered, so "the oldest account" is the same row on every request.
  const { data: allRows, error: fetchError } = await rowsForUser(supabase, user.id, "*");
  const withAccount = (allRows || []).filter((r) => r.ad_account_id);
  const integrations = adAccountId
    ? withAccount.filter((r) => r.ad_account_id === adAccountId)
    : withAccount;

  if (fetchError) {
    console.error("[getMetaIntegration] Fetch error:", fetchError);
    return {
      user,
      integration: null,
      supabase,
      error: "Failed to fetch Meta integration.",
      status: 500,
    };
  }

  if (integrations.length === 0) {
    // A row with no ad account: connected, but no account to use yet.
    if (!adAccountId && (allRows || []).some((r) => !r.ad_account_id)) {
      return {
        user,
        integration: null,
        supabase,
        error: "Please select an ad account to use.",
        status: 400,
      };
    }

    return {
      user,
      integration: null,
      supabase,
      error: "Meta integration not found. Please connect your Meta account.",
      status: 404,
    };
  }

  const integration = adAccountId ? integrations[0] : defaultAdAccountRow(integrations);

  if (!integration.access_token) {
    return {
      user,
      integration: null,
      supabase,
      error: "No access token. Please reconnect Meta.",
      status: 400,
    };
  }

  // Never-expire system user tokens (Embedded Signup) skip refresh + expiry checks.
  if (integration.token_expires_at) {
    const REFRESH_THRESHOLD_DAYS = 7;
    const expiresAt = new Date(integration.token_expires_at);
    const now = new Date();
    const daysUntilExpiry = (expiresAt - now) / (1000 * 60 * 60 * 24);

    if (daysUntilExpiry > 0 && daysUntilExpiry <= REFRESH_THRESHOLD_DAYS) {
      try {
        const { accessToken, expiresIn } = await getLongLivedToken(
          integration.access_token
        );
        // ⚠️ NULL WHEN META RETURNS A NON-EXPIRING TOKEN. The old arithmetic
        // threw a RangeError on the missing expires_in, which the catch below
        // swallowed as "refresh failed" — so a row that Meta was willing to
        // renew could never be renewed, and it hard-expired at the check below.
        const newExpiresAt = expiresAtIso(expiresIn);

        await supabase
          .from("user_integrations")
          .update({
            access_token: accessToken,
            token_expires_at: newExpiresAt,
          })
          .eq("id", integration.id);

        integration.access_token = accessToken;
        integration.token_expires_at = newExpiresAt;
      } catch (refreshErr) {
        console.warn(
          "[getMetaIntegration] Token refresh failed:",
          refreshErr.message
        );
      }
    }

    if (isTokenExpired(integration.token_expires_at)) {
      await supabase.from("user_integrations").update({
        metadata: { ...integration.metadata, needs_reconnection: true },
      }).eq("id", integration.id);

      return {
        user,
        integration: null,
        supabase,
        error: "Token expired. Please reconnect Meta in Settings → Integrations.",
        status: 401,
      };
    }
  }

  touchLastSynced(supabase, integration);

  return {
    user,
    integration,
    supabase,
    error: null,
    status: 200,
  };
}

/**
 * Handle Meta API errors consistently
 * @param {Error} err - The error from Meta API
 * @param {Object} ctx - Optional context for marking reconnection { supabase, integrationId, metadata }
 */
export async function handleMetaError(err, ctx = {}) {
  console.error("[Meta API Error]:", err);

  // Token expired / invalidated (code 190)
  if (err.code === 190) {
    if (ctx.supabase && ctx.integrationId) {
      await ctx.supabase.from("user_integrations").update({
        metadata: { ...(ctx.metadata || {}), needs_reconnection: true },
      }).eq("id", ctx.integrationId);
    }
    return { error: "Token expired. Please reconnect Meta in Settings → Integrations.", status: 401 };
  }

  // Rate limited
  if (err.code === 80004 || err.code === 613) {
    return { error: "Rate limited. Please try again later.", status: 429 };
  }

  // Permission error
  if (err.code === 200) {
    return { error: "Permission denied. Check your Meta permissions.", status: 403 };
  }

  // Generic error
  return { error: err.message || "Failed to fetch data from Meta", status: 500 };
}
