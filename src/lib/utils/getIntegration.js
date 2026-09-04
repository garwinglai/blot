/**
 * Get integration for authenticated user — shared utility
 * Works for any platform (shopify, meta, etc.)
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { touchLastSynced } from "@/lib/utils/touchLastSynced";
import { getValidToken, REFRESHABLE_PLATFORMS } from "@/services/integrations/getValidToken";

/**
 * Get the user's integration for a given platform
 * @param {string} platform - "shopify", "meta", etc.
 * @returns {Object} { user, integration, supabase, error, status }
 */
export async function getIntegration(platform) {
  const { user, error: authError, supabase } = await getAuthUser();

  if (authError || !user) {
    return { user: null, integration: null, supabase: null, error: "Unauthorized", status: 401 };
  }

  const { data: integration, error: fetchError } = await supabase
    .from("user_integrations")
    .select("*")
    .eq("user_id", user.id)
    .eq("platform", platform)
    .eq("is_active", true)
    .single();

  if (fetchError || !integration) {
    return {
      user,
      integration: null,
      supabase,
      error: `${platform} integration not found. Please connect in Settings.`,
      status: 404,
    };
  }

  if (!integration.access_token) {
    return {
      user,
      integration: null,
      supabase,
      error: `No access token. Please reconnect ${platform}.`,
      status: 400,
    };
  }

  /**
   * ⚠️ THE ROW'S `access_token` IS NOT NECESSARILY USABLE, AND EVERY CALLER HERE
   * READS IT DIRECTLY. That was safe for as long as Shopify meant OAuth, whose
   * offline tokens never expire. The client-credentials grant merchants now use
   * (see services/integrations/shopify/tokenGrant.js) issues 24-HOUR tokens, so
   * without this every Shopify feature in the app would work perfectly on the
   * day a store connected and start returning 401 the next day — silently, and
   * looking exactly like "Shopify randomly stopped working".
   *
   * Delegating to getValidToken is what makes the refresh happen. It is the one
   * gateway that knows each platform's strategy, handles the concurrent-refresh
   * race, and flags a dead connection for the Settings badge.
   *
   * Membership-checked because this helper is generic: Meta is deliberately not
   * in the gateway (multi-account, never-expiring system-user tokens) and asking
   * for it throws.
   */
  if (REFRESHABLE_PLATFORMS.includes(platform)) {
    const { token, error: tokenError, status: tokenStatus } = await getValidToken(
      supabase,
      user.id,
      platform,
    );
    if (tokenError) {
      return {
        user,
        integration: null,
        supabase,
        error: `Please reconnect ${platform} in Settings.`,
        status: tokenStatus || 400,
      };
    }
    // Hand callers the live token. They read this field and nothing else.
    integration.access_token = token;
  }

  touchLastSynced(supabase, integration);

  return { user, integration, supabase, error: null, status: 200 };
}
