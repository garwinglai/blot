/**
 * Get Meta integration for authenticated user
 * Shared utility for Meta API routes
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { touchLastSynced } from "@/lib/utils/touchLastSynced";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { defaultAdAccountRow } from "@/lib/ads/meta/defaultAdAccount";

// Re-exported, not defined here: it is pure, and this module is not — everything else in
// it needs getAuthUser() and therefore next/headers. See adCurrency.js for the client
// build this separation exists to keep working.
export { getAdCurrency } from "./adCurrency";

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
